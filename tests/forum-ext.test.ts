import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { POST as guildPOST } from "@/app/api/guilds/route";
import { POST as channelPOST } from "@/app/api/channels/route";
import { PATCH as channelPATCH } from "@/app/api/channels/[id]/route";
import { POST as followersPOST } from "@/app/api/channels/[id]/posts/route";
import { GET as postsGET } from "@/app/api/channels/[id]/posts/route";
import { POST as threadsPOST } from "@/app/api/channels/[id]/threads/route";
import { POST as resolvePOST } from "@/app/api/threads/[id]/resolve/route";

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
  const g = await call(guildPOST, "/api/guilds", { body: { name: "Forum Ext", template: "blank" }, user: "me" });
  const guildId = g.data.guild.id as string;
  getStore().roles.find((r) => r.id === guildId)!.memberIds.push("kai", "mira");
  const text = await call(channelPOST, "/api/channels", { body: { guildId, name: "chat", type: "text" }, user: "me" });
  const forum = await call(channelPOST, "/api/channels", { body: { guildId, name: "help", type: "forum" }, user: "me" });
  return { guildId, textId: text.data.channel.id as string, forumId: forum.data.channel.id as string };
}

describe("Batch 15: forum layout support in the API (gallery data, thread tags, auto-archive, resolved)", () => {
  beforeEach(() => {
    resetStore();
  });

  it("normal threads accept tags, limited to the channel's thread tags when set", async () => {
    const { guildId, textId, forumId } = await setup();
    // no theme tags yet: any clean tag is accepted (trimmed to 24 chars, max 5, no duplicates)
    const free = await call(threadsPOST, `/api/channels/${textId}/threads`, { body: { name: "free thread", tags: ["question", "Question", "  solved  ", "x".repeat(40)] }, params: { id: textId }, user: "me" });
    expect(free.status).toBe(201);
    expect(free.data.thread.tags).toEqual(["question", "solved", "x".repeat(24)]);

    // channel settings: thread tags list
    const set = await call(channelPATCH, `/api/channels/${textId}`, { method: "PATCH", body: { threadTags: ["question", "solved", "solved", " bug "] }, params: { id: textId }, user: "me" });
    expect(set.status).toBe(200);
    expect(set.data.channel.threadTags).toEqual(["question", "solved", "bug"]);
    const log = getStore().auditLog.filter((a) => a.guildId === guildId && a.action === "CHANNEL_UPDATE" && a.detail === "question, solved, bug");
    expect(log).toHaveLength(1);

    // now only the listed tags are kept
    const limited = await call(threadsPOST, `/api/channels/${textId}/threads`, { body: { name: "limited thread", tags: ["solved", "random", "bug"] }, params: { id: textId }, user: "kai" });
    expect(limited.status).toBe(201);
    expect(limited.data.thread.tags).toEqual(["solved", "bug"]);

    // forum channels keep using their own forum tags, not thread tags
    const badForum = await call(channelPATCH, `/api/channels/${forumId}`, { method: "PATCH", body: { threadTags: ["x"] }, params: { id: forumId }, user: "me" });
    expect(badForum.status).toBe(400);
  });

  it("auto-archives inactive forum posts after the configured hours and lists only active ones", async () => {
    const { forumId, textId } = await setup();
    const bad = await call(channelPATCH, `/api/channels/${forumId}`, { method: "PATCH", body: { forumArchiveHours: -5 }, params: { id: forumId }, user: "me" });
    expect(bad.status).toBe(400);
    const onText = await call(channelPATCH, `/api/channels/${textId}`, { method: "PATCH", body: { forumArchiveHours: 24 }, params: { id: textId }, user: "me" });
    expect(onText.status).toBe(400);

    const set = await call(channelPATCH, `/api/channels/${forumId}`, { method: "PATCH", body: { forumArchiveHours: 24 }, params: { id: forumId }, user: "me" });
    expect(set.status).toBe(200);
    expect(set.data.channel.forumArchiveHours).toBe(24);

    const oldPost = await call(followersPOST, `/api/channels/${forumId}/posts`, { body: { title: "Old post", content: "no activity for days" }, params: { id: forumId }, user: "me" });
    const newPost = await call(followersPOST, `/api/channels/${forumId}/posts`, { body: { title: "Fresh post", content: "just posted" }, params: { id: forumId }, user: "me" });
    expect(oldPost.status).toBe(201);
    expect(newPost.status).toBe(201);

    // backdate the old post's first message and creation by 3 days
    const s = getStore();
    const oldThread = s.channels.find((c) => c.id === oldPost.data.post.id)!;
    const oldTs = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    oldThread.createdAt = oldTs;
    for (const m of s.messages) if (m.channelId === oldThread.id) m.ts = oldTs;
    // 12 hours ago would still be inside the fresh post; make the fresh one 2 hours old too
    const freshTs = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    const newThread = s.channels.find((c) => c.id === newPost.data.post.id)!;
    newThread.createdAt = freshTs;
    for (const m of s.messages) if (m.channelId === newThread.id) m.ts = freshTs;

    const list = await call(postsGET, `/api/channels/${forumId}/posts`, { method: "GET", params: { id: forumId }, user: "me" });
    expect(list.status).toBe(200);
    expect(list.data.posts.map((p: { name: string }) => p.name)).toEqual(["Fresh post"]);

    // the old thread is archived by the system, with an audit entry
    const archived = getStore().channels.find((c) => c.id === oldThread.id)!;
    expect(archived.archived).toBe(true);
    expect(archived.archivedBySystem).toBe(true);
    expect(getStore().auditLog.some((a) => a.action === "THREAD_ARCHIVE" && a.target.includes("inactive post"))).toBe(true);

    // posts stay listed without archiving when the setting is off
    await call(channelPATCH, `/api/channels/${forumId}`, { method: "PATCH", body: { forumArchiveHours: 0 }, params: { id: forumId }, user: "me" });
    const third = await call(followersPOST, `/api/channels/${forumId}/posts`, { body: { title: "Third post", content: "ancient but allowed" }, params: { id: forumId }, user: "me" });
    const t3 = getStore().channels.find((c) => c.id === third.data.post.id)!;
    t3.createdAt = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
    for (const m of getStore().messages) if (m.channelId === t3.id) m.ts = t3.createdAt!;
    const list2 = await call(postsGET, `/api/channels/${forumId}/posts`, { method: "GET", params: { id: forumId }, user: "me" });
    expect(list2.data.posts.some((p: { id: string }) => p.id === t3.id)).toBe(true);
    expect(getStore().channels.find((c) => c.id === t3.id)!.archived).toBeFalsy();
  });

  it("resolved flag on forum posts: author or Manage Threads only; lists resolved state", async () => {
    const { forumId, textId } = await setup();
    const made = await call(followersPOST, `/api/channels/${forumId}/posts`, { body: { title: "Help me", content: "How does this work?" }, params: { id: forumId }, user: "kai" });
    const postId = made.data.post.id as string;
    expect(made.data.post.resolved).toBe(false);

    // another plain member (mira) cannot resolve kai's post
    const denied = await call(resolvePOST, `/api/threads/${postId}/resolve`, { body: { resolved: true }, params: { id: postId }, user: "mira" });
    expect(denied.status).toBe(403);
    // the author can
    const byAuthor = await call(resolvePOST, `/api/threads/${postId}/resolve`, { body: { resolved: true }, params: { id: postId }, user: "kai" });
    expect(byAuthor.status).toBe(200);
    expect(byAuthor.data.thread.postResolved).toBe(true);
    const list = await call(postsGET, `/api/channels/${forumId}/posts`, { method: "GET", params: { id: forumId }, user: "me" });
    expect(list.data.posts.find((p: { id: string }) => p.id === postId).resolved).toBe(true);

    // a moderator (Manage Threads, here the owner) can reopen it
    const owner = getStore().roles.find((r) => r.id === getStore().guilds.find((g) => g.name === "Forum Ext")!.id)!;
    owner.memberIds.push("me");
    const reopened = await call(resolvePOST, `/api/threads/${postId}/resolve`, { body: { resolved: false }, params: { id: postId }, user: "me" });
    expect(reopened.status).toBe(200);
    expect(reopened.data.thread.postResolved).toBe(false);
    expect(getStore().auditLog.some((a) => a.action === "POST_RESOLVED")).toBe(true);
    expect(getStore().auditLog.some((a) => a.action === "POST_REOPENED")).toBe(true);

    // a normal thread (not in a forum) cannot be resolved; text channels are not posts
    const normal = await call(threadsPOST, `/api/channels/${textId}/threads`, { body: { name: "plain thread" }, params: { id: textId }, user: "me" });
    const notPost = await call(resolvePOST, `/api/threads/${normal.data.thread.id}/resolve`, { body: { resolved: true }, params: { id: normal.data.thread.id }, user: "me" });
    expect(notPost.status).toBe(400);
    const notThread = await call(resolvePOST, `/api/threads/${textId}/resolve`, { body: { resolved: true }, params: { id: textId }, user: "me" });
    expect(notThread.status).toBe(400);
  });
});
