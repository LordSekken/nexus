import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { POST as guildPOST } from "@/app/api/guilds/route";
import { POST as channelPOST } from "@/app/api/channels/route";
import { PATCH as channelPATCH } from "@/app/api/channels/[id]/route";
import { POST as messagePOST } from "@/app/api/messages/route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: NextRequest, ctx: any) => Promise<Response>;

async function call(handler: Handler, path: string, options: { method?: string; body?: unknown; user?: string; params?: Record<string, string> } = {}) {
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

async function setup() {
  const g = await call(guildPOST, "/api/guilds", { body: { name: "Slow Test", template: "blank" }, user: "me" });
  const guildId = g.data.guild.id as string;
  getStore().roles.find((r) => r.id === guildId)!.memberIds.push("kai");
  const c = await call(channelPOST, "/api/channels", { body: { guildId, name: "calm", type: "text" }, user: "me" });
  return { guildId, channelId: c.data.channel.id as string };
}

describe("Batch 14: per-channel slowmode", () => {
  beforeEach(() => {
    resetStore();
  });

  it("saves slowmode from channel settings, clamped to 0-21600 seconds, and shows it on the channel", async () => {
    const { channelId } = await setup();
    const set = await call(channelPATCH, `/api/channels/${channelId}`, { method: "PATCH", body: { slowmodeSec: 10 }, params: { id: channelId }, user: "me" });
    expect(set.status).toBe(200);
    expect(set.data.channel.slowmodeSec).toBe(10);

    const big = await call(channelPATCH, `/api/channels/${channelId}`, { method: "PATCH", body: { slowmodeSec: 999999 }, params: { id: channelId }, user: "me" });
    expect(big.data.channel.slowmodeSec).toBe(21600);
    const bad = await call(channelPATCH, `/api/channels/${channelId}`, { method: "PATCH", body: { slowmodeSec: "abc" }, params: { id: channelId }, user: "me" });
    expect(bad.data.channel.slowmodeSec).toBe(0);
    const off = await call(channelPATCH, `/api/channels/${channelId}`, { method: "PATCH", body: { slowmodeSec: 0 }, params: { id: channelId }, user: "me" });
    expect(off.data.channel.slowmodeSec).toBe(0);
  });

  it("blocks a second message from a member during slowmode with 429 and the wait time; moderators bypass; off lets them send again", async () => {
    const { channelId } = await setup();
    await call(channelPATCH, `/api/channels/${channelId}`, { method: "PATCH", body: { slowmodeSec: 30 }, params: { id: channelId }, user: "me" });

    // kai is a plain member: first message ok
    const first = await call(messagePOST, "/api/messages", { body: { channelId, text: "one" }, user: "kai" });
    expect(first.status).toBe(201);
    // second message right away is refused with the wait time
    const second = await call(messagePOST, "/api/messages", { body: { channelId, text: "two" }, user: "kai" });
    expect(second.status).toBe(429);
    const wait = /Slowmode: wait (\d+)s/.exec(second.data.error)![1];
    expect(Number(wait)).toBeGreaterThan(25);
    expect(Number(wait)).toBeLessThanOrEqual(30);

    // me (Manage Messages) is not slowed down
    const a = await call(messagePOST, "/api/messages", { body: { channelId, text: "mod one" }, user: "me" });
    const b = await call(messagePOST, "/api/messages", { body: { channelId, text: "mod two" }, user: "me" });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);

    // another plain member is not affected by kai's wait
    const every = getStore().roles.find((r) => r.id === getStore().guilds.find((g) => g.name === "Slow Test")!.id)!;
    every.memberIds.push("mira");
    const mira = await call(messagePOST, "/api/messages", { body: { channelId, text: "hi from mira" }, user: "mira" });
    expect(mira.status).toBe(201);

    // slowmode per channel: a second channel in the same server has no slowmode
    const other = await call(channelPOST, "/api/channels", { body: { guildId: getStore().guilds.find((g) => g.name === "Slow Test")!.id, name: "fast", type: "text" }, user: "me" });
    const fast1 = await call(messagePOST, "/api/messages", { body: { channelId: other.data.channel.id, text: "one" }, user: "kai" });
    const fast2 = await call(messagePOST, "/api/messages", { body: { channelId: other.data.channel.id, text: "two" }, user: "kai" });
    expect(fast1.status).toBe(201);
    expect(fast2.status).toBe(201);

    // turning slowmode off lets kai send again
    await call(channelPATCH, `/api/channels/${channelId}`, { method: "PATCH", body: { slowmodeSec: 0 }, params: { id: channelId }, user: "me" });
    const again = await call(messagePOST, "/api/messages", { body: { channelId, text: "three" }, user: "kai" });
    expect(again.status).toBe(201);
  });
});
