import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore, save } from "@/lib/store";

import { POST as guildPOST } from "@/app/api/guilds/route";
import { POST as channelPOST } from "@/app/api/channels/route";
import { PATCH as channelPATCH } from "@/app/api/channels/[id]/route";
import { GET as postsGET, POST as postsPOST } from "@/app/api/channels/[id]/posts/route";
import { POST as messagePOST } from "@/app/api/messages/route";
import { GET as threadsGET } from "@/app/api/channels/[id]/threads/route";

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
  const g = await call(guildPOST as unknown as Handler, "/api/guilds", { body: { name: "Forum Test", template: "blank" }, user: "me" });
  const guildId = g.data.guild.id as string;
  const c = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId, name: "help-forum", type: "forum", topic: "Ask and answer" }, user: "me" });
  expect(c.status).toBe(201);
  return { guildId, forumId: c.data.channel.id as string, channel: c.data.channel };
}

describe("Batch 14: forum channels", () => {
  beforeEach(() => {
    resetStore();
  });

  it("creates a forum channel with tags and a default sort, editable in channel settings", async () => {
    const { forumId, channel } = await setup();
    expect(channel.type).toBe("forum");
    expect(channel.forumTags).toEqual([]);
    expect(channel.forumSort).toBe("activity");
    // forum channels get no seeded messages and no default text greeting
    expect(getStore().messages.filter((m) => m.channelId === forumId)).toHaveLength(0);

    const set = await call(channelPATCH as unknown as Handler, `/api/channels/${forumId}`, {
      method: "PATCH",
      body: { forumTags: ["help", "bug", "help", "  show and tell  ", ""], forumSort: "latest" },
      params: { id: forumId },
      user: "me",
    });
    expect(set.status).toBe(200);
    expect(set.data.channel.forumTags).toEqual(["help", "bug", "show and tell"]);
    expect(set.data.channel.forumSort).toBe("latest");

    // tags are forum-only
    const text = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId: getStore().guilds.find((x) => x.name === "Forum Test")!.id, name: "plain", type: "text" }, user: "me" });
    const bad = await call(channelPATCH as unknown as Handler, `/api/channels/${text.data.channel.id}`, { method: "PATCH", body: { forumTags: ["x"] }, params: { id: text.data.channel.id }, user: "me" });
    expect(bad.status).toBe(400);
  });

  it("creates posts as threads with a first message, chosen tags, and a readable post list", async () => {
    const { forumId } = await setup();
    await call(channelPATCH as unknown as Handler, `/api/channels/${forumId}`, { method: "PATCH", body: { forumTags: ["help", "bug"] }, params: { id: forumId }, user: "me" });

    const made = await call(postsPOST as unknown as Handler, `/api/channels/${forumId}/posts`, {
      body: { title: "How do I set up the bot?", content: "I want a slash command. Where do I start?", tags: ["help", "not-a-tag"] },
      params: { id: forumId },
      user: "me",
    });
    expect(made.status).toBe(201);
    expect(made.data.thread.type).toBe("thread");
    expect(made.data.thread.parentId).toBe(forumId);
    expect(made.data.post.tags).toEqual(["help"]);
    expect(made.data.post.snippet).toBe("I want a slash command. Where do I start?");
    expect(made.data.post.replyCount).toBe(0);
    expect(made.data.post.authorName).toBe("You");

    // the first message is in the thread and the thread is listed under the forum
    const threadId = made.data.thread.id as string;
    const msgs = getStore().messages.filter((m) => m.channelId === threadId);
    expect(msgs).toHaveLength(1);
    expect(msgs[0].text).toContain("slash command");
    const threads = await call(threadsGET as unknown as Handler, `/api/channels/${forumId}/threads`, { method: "GET", params: { id: forumId }, user: "me" });
    expect(threads.data.threads.some((t: { id: string }) => t.id === threadId)).toBe(true);

    // validation
    const noTitle = await call(postsPOST as unknown as Handler, `/api/channels/${forumId}/posts`, { body: { title: " ", content: "x" }, params: { id: forumId }, user: "me" });
    expect(noTitle.status).toBe(400);
    const noContent = await call(postsPOST as unknown as Handler, `/api/channels/${forumId}/posts`, { body: { title: "x", content: "" }, params: { id: forumId }, user: "me" });
    expect(noContent.status).toBe(400);
    // a text channel is not a forum
    const gid = getStore().guilds.find((x) => x.name === "Forum Test")!.id;
    const text = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId: gid, name: "plain", type: "text" }, user: "me" });
    const wrong = await call(postsPOST as unknown as Handler, `/api/channels/${text.data.channel.id}/posts`, { body: { title: "x", content: "y" }, params: { id: text.data.channel.id }, user: "me" });
    expect(wrong.status).toBe(400);
  });

  it("sorts by newest or latest activity, filters by tag and counts replies", async () => {
    const { guildId, forumId } = await setup();
    // kai joins the test server; nova stays outside
    getStore().roles.find((r) => r.id === guildId)!.memberIds.push("kai");
    save(getStore());
    await call(channelPATCH as unknown as Handler, `/api/channels/${forumId}`, { method: "PATCH", body: { forumTags: ["help", "bug"] }, params: { id: forumId }, user: "me" });

    const a = await call(postsPOST as unknown as Handler, `/api/channels/${forumId}/posts`, { body: { title: "First post", content: "one", tags: ["help"] }, params: { id: forumId }, user: "me" });
    await new Promise((r) => setTimeout(r, 15));
    const b = await call(postsPOST as unknown as Handler, `/api/channels/${forumId}/posts`, { body: { title: "Second post", content: "two", tags: ["bug"] }, params: { id: forumId }, user: "kai" });
    expect(b.status).toBe(201);
    await new Promise((r) => setTimeout(r, 15));
    // kai replies in the first post -> it becomes the latest activity
    const reply = await call(messagePOST as unknown as Handler, "/api/messages", { body: { channelId: a.data.post.id, text: "Here is how: /help" }, user: "kai" });
    expect(reply.status).toBe(201);

    const latest = await call(postsGET as unknown as Handler, `/api/channels/${forumId}/posts?sort=latest`, { method: "GET", params: { id: forumId }, user: "me" });
    expect(latest.data.posts.map((p: { name: string }) => p.name)).toEqual(["Second post", "First post"]);

    const activity = await call(postsGET as unknown as Handler, `/api/channels/${forumId}/posts?sort=activity`, { method: "GET", params: { id: forumId }, user: "me" });
    expect(activity.data.posts.map((p: { name: string }) => p.name)).toEqual(["First post", "Second post"]);
    const first = activity.data.posts[0];
    expect(first.replyCount).toBe(1);
    expect(first.messageCount).toBe(2);
    expect(first.lastActivityAt > first.createdAt).toBe(true);

    const byTag = await call(postsGET as unknown as Handler, `/api/channels/${forumId}/posts?tag=help`, { method: "GET", params: { id: forumId }, user: "me" });
    expect(byTag.data.posts.map((p: { name: string }) => p.name)).toEqual(["First post"]);
    const noTag = await call(postsGET as unknown as Handler, `/api/channels/${forumId}/posts?tag=nope`, { method: "GET", params: { id: forumId }, user: "me" });
    expect(noTag.data.posts).toEqual([]);
    // the guild is not required in the URL, but the channel must be accessible
    const outside = await call(postsGET as unknown as Handler, `/api/channels/${forumId}/posts`, { method: "GET", params: { id: forumId }, user: "nova" });
    expect(outside.status).toBe(403);
    expect(guildId).toBeTruthy();
  });
});
