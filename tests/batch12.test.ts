import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { GET as bootstrapGET } from "@/app/api/bootstrap/route";
import { POST as messagesPOST } from "@/app/api/messages/route";
import { POST as readPOST } from "@/app/api/channels/[id]/read/route";
import { PUT as overridePUT } from "@/app/api/channels/[id]/override/route";
import { PUT as notifyPUT } from "@/app/api/guilds/[id]/notify/route";
import { POST as dmClosePOST } from "@/app/api/dm/close/route";
import { POST as groupDmPOST } from "@/app/api/dm/group/route";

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
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data } as { status: number; data: any };
}

describe("Batch 12: server notification overrides and group DM close", () => {
  beforeEach(() => {
    resetStore();
  });

  it("applies a per-server mode: none hides unread and stops notifications, mentions only counts mentions", async () => {
    // clear seeded unread first
    await call(readPOST as unknown as Handler, "/api/channels/general/read", { params: { id: "general" }, body: {}, user: "juno" });
    await call(readPOST as unknown as Handler, "/api/channels/dev-log/read", { params: { id: "dev-log" }, body: {}, user: "juno" });

    const none = await call(notifyPUT as unknown as Handler, "/api/guilds/g-nexus/notify", { method: "PUT", body: { mode: "none" }, params: { id: "g-nexus" }, user: "juno" });
    expect(none.status).toBe(200);
    expect(none.data.settings.serverOverrides["g-nexus"]).toBe("none");

    // plain message + mention in #general, message in #dev-log: nothing counts, no notifications
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "plain in general" }, user: "kai" });
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "hey <@juno> ping" }, user: "kai" });
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "dev-log", text: "log line" }, user: "kai" });
    const muted = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(muted.data.unreadByChannel.general ?? 0).toBe(0);
    expect(muted.data.unreadByChannel["dev-log"] ?? 0).toBe(0);
    expect(muted.data.mentionsByChannel.general ?? 0).toBe(0);
    expect(getStore().notifications.filter((n) => n.userId === "juno" && n.channelId === "general")).toHaveLength(0);
    // a DM is not affected by the server override
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "dm-juno", text: "dm still counts" }, user: "me" });
    expect(getStore().notifications.some((n) => n.userId === "juno" && n.channelId === "dm-juno")).toBe(true);

    // mentions mode: only the mention counts, the plain message stays hidden
    await call(notifyPUT as unknown as Handler, "/api/guilds/g-nexus/notify", { method: "PUT", body: { mode: "mentions" }, params: { id: "g-nexus" }, user: "juno" });
    const mentions = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(mentions.data.unreadByChannel.general).toBe(1);
    expect(mentions.data.mentionsByChannel.general).toBe(1);
    expect(mentions.data.unreadByChannel["dev-log"] ?? 0).toBe(0);
    // a mention sent while in mentions mode notifies; a plain message does not
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "second ping <@juno>" }, user: "kai" });
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "silent plain" }, user: "kai" });
    const mentionNotifs = getStore().notifications.filter((n) => n.userId === "juno" && n.channelId === "general");
    expect(mentionNotifs).toHaveLength(1);
    expect(mentionNotifs[0].kind).toBe("mention");
    // dev-log got no notification (not mentioned)
    expect(getStore().notifications.filter((n) => n.userId === "juno" && n.channelId === "dev-log")).toHaveLength(0);

    // back to all: dev-log's message counts again
    await call(notifyPUT as unknown as Handler, "/api/guilds/g-nexus/notify", { method: "PUT", body: { mode: "all" }, params: { id: "g-nexus" }, user: "juno" });
    const all = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(all.data.unreadByChannel["dev-log"]).toBe(1);
    expect(all.data.unreadByChannel.general).toBe(4);
    expect(getStore().settings.juno.serverOverrides?.["g-nexus"]).toBeUndefined();
  });

  it("lets a channel override sit on top of the server override", async () => {
    await call(readPOST as unknown as Handler, "/api/channels/general/read", { params: { id: "general" }, body: {}, user: "juno" });
    // server muted, but #general set to only mentions -> mention in #general counts, plain does not
    await call(notifyPUT as unknown as Handler, "/api/guilds/g-nexus/notify", { method: "PUT", body: { mode: "none" }, params: { id: "g-nexus" }, user: "juno" });
    const ch = await call(overridePUT as unknown as Handler, "/api/channels/general/override", { method: "PUT", body: { mode: "mentions" }, params: { id: "general" }, user: "juno" });
    expect(ch.status).toBe(200);
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "plain" }, user: "kai" });
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "hello <@juno>" }, user: "kai" });
    let boot = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(boot.data.unreadByChannel.general).toBe(1);
    expect(getStore().notifications.filter((n) => n.userId === "juno" && n.channelId === "general")).toHaveLength(1);
    // channel back to "all" clears the channel override -> the server's none applies again
    await call(overridePUT as unknown as Handler, "/api/channels/general/override", { method: "PUT", body: { mode: "all" }, params: { id: "general" }, user: "juno" });
    boot = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(boot.data.unreadByChannel.general ?? 0).toBe(0);
    // server mentions + channel none -> nothing counts in that channel
    await call(notifyPUT as unknown as Handler, "/api/guilds/g-nexus/notify", { method: "PUT", body: { mode: "mentions" }, params: { id: "g-nexus" }, user: "juno" });
    await call(overridePUT as unknown as Handler, "/api/channels/general/override", { method: "PUT", body: { mode: "none" }, params: { id: "general" }, user: "juno" });
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "yet another <@juno>" }, user: "kai" });
    boot = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(boot.data.unreadByChannel.general ?? 0).toBe(0);
    expect(boot.data.mentionsByChannel.general ?? 0).toBe(0);
  });

  it("validates the server notification API", async () => {
    const bad = await call(notifyPUT as unknown as Handler, "/api/guilds/g-nexus/notify", { method: "PUT", body: { mode: "loud" }, params: { id: "g-nexus" }, user: "juno" });
    expect(bad.status).toBe(400);
    // juno is not a member of g-drift? (she is) -> use an outsider: nova is only in Nexus seed? use a fresh member id that exists but is not in g-nexus
    // create a new guild owned by me and let juno (not a member) try to set it
    const { POST: guildPOST } = await import("@/app/api/guilds/route");
    const g = await call(guildPOST as unknown as Handler, "/api/guilds", { body: { name: "Notify Test", template: "blank" }, user: "me" });
    expect(g.status).toBe(201);
    const denied = await call(notifyPUT as unknown as Handler, `/api/guilds/${g.data.guild.id}/notify`, { method: "PUT", body: { mode: "none" }, params: { id: g.data.guild.id }, user: "juno" });
    expect(denied.status).toBe(403);
    const missing = await call(notifyPUT as unknown as Handler, "/api/guilds/nope/notify", { method: "PUT", body: { mode: "none" }, params: { id: "nope" }, user: "me" });
    expect(missing.status).toBe(404);
  });

  it("closes a group DM and reopens it on a new message", async () => {
    const created = await call(groupDmPOST as unknown as Handler, "/api/dm/group", { body: { recipientIds: ["kai", "juno"], name: "Trio" }, user: "me" });
    expect(created.status).toBe(201);
    const id = created.data.channel.id as string;
    const before = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(before.data.channelPermissions[id]).toBeTruthy();

    // only a recipient can close it
    const outsider = await call(dmClosePOST as unknown as Handler, "/api/dm/close", { body: { channelId: id }, user: "mira" });
    expect(outsider.status).toBe(403);
    const closed = await call(dmClosePOST as unknown as Handler, "/api/dm/close", { body: { channelId: id }, user: "juno" });
    expect(closed.status).toBe(200);
    const hidden = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(hidden.data.channelPermissions[id]).toEqual([]);
    // kai (still a member) can post; that reopens it for juno
    const reopened = await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: id, text: "back in the group" }, user: "kai" });
    expect(reopened.status).toBe(201);
    const back = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(back.data.channelPermissions[id]).toBeTruthy();
  });

  it("creates a member report from the member list flow with the guild id", async () => {
    const rep = await call(
      (await import("@/app/api/reports/route")).POST as unknown as Handler,
      "/api/reports",
      { body: { guildId: "g-nexus", targetType: "member", targetId: "kai", reason: "other" }, user: "juno" },
    );
    expect(rep.status).toBe(201);
    expect(rep.data.report.guildId).toBe("g-nexus");
    expect(rep.data.report.targetId).toBe("kai");
  });
});
