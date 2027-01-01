import { beforeEach, describe, expect, it } from "vitest";
import {
  addMessage,
  createDm,
  createGroupDm,
  createThread,
  deleteMessage,
  editMessage,
  getMessages,
  getPinnedMessages,
  getStore,
  getTyping,
  getUnreadMap,
  markRead,
  resetStore,
  searchMessages,
  setPinned,
  setTyping,
  toggleReaction,
  viewMessage,
} from "@/lib/store";
import { ApiError } from "@/lib/store";

describe("messages, reactions, threads, search", () => {
  beforeEach(() => {
    resetStore();
  });

  it("sends a message with a reply, mention, attachment and link embed", () => {
    const msg = addMessage({
      channelId: "general",
      authorId: "me",
      text: "reply to <@mira> see https://example.com/notes",
      replyToId: "m6",
      attachments: [{ name: "shot.png", size: 100, type: "image/png", url: "https://example.com/shot.png" }],
    });
    expect(msg.mentions).toContain("mira");
    expect(msg.replyToId).toBe("m6");
    expect(msg.attachments[0].name).toBe("shot.png");
    expect(msg.attachments[0].type).toBe("image/png");
    expect(msg.embeds[0].type).toBe("link");
    const img = addMessage({ channelId: "general", authorId: "me", text: "look https://example.com/pic.png" });
    expect(img.embeds[0].type).toBe("image");
    // mira gets a notification for the mention
    expect(getStore().notifications.some((n) => n.userId === "mira" && n.kind === "mention")).toBe(true);
  });

  it("adds a link embed for plain URLs", () => {
    const msg = addMessage({ channelId: "dev-log", authorId: "me", text: "check https://nexus.example/x" });
    expect(msg.embeds.length).toBe(1);
    expect(msg.embeds[0].type).toBe("link");
    expect(msg.embeds[0].url).toBe("https://nexus.example/x");
  });

  it("requires text or an attachment", () => {
    expect(() => addMessage({ channelId: "general", authorId: "me", text: "   " })).toThrow(ApiError);
  });

  it("enforces SEND_MESSAGES on the server side", () => {
    // Theo has a member deny in dev-log
    expect(() => addMessage({ channelId: "dev-log", authorId: "theo", text: "hi" })).toThrow(/SEND_MESSAGES/);
    expect(() => addMessage({ channelId: "mod-chat", authorId: "juno", text: "peek" })).toThrow(/cannot view/);
    // Mira is Mod and can post in staff chat
    expect(addMessage({ channelId: "mod-chat", authorId: "mira", text: "on it" }).id).toBeTruthy();
  });

  it("edits and deletes own messages, and blocks other members", () => {
    const msg = addMessage({ channelId: "general", authorId: "me", text: "typo" });
    const edited = editMessage(msg.id, "fixed", "me");
    expect(edited.text).toBe("fixed");
    expect(edited.editedAt).toBeTruthy();
    expect(() => editMessage(msg.id, "hack", "juno")).toThrow(/own messages/);
    expect(() => deleteMessage(msg.id, "juno")).toThrow(/own messages/);
    // moderators can delete other people's messages
    deleteMessage(msg.id, "mira");
    expect(getMessages("general").some((m) => m.id === msg.id)).toBe(false);
  });

  it("toggles reactions per user", () => {
    let m = toggleReaction("m1", "🔥", "me");
    let v = viewMessage(m, "me");
    let r = v.reactions.find((x) => x.emoji === "🔥")!;
    expect(r.count).toBe(4);
    expect(r.me).toBe(true);
    m = toggleReaction("m1", "🔥", "me");
    v = viewMessage(m, "me");
    r = v.reactions.find((x) => x.emoji === "🔥")!;
    expect(r.count).toBe(3);
    expect(r.me).toBe(false);
  });

  it("pins and unpins with permission checks", () => {
    expect(() => setPinned("m1", true, "juno")).toThrow(); // no PIN_MESSAGES on Member
    const pinned = setPinned("m1", true, "me");
    expect(pinned.pinned).toBe(true);
    expect(getPinnedMessages("general").map((m) => m.id)).toContain("m1");
    setPinned("m1", false, "me");
    expect(getPinnedMessages("general").map((m) => m.id)).not.toContain("m1");
  });

  it("creates threads from a message and copies the starter message", () => {
    const t = createThread("design", { name: "palette votes", messageId: "m13", actorId: "juno" });
    expect(t.type).toBe("thread");
    expect(t.parentId).toBe("design");
    expect(getMessages(t.id).length).toBe(1);
    expect(getMessages(t.id)[0].text).toContain("message radius");
  });

  it("tracks unread counts and clears them with markRead", () => {
    const before = getUnreadMap(getStore(), "me");
    expect(before.general).toBeGreaterThan(0);
    markRead("general", "me");
    const after = getUnreadMap(getStore(), "me");
    expect(after.general).toBe(0);
  });

  it("tracks typing per channel and user", () => {
    setTyping("general", "mira");
    expect(getTyping("general", "me").map((t) => t.id)).toContain("mira");
    expect(getTyping("general", "mira").map((t) => t.id)).not.toContain("mira");
  });

  it("searches with filters: author, channel, has, pinned, mentions", () => {
    const s = getStore();
    expect(searchMessages({ q: "nebula" }, "me").length).toBeGreaterThan(0);
    expect(searchMessages({ from: "kai" }, "me").every((m) => m.authorId === "kai")).toBe(true);
    expect(searchMessages({ inChannelId: "dev-log" }, "me").every((m) => m.channelId === "dev-log")).toBe(true);
    expect(searchMessages({ has: "file" }, "me").length).toBe(1);
    expect(searchMessages({ has: "embed" }, "me").some((m) => m.id === "m10b")).toBe(true);
    expect(searchMessages({ pinned: true }, "me").some((m) => m.id === "m7")).toBe(true);
    expect(searchMessages({ mentions: "me" }, "me").some((m) => m.id === "m6")).toBe(true);
    // Juno cannot see staff chat results
    expect(searchMessages({ q: "troll" }, "juno").length).toBe(0);
    expect(searchMessages({ q: "troll" }, "me").length).toBe(1);
  });

  it("creates DMs and group DMs", () => {
    const dm = createDm("theo", "me");
    expect(dm.type).toBe("dm");
    const gdm = createGroupDm({ recipientIds: ["mira", "kai"], name: "Track day" });
    expect(gdm.recipientIds?.length).toBe(3);
    const msg = addMessage({ channelId: gdm.id, authorId: "me", text: "hello group" });
    expect(msg.id).toBeTruthy();
    expect(getStore().notifications.some((n) => n.userId === "mira" && n.kind === "dm")).toBe(true);
  });

  it("enforces slowmode", () => {
    const s = getStore();
    s.channels.find((c) => c.id === "design")!.slowmodeSec = 60;
    addMessage({ channelId: "design", authorId: "juno", text: "first" });
    expect(() => addMessage({ channelId: "design", authorId: "juno", text: "second" })).toThrow(/Slowmode/);
  });
});
