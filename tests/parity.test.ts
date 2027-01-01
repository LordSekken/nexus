import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { GET as bootstrapGET } from "@/app/api/bootstrap/route";
import { GET as messagesGET, POST as messagesPOST } from "@/app/api/messages/route";
import { POST as readPOST } from "@/app/api/channels/[id]/read/route";
import { POST as guildPOST } from "@/app/api/guilds/route";
import { GET as guildGET } from "@/app/api/guilds/[id]/route";
import { PUT as orderPUT } from "@/app/api/guilds/[id]/channel-order/route";
import { GET as eventsGET, POST as eventsPOST } from "@/app/api/scheduled-events/route";
import { POST as eventPOST, DELETE as eventDELETE } from "@/app/api/scheduled-events/[id]/route";
import { GET as searchGET } from "@/app/api/search/route";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(
  handler: Handler,
  path: string,
  options: { method?: string; body?: unknown; user?: string; params?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) });
  const data = await res.json();
  return { status: res.status, data };
}

describe("Discord parity batch", () => {
  beforeEach(() => {
    resetStore();
  });

  it("tracks mentions per channel and clears them on read", async () => {
    // kai is a member; juno mentions kai in #general
    const sent = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "general", text: "hey <@kai> check this" },
      user: "juno",
    });
    expect(sent.status).toBe(201);
    const boot = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "kai" });
    expect(boot.data.mentionsByChannel.general).toBeGreaterThanOrEqual(1);
    expect(boot.data.unreadByChannel.general).toBeGreaterThanOrEqual(1);
    expect(boot.data.mentionsByChannel.mod_chat ?? 0).toBe(0);
    const read = await call(readPOST as unknown as Handler, "/api/channels/general/read", {
      params: { id: "general" },
      body: {},
      user: "kai",
    });
    expect(read.status).toBe(200);
    const after = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "kai" });
    expect(after.data.mentionsByChannel.general).toBe(0);
    expect(after.data.unreadByChannel.general).toBe(0);
  });

  it("allows text chat in voice channels and shows it in message history", async () => {
    const sent = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "voice-lounge", text: "voice text chat hello" },
      user: "juno",
    });
    expect(sent.status).toBe(201);
    const list = await call(messagesGET as unknown as Handler, "/api/messages?channelId=voice-lounge", {
      method: "GET",
      user: "juno",
    });
    expect(list.status).toBe(200);
    expect(list.data.messages.some((m: { text: string }) => m.text === "voice text chat hello")).toBe(true);
    // people without access still cannot post
    const denied = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "mod-chat", text: "nope" },
      user: "juno",
    });
    expect(denied.status).toBe(403);
  });

  it("creates servers from templates", async () => {
    const res = await call(guildPOST as unknown as Handler, "/api/guilds", {
      body: { name: "Template Test", template: "gaming" },
      user: "me",
    });
    expect(res.status).toBe(201);
    const gid = res.data.guild.id as string;
    const full = await call(guildGET as unknown as Handler, `/api/guilds/${gid}`, { method: "GET", params: { id: gid }, user: "me" });
    const names = full.data.channels.map((c: { name: string }) => c.name);
    expect(names).toContain("general");
    expect(names).toContain("clips");
    expect(names).toContain("find-a-game");
    expect(names).toContain("Game Night");
    expect(full.data.categories.map((c: { name: string }) => c.name)).toEqual(["Text Channels", "Voice Channels"]);
    expect(getStore().auditLog.some((a) => a.action === "GUILD_CREATE" && a.guildId === gid)).toBe(true);
    // an unknown template falls back to the plain default
    const plain = await call(guildPOST as unknown as Handler, "/api/guilds", {
      body: { name: "Plain", template: "nope" },
      user: "me",
    });
    const plainFull = await call(guildGET as unknown as Handler, `/api/guilds/${plain.data.guild.id}`, {
      method: "GET",
      params: { id: plain.data.guild.id },
      user: "me",
    });
    expect(plainFull.data.channels.map((c: { name: string }) => c.name)).toEqual(["general"]);
  });

  it("reorders channels inside a category and enforces Manage Channels", async () => {
    const boot = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "me" });
    const guildId = "g-nexus";
    const rows = boot.data.channels.filter((c: { guildId: string; type: string }) => c.guildId === guildId && c.type !== "thread");
    const byCat: Record<string, string[]> = {};
    for (const c of rows) {
      if (!c.categoryId) continue;
      (byCat[c.categoryId] ??= []).push(c.id);
    }
    const catId = Object.keys(byCat).find((k) => byCat[k].length >= 2);
    expect(catId).toBeTruthy();
    const ids = byCat[catId!];
    const reversed = [...ids].reverse();

    const denied = await call(orderPUT as unknown as Handler, `/api/guilds/${guildId}/channel-order`, {
      method: "PUT",
      params: { id: guildId },
      body: { categoryId: catId, ids: reversed },
      user: "juno",
    });
    expect(denied.status).toBe(403);

    const ok = await call(orderPUT as unknown as Handler, `/api/guilds/${guildId}/channel-order`, {
      method: "PUT",
      params: { id: guildId },
      body: { categoryId: catId, ids: reversed },
      user: "me",
    });
    expect(ok.status).toBe(200);
    const stored = getStore().channels.filter((c) => ids.includes(c.id)).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((c) => c.id);
    expect(stored).toEqual(reversed);

    // a channel from another category is rejected
    const other = rows.find((c: { categoryId: string | null }) => c.categoryId && c.categoryId !== catId && c.categoryId !== rows.find((x: { id: string }) => x.id === ids[0])?.categoryId);
    const bad = await call(orderPUT as unknown as Handler, `/api/guilds/${guildId}/channel-order`, {
      method: "PUT",
      params: { id: guildId },
      body: { categoryId: catId, ids: [ids[0], "general"] },
      user: "me",
    });
    expect(bad.status).toBe(400);
  });

  it("lists, creates, RSVPs and deletes scheduled events", async () => {
    const seed = await call(eventsGET as unknown as Handler, "/api/scheduled-events?guildId=g-nexus", { method: "GET", user: "juno" });
    expect(seed.status).toBe(200);
    expect(seed.data.events.length).toBeGreaterThanOrEqual(1);
    expect(seed.data.events[0].title).toBe("Friday Night Voice Hangout");

    const denied = await call(eventsPOST as unknown as Handler, "/api/scheduled-events", {
      body: { guildId: "g-nexus", title: "Nope", startsAt: new Date(Date.now() + 3600_000).toISOString() },
      user: "juno",
    });
    expect(denied.status).toBe(403);

    const start = new Date(Date.now() + 24 * 3600_000);
    const bad = await call(eventsPOST as unknown as Handler, "/api/scheduled-events", {
      body: { guildId: "g-nexus", title: "Bad", startsAt: "not a date" },
      user: "me",
    });
    expect(bad.status).toBe(400);

    const created = await call(eventsPOST as unknown as Handler, "/api/scheduled-events", {
      body: {
        guildId: "g-drift",
        title: "Movie Night",
        description: "Watch party in voice",
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 3600_000).toISOString(),
        channelId: "garage",
      },
      user: "kai",
    });
    expect(created.status).toBe(201);
    const ev = created.data.event;
    expect(ev.interested).toContain("kai");

    const rsvp = await call(eventPOST as unknown as Handler, `/api/scheduled-events/${ev.id}`, {
      params: { id: ev.id },
      user: "juno",
    });
    expect(rsvp.status).toBe(200);
    expect(rsvp.data.event.interested).toContain("juno");
    const unrsvp = await call(eventPOST as unknown as Handler, `/api/scheduled-events/${ev.id}`, {
      params: { id: ev.id },
      user: "juno",
    });
    expect(unrsvp.data.event.interested).not.toContain("juno");

    const boot = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "kai" });
    expect(boot.data.events.some((e: { id: string }) => e.id === ev.id)).toBe(true);

    const nonMember = await call(eventPOST as unknown as Handler, `/api/scheduled-events/${ev.id}`, {
      params: { id: ev.id },
      user: "theo",
    });
    expect(nonMember.status).toBe(403);

    const deniedDelete = await call(eventDELETE as unknown as Handler, `/api/scheduled-events/${ev.id}`, {
      method: "DELETE",
      params: { id: ev.id },
      user: "juno",
    });
    expect(deniedDelete.status).toBe(403);
    const deleted = await call(eventDELETE as unknown as Handler, `/api/scheduled-events/${ev.id}`, {
      method: "DELETE",
      params: { id: ev.id },
      user: "kai",
    });
    expect(deleted.status).toBe(200);
    expect(getStore().events.some((e) => e.id === ev.id)).toBe(false);
  });

  it("supports before and after date filters in search", async () => {
    const old = new Date(Date.now() - 3 * 86400_000).toISOString();
    getStore().messages.push({
      id: "m-old-1",
      channelId: "general",
      authorId: "juno",
      text: "ancient keyword here",
      ts: old,
      reactions: [],
      attachments: [],
      embeds: [],
      mentions: [],
    });
    const sent = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "general", text: "fresh keyword here" },
      user: "juno",
    });
    expect(sent.status).toBe(201);
    const afterCut = new Date(Date.now() - 86400_000).toISOString();
    const found = await call(searchGET as unknown as Handler, `/api/search?q=keyword&after=${encodeURIComponent(afterCut)}`, {
      method: "GET",
      user: "me",
    });
    expect(found.status).toBe(200);
    expect(found.data.results.map((r: { text: string }) => r.text)).toContain("fresh keyword here");
    expect(found.data.results.map((r: { text: string }) => r.text)).not.toContain("ancient keyword here");

    const beforeCut = new Date(Date.now() - 86400_000).toISOString();
    const older = await call(searchGET as unknown as Handler, `/api/search?q=keyword&before=${encodeURIComponent(beforeCut)}`, {
      method: "GET",
      user: "me",
    });
    expect(older.data.results.map((r: { text: string }) => r.text)).toContain("ancient keyword here");
    expect(older.data.results.map((r: { text: string }) => r.text)).not.toContain("fresh keyword here");
  });
});
