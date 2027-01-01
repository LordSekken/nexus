import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { POST as guildPOST } from "@/app/api/guilds/route";
import { POST as channelPOST } from "@/app/api/channels/route";
import { GET as followGET, POST as followPOST, DELETE as followDELETE } from "@/app/api/channels/[id]/follow/route";
import { POST as messagePOST } from "@/app/api/messages/route";
import { POST as crosspostPOST } from "@/app/api/messages/[id]/crosspost/route";
import { GET as auditGET } from "@/app/api/guilds/[id]/audit-log/route";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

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
  const a = await call(guildPOST as unknown as Handler, "/api/guilds", { body: { name: "Source Server", template: "blank" }, user: "me" });
  const b = await call(guildPOST as unknown as Handler, "/api/guilds", { body: { name: "Target Server", template: "blank" }, user: "me" });
  const srcGuild = a.data.guild.id as string;
  const tgtGuild = b.data.guild.id as string;
  const news = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId: srcGuild, name: "news", type: "announcement", topic: "Server news" }, user: "me" });
  const feed = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId: tgtGuild, name: "feed", type: "text" }, user: "me" });
  return { srcGuild, tgtGuild, newsId: news.data.channel.id as string, feedId: feed.data.channel.id as string };
}

describe("Batch 14: announcement channels (follow + crosspost)", () => {
  beforeEach(() => {
    resetStore();
  });

  it("follows an announcement channel from another server into a text channel and lists both sides", async () => {
    const { srcGuild, tgtGuild, newsId, feedId } = await setup();
    const follow = await call(followPOST as unknown as Handler, `/api/channels/${feedId}/follow`, { body: { sourceChannelId: newsId }, params: { id: feedId }, user: "me" });
    expect(follow.status).toBe(201);
    expect(follow.data.follow.sourceChannelId).toBe(newsId);
    expect(follow.data.follow.targetChannelId).toBe(feedId);

    const dup = await call(followPOST as unknown as Handler, `/api/channels/${feedId}/follow`, { body: { sourceChannelId: newsId }, params: { id: feedId }, user: "me" });
    expect(dup.status).toBe(409);

    const targetSide = await call(followGET as unknown as Handler, `/api/channels/${feedId}/follow`, { method: "GET", params: { id: feedId }, user: "me" });
    expect(targetSide.data.followers).toHaveLength(1);
    expect(targetSide.data.followers[0]).toMatchObject({ sourceChannelId: newsId, sourceChannelName: "news", sourceGuildName: "Source Server" });
    // the channel now follows it, so it is not offered again
    expect(targetSide.data.available.some((c: { id: string }) => c.id === newsId)).toBe(false);

    const sourceSide = await call(followGET as unknown as Handler, `/api/channels/${newsId}/follow`, { method: "GET", params: { id: newsId }, user: "me" });
    expect(sourceSide.data.following).toHaveLength(1);
    expect(sourceSide.data.following[0]).toMatchObject({ targetChannelId: feedId, targetChannelName: "feed", targetGuildName: "Target Server" });

    // audit on the target server
    const log = await call(auditGET as unknown as Handler, `/api/guilds/${tgtGuild}/audit-log`, { method: "GET", params: { id: tgtGuild }, user: "me" });
    expect(log.data.entries.some((e: { action: string }) => e.action === "ANNOUNCEMENT_FOLLOW")).toBe(true);

    // unfollow
    const un = await call(followDELETE as unknown as Handler, `/api/channels/${feedId}/follow?sourceChannelId=${newsId}`, { method: "DELETE", params: { id: feedId }, user: "me" });
    expect(un.status).toBe(200);
    const after = await call(followGET as unknown as Handler, `/api/channels/${feedId}/follow`, { method: "GET", params: { id: feedId }, user: "me" });
    expect(after.data.followers).toHaveLength(0);
    expect(after.data.available.some((c: { id: string }) => c.id === newsId)).toBe(true);
    expect(srcGuild).toBeTruthy();
  });

  it("rejects bad follows: same server, voice target, non-announcement source, no permission", async () => {
    const { srcGuild, newsId, feedId } = await setup();
    const sameGuild = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId: srcGuild, name: "news-feed", type: "text" }, user: "me" });
    const same = await call(followPOST as unknown as Handler, `/api/channels/${sameGuild.data.channel.id}/follow`, { body: { sourceChannelId: newsId }, params: { id: sameGuild.data.channel.id }, user: "me" });
    expect(same.status).toBe(400);

    const voice = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId: (await call(guildPOST as unknown as Handler, "/api/guilds", { body: { name: "Third", template: "blank" }, user: "me" })).data.guild.id, name: "lounge", type: "voice" }, user: "me" });
    const intoVoice = await call(followPOST as unknown as Handler, `/api/channels/${voice.data.channel.id}/follow`, { body: { sourceChannelId: newsId }, params: { id: voice.data.channel.id }, user: "me" });
    expect(intoVoice.status).toBe(400);

    const notAnnouncement = await call(followPOST as unknown as Handler, `/api/channels/${feedId}/follow`, { body: { sourceChannelId: feedId }, params: { id: feedId }, user: "me" });
    expect(notAnnouncement.status).toBe(400);
    const textSource = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId: srcGuild, name: "chat", type: "text" }, user: "me" });
    const badSource = await call(followPOST as unknown as Handler, `/api/channels/${feedId}/follow`, { body: { sourceChannelId: textSource.data.channel.id }, params: { id: feedId }, user: "me" });
    expect(badSource.status).toBe(400);

    // someone outside both servers (juno) cannot follow or see
    const denied = await call(followPOST as unknown as Handler, `/api/channels/${feedId}/follow`, { body: { sourceChannelId: newsId }, params: { id: feedId }, user: "juno" });
    expect([403, 404]).toContain(denied.status);
    const missing = await call(followPOST as unknown as Handler, `/api/channels/${feedId}/follow`, { body: {}, params: { id: feedId }, user: "me" });
    expect(missing.status).toBe(400);
  });

  it("crossposts an announcement message to every follower channel and marks both copies", async () => {
    const { srcGuild, tgtGuild, newsId, feedId } = await setup();
    await call(followPOST as unknown as Handler, `/api/channels/${feedId}/follow`, { body: { sourceChannelId: newsId }, params: { id: feedId }, user: "me" });

    // members can post in an announcement channel
    const msg = await call(messagePOST as unknown as Handler, "/api/messages", { body: { channelId: newsId, text: "Release 0.4 is out today!" }, user: "me" });
    expect(msg.status).toBe(201);
    const before = getStore().messages.filter((m) => m.channelId === feedId);
    expect(before).toHaveLength(0);

    const pub = await call(crosspostPOST as unknown as Handler, `/api/messages/${msg.data.message.id}/crosspost`, { params: { id: msg.data.message.id }, user: "me" });
    expect(pub.status).toBe(200);
    expect(pub.data.delivered).toBe(1);
    expect(pub.data.message.crosspostedAt).toBeTruthy();

    // a copy arrived in the follower channel, marked with where it came from
    const copies = getStore().messages.filter((m) => m.channelId === feedId);
    expect(copies).toHaveLength(1);
    expect(copies[0].text).toBe("Release 0.4 is out today!");
    expect(copies[0].authorId).toBe("me");
    expect(copies[0].crosspostedFrom).toMatchObject({ channelId: newsId, channelName: "news", messageId: msg.data.message.id, guildId: srcGuild });

    // publishing the same message twice is refused
    const again = await call(crosspostPOST as unknown as Handler, `/api/messages/${msg.data.message.id}/crosspost`, { params: { id: msg.data.message.id }, user: "me" });
    expect(again.status).toBe(409);

    // audit entries for both actions on the source server
    const log = await call(auditGET as unknown as Handler, `/api/guilds/${srcGuild}/audit-log`, { method: "GET", params: { id: srcGuild }, user: "me" });
    const actions = (log.data.entries as Array<{ action: string }>).map((e) => e.action);
    expect(actions).toContain("MESSAGE_CROSSPOST");
    expect(tgtGuild).toBeTruthy();
  });

  it("only announcement messages can be published, and only by the author or a moderator; followers get it after unfollow", async () => {
    const { tgtGuild, srcGuild, newsId, feedId } = await setup();
    await call(followPOST as unknown as Handler, `/api/channels/${feedId}/follow`, { body: { sourceChannelId: newsId }, params: { id: feedId }, user: "me" });

    const plain = await call(messagePOST as unknown as Handler, "/api/messages", { body: { channelId: feedId, text: "just chat" }, user: "me" });
    const notAnn = await call(crosspostPOST as unknown as Handler, `/api/messages/${plain.data.message.id}/crosspost`, { params: { id: plain.data.message.id }, user: "me" });
    expect(notAnn.status).toBe(400);

    // kai is a member of the target server only (no Manage Messages there); mira is a member of the source server without Manage Messages
    const everyone = getStore().roles.find((r) => r.id === tgtGuild)!;
    everyone.memberIds.push("kai");
    const srcEveryone = getStore().roles.find((r) => r.id === srcGuild)!;
    srcEveryone.memberIds.push("mira");

    const msg = await call(messagePOST as unknown as Handler, "/api/messages", { body: { channelId: newsId, text: "Posted by me" }, user: "me" });
    // mira wrote her own message -> she may publish it; she cannot publish mine
    const mineByMira = await call(crosspostPOST as unknown as Handler, `/api/messages/${msg.data.message.id}/crosspost`, { params: { id: msg.data.message.id }, user: "mira" });
    expect(mineByMira.status).toBe(403);
    const miraMsg = await call(messagePOST as unknown as Handler, "/api/messages", { body: { channelId: newsId, text: "Mira news" }, user: "mira" });
    const miraPub = await call(crosspostPOST as unknown as Handler, `/api/messages/${miraMsg.data.message.id}/crosspost`, { params: { id: miraMsg.data.message.id }, user: "mira" });
    expect(miraPub.status).toBe(200);
    expect(miraPub.data.delivered).toBe(1);
    expect(getStore().messages.filter((m) => m.channelId === feedId && m.crosspostedFrom)).toHaveLength(1);

    // unfollow -> the next publish delivers 0 and no copy appears
    await call(followDELETE as unknown as Handler, `/api/channels/${feedId}/follow?sourceChannelId=${newsId}`, { method: "DELETE", params: { id: feedId }, user: "me" });
    const msg2 = await call(messagePOST as unknown as Handler, "/api/messages", { body: { channelId: newsId, text: "After unfollow" }, user: "me" });
    const pub2 = await call(crosspostPOST as unknown as Handler, `/api/messages/${msg2.data.message.id}/crosspost`, { params: { id: msg2.data.message.id }, user: "me" });
    expect(pub2.status).toBe(200);
    expect(pub2.data.delivered).toBe(0);
    expect(getStore().messages.filter((m) => m.channelId === feedId && m.crosspostedFrom)).toHaveLength(1);
  });
});
