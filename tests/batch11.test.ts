import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";
import { subscribe } from "@/lib/events";

import { GET as bootstrapGET } from "@/app/api/bootstrap/route";
import { GET as messagesGET, POST as messagesPOST } from "@/app/api/messages/route";
import { POST as forwardPOST } from "@/app/api/messages/[id]/forward/route";
import { POST as reportsPOST, GET as reportsGET } from "@/app/api/reports/route";
import { PATCH as reportPATCH } from "@/app/api/reports/[id]/route";
import { PUT as screeningPUT, POST as screeningPOST } from "@/app/api/guilds/[id]/screening/route";
import { POST as interactionsPOST } from "@/app/api/interactions/route";
import { POST as callbackPOST } from "@/app/api/interactions/[id]/callback/route";
import { GET as blocksGET, POST as blocksPOST, DELETE as blocksDELETE } from "@/app/api/blocks/route";
import { POST as dmClosePOST } from "@/app/api/dm/close/route";
import { POST as dmPOST } from "@/app/api/dm/route";
import { POST as archivePOST } from "@/app/api/threads/[id]/archive/route";
import { PUT as overridePUT } from "@/app/api/channels/[id]/override/route";
import { POST as readPOST } from "@/app/api/channels/[id]/read/route";
import { POST as guildPOST } from "@/app/api/guilds/route";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(
  handler: Handler,
  path: string,
  options: { method?: string; body?: unknown; user?: string; token?: string; params?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  if (options.token) headers["authorization"] = `Bearer ${options.token}`;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data } as { status: number; data: any };
}

const BOT = "nexus-bot-aria-token-1";

describe("Batch 11: reports, screening, interactions, misc", () => {
  beforeEach(() => {
    resetStore();
  });

  it("handles reports with warn, timeout, kick, ban and dismiss plus audit entries", async () => {
    // juno reports kai's seeded message m1 in #general
    const rep = await call(reportsPOST as unknown as Handler, "/api/reports", {
      body: { targetType: "message", targetId: "m1", reason: "spam", detail: "too many promos" },
      user: "juno",
    });
    expect(rep.status).toBe(201);
    expect(rep.data.report.status).toBe("open");
    expect(rep.data.report.targetId).toBe("kai");
    expect(rep.data.report.messageId).toBe("m1");

    // non-moderator cannot list
    const denied = await call(reportsGET as unknown as Handler, "/api/reports?guildId=g-nexus", { method: "GET", user: "juno" });
    expect(denied.status).toBe(403);

    const list = await call(reportsGET as unknown as Handler, "/api/reports?guildId=g-nexus", { method: "GET", user: "me" });
    expect(list.status).toBe(200);
    expect(list.data.reports.some((r: { id: string }) => r.id === rep.data.report.id)).toBe(true);

    // warn
    const warned = await call(reportPATCH as unknown as Handler, `/api/reports/${rep.data.report.id}`, {
      method: "PATCH",
      body: { action: "warn", note: "please stop" },
      params: { id: rep.data.report.id },
      user: "me",
    });
    expect(warned.status).toBe(200);
    expect(warned.data.report.status).toBe("resolved");
    expect(getStore().notifications.some((n) => n.userId === "kai" && n.text.includes("warned"))).toBe(true);

    // timeout on a second report
    const rep2 = await call(reportsPOST as unknown as Handler, "/api/reports", {
      body: { targetType: "member", targetId: "kai", guildId: "g-nexus", reason: "other" },
      user: "juno",
    });
    const timed = await call(reportPATCH as unknown as Handler, `/api/reports/${rep2.data.report.id}`, {
      method: "PATCH",
      body: { action: "timeout", minutes: 5 },
      params: { id: rep2.data.report.id },
      user: "me",
    });
    expect(timed.status).toBe(200);
    expect(timed.data.report.resolution).toBe("timeout 5m");
    expect(getStore().timeouts.some((t) => t.memberId === "kai")).toBe(true);
    // changing a closed report fails
    const again = await call(reportPATCH as unknown as Handler, `/api/reports/${rep2.data.report.id}`, {
      method: "PATCH",
      body: { action: "dismiss" },
      params: { id: rep2.data.report.id },
      user: "me",
    });
    expect(again.status).toBe(400);

    // kick and ban on fresh members
    const rep3 = await call(reportsPOST as unknown as Handler, "/api/reports", {
      body: { targetType: "member", targetId: "theo", guildId: "g-nexus", reason: "harassment" },
      user: "juno",
    });
    const kicked = await call(reportPATCH as unknown as Handler, `/api/reports/${rep3.data.report.id}`, {
      method: "PATCH",
      body: { action: "kick" },
      params: { id: rep3.data.report.id },
      user: "me",
    });
    expect(kicked.status).toBe(200);
    expect(kicked.data.report.resolution).toBe("kick");

    const rep4 = await call(reportsPOST as unknown as Handler, "/api/reports", {
      body: { targetType: "member", targetId: "ravi", guildId: "g-nexus", reason: "spam" },
      user: "juno",
    });
    const banned = await call(reportPATCH as unknown as Handler, `/api/reports/${rep4.data.report.id}`, {
      method: "PATCH",
      body: { action: "ban" },
      params: { id: rep4.data.report.id },
      user: "me",
    });
    expect(banned.status).toBe(200);
    expect(getStore().bans.some((b) => b.memberId === "ravi")).toBe(true);

    const rep5 = await call(reportsPOST as unknown as Handler, "/api/reports", {
      body: { targetType: "member", targetId: "mira", guildId: "g-nexus", reason: "other" },
      user: "juno",
    });
    const dismissed = await call(reportPATCH as unknown as Handler, `/api/reports/${rep5.data.report.id}`, {
      method: "PATCH",
      body: { action: "dismiss" },
      params: { id: rep5.data.report.id },
      user: "me",
    });
    expect(dismissed.status).toBe(200);
    expect(dismissed.data.report.status).toBe("dismissed");

    const audits = getStore().auditLog.filter((a) => a.guildId === "g-nexus").map((a) => a.action);
    expect(audits).toEqual(expect.arrayContaining(["REPORT_CREATE", "REPORT_WARN", "REPORT_DISMISS"]));
    expect(audits.some((a) => a.includes("KICK"))).toBe(true);
    expect(audits.some((a) => a.includes("BAN"))).toBe(true);
    // cannot report yourself
    const self = await call(reportsPOST as unknown as Handler, "/api/reports", {
      body: { targetType: "member", targetId: "juno", guildId: "g-nexus" },
      user: "juno",
    });
    expect(self.status).toBe(400);
  });

  it("blocks a new member until they accept the screening rules", async () => {
    const off = await call(screeningPUT as unknown as Handler, "/api/guilds/g-nexus/screening", {
      method: "PUT",
      body: { enabled: true, rules: ["Be kind", "No spam"] },
      params: { id: "g-nexus" },
      user: "juno",
    });
    expect(off.status).toBe(403);

    const on = await call(screeningPUT as unknown as Handler, "/api/guilds/g-nexus/screening", {
      method: "PUT",
      body: { enabled: true, rules: ["Be kind", "No spam"] },
      params: { id: "g-nexus" },
      user: "me",
    });
    expect(on.status).toBe(200);
    expect(on.data.screening.enabled).toBe(true);

    // add a new member to the server after screening is on
    const s = getStore();
    s.members.push({ id: "newbie", name: "Newbie", color: "#ffffff", online: true, presence: "online", createdAt: new Date().toISOString() });
    const role = s.roles.find((r) => r.guildId === "g-nexus" && r.id === "g-nexus") ?? s.roles.find((r) => r.guildId === "g-nexus")!;
    role.memberIds.push("newbie");

    const blocked = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "general", text: "hello" },
      user: "newbie",
    });
    expect(blocked.status).toBe(403);
    expect(blocked.data.error).toMatch(/rules/i);

    const bootBefore = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "newbie" });
    expect(bootBefore.data.screening["g-nexus"].accepted).toBe(false);

    const accepted = await call(screeningPOST as unknown as Handler, "/api/guilds/g-nexus/screening", { method: "POST", params: { id: "g-nexus" }, body: {}, user: "newbie" });
    expect(accepted.status).toBe(200);
    const ok = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "general", text: "hello" },
      user: "newbie",
    });
    expect(ok.status).toBe(201);
    // existing member kai was grandfathered in
    const kai = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "general", text: "still allowed" },
      user: "kai",
    });
    expect(kai.status).toBe(201);
  });

  it("lets bots attach buttons and selects and answers interactions with update, modal and reply", async () => {
    const nonBot = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "general", text: "nope", components: [{ type: "button", custom_id: "x", label: "X" }] },
      user: "kai",
    });
    expect(nonBot.status).toBe(403);

    const sent = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: {
        channelId: "general",
        text: "Pick one",
        components: [
          { type: "button", custom_id: "ping", label: "Ping", style: "primary" },
          { type: "select", custom_id: "pick", placeholder: "Choose", options: [{ label: "Red", value: "red" }, { label: "Blue", value: "blue" }] },
        ],
      },
      token: BOT,
    });
    expect(sent.status).toBe(201);
    expect(sent.data.message.components).toHaveLength(2);
    const msgId = sent.data.message.id as string;

    // user clicks the button; aria receives the interaction over the gateway
    const seen: Array<{ type: string; data: any }> = [];
    const off1 = subscribe("aria", (ev) => seen.push({ type: ev.type, data: ev.data }));
    const click = await call(interactionsPOST as unknown as Handler, "/api/interactions", {
      body: { messageId: msgId, customId: "ping" },
      user: "juno",
    });
    expect(click.status).toBe(201);
    expect(seen.some((e) => e.type === "interaction.create" && e.data.custom_id === "ping" && e.data.user_id === "juno")).toBe(true);
    const intId = click.data.interaction.id as string;

    // non-bot cannot answer the interaction
    const noAuth = await call(callbackPOST as unknown as Handler, `/api/interactions/${intId}/callback`, {
      body: { type: "update", text: "hacked" },
      params: { id: intId },
      user: "juno",
    });
    expect(noAuth.status).toBe(401);

    // bot updates its own message (new text and new parts)
    const upd = await call(callbackPOST as unknown as Handler, `/api/interactions/${intId}/callback`, {
      body: { type: "update", text: "Ping received", components: [{ type: "button", custom_id: "done", label: "Done", style: "success" }, { type: "select", custom_id: "pick", placeholder: "Choose", options: [{ label: "Red", value: "red" }, { label: "Blue", value: "blue" }] }] },
      params: { id: intId },
      token: BOT,
    });
    expect(upd.status).toBe(200);
    const after = getStore().messages.find((m) => m.id === msgId)!;
    expect(after.text).toBe("Ping received");
    expect(after.components?.[0]).toMatchObject({ custom_id: "done", label: "Done" });

    // select menu sends the chosen value
    const pick = await call(interactionsPOST as unknown as Handler, "/api/interactions", {
      body: { messageId: msgId, customId: "pick", values: { value: "blue" } },
      user: "juno",
    });
    expect(pick.status).toBe(201);
    expect(seen.some((e) => e.type === "interaction.create" && e.data.custom_id === "pick" && e.data.values.value === "blue")).toBe(true);
    const pickId = pick.data.interaction.id as string;
    const reply = await call(callbackPOST as unknown as Handler, `/api/interactions/${pickId}/callback`, {
      body: { type: "reply", text: "You picked blue" },
      params: { id: pickId },
      token: BOT,
    });
    expect(reply.status).toBe(200);
    expect(getStore().messages.some((m) => m.channelId === "general" && m.authorId === "aria" && m.text === "You picked blue")).toBe(true);
    // unknown component is rejected
    const bad = await call(interactionsPOST as unknown as Handler, "/api/interactions", {
      body: { messageId: msgId, customId: "gone" },
      user: "juno",
    });
    expect(bad.status).toBe(404);

    // bot answers with a modal; the user who clicked gets it, then submits it
    const click2 = await call(interactionsPOST as unknown as Handler, "/api/interactions", {
      body: { messageId: msgId, customId: "done" },
      user: "juno",
    });
    const int2 = click2.data.interaction.id as string;
    const got: Array<{ type: string; data: any }> = [];
    const off2 = subscribe("juno", (ev) => got.push({ type: ev.type, data: ev.data }));
    const modalRes = await call(callbackPOST as unknown as Handler, `/api/interactions/${int2}/callback`, {
      body: {
        type: "modal",
        title: "Tell us more",
        custom_id: "feedback",
        inputs: [{ custom_id: "answer", label: "Answer", required: true }],
      },
      params: { id: int2 },
      token: BOT,
    });
    expect(modalRes.status).toBe(200);
    expect(modalRes.data.modal.title).toBe("Tell us more");
    const pushed = got.find((e) => e.type === "interaction.response");
    expect(pushed?.data.modal.custom_id).toBe("feedback");
    expect(pushed?.data.messageId).toBe(msgId);

    const submit = await call(interactionsPOST as unknown as Handler, "/api/interactions", {
      body: { type: "modal_submit", messageId: msgId, customId: "feedback", values: { answer: "great" } },
      user: "juno",
    });
    expect(submit.status).toBe(201);
    expect(submit.data.interaction.type).toBe("modal_submit");
    expect(seen.some((e) => e.type === "interaction.create" && e.data.type === "modal_submit" && e.data.values.answer === "great")).toBe(true);
    off1();
    off2();
  });

  it("hides blocked users' messages and DMs, and unblock restores them", async () => {
    const before = await call(messagesGET as unknown as Handler, "/api/messages?channelId=general", { method: "GET", user: "juno" });
    expect(before.data.messages.some((m: { id: string }) => m.id === "m1")).toBe(true);

    const block = await call(blocksPOST as unknown as Handler, "/api/blocks", { body: { memberId: "kai" }, user: "juno" });
    expect(block.status).toBe(200);
    expect(block.data.blocked).toContain("kai");

    const hidden = await call(messagesGET as unknown as Handler, "/api/messages?channelId=general", { method: "GET", user: "juno" });
    expect(hidden.data.messages.some((m: { authorId: string }) => m.authorId === "kai")).toBe(false);

    const dm = await call(dmPOST as unknown as Handler, "/api/dm", { body: { memberId: "kai" }, user: "juno" });
    expect(dm.status).toBe(403);

    const list = await call(blocksGET as unknown as Handler, "/api/blocks", { method: "GET", user: "juno" });
    expect(list.data.blocked).toContain("kai");

    const un = await call(blocksDELETE as unknown as Handler, "/api/blocks?memberId=kai", { method: "DELETE", user: "juno" });
    expect(un.status).toBe(200);
    const back = await call(messagesGET as unknown as Handler, "/api/messages?channelId=general", { method: "GET", user: "juno" });
    expect(back.data.messages.some((m: { id: string }) => m.id === "m1")).toBe(true);
    const dmOk = await call(dmPOST as unknown as Handler, "/api/dm", { body: { memberId: "kai" }, user: "juno" });
    expect(dmOk.status).toBe(200);
  });

  it("closes a DM until a new message reopens it", async () => {
    const dm = await call(dmPOST as unknown as Handler, "/api/dm", { body: { memberId: "theo" }, user: "juno" });
    expect(dm.status).toBe(200);
    const dmId = dm.data.channel.id as string;
    const open = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(open.data.channelPermissions[dmId]).toBeTruthy();
    const closed = await call(dmClosePOST as unknown as Handler, "/api/dm/close", { body: { channelId: dmId }, user: "juno" });
    expect(closed.status).toBe(200);
    const after = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(after.data.channelPermissions[dmId]).toEqual([]);
    // kai writes a new DM message: the DM reopens for juno
    const reopened = await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: dmId, text: "hi again" }, user: "theo" });
    expect(reopened.status).toBe(201);
    const back = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(back.data.channelPermissions[dmId]).toBeTruthy();
    // not your DM
    const other = await call(dmClosePOST as unknown as Handler, "/api/dm/close", { body: { channelId: dmId }, user: "mira" });
    expect(other.status).toBe(403);
  });

  it("forwards a message with its origin and attachments", async () => {
    const fwd = await call(forwardPOST as unknown as Handler, "/api/messages/m1/forward", {
      body: { channelId: "dev-log" },
      params: { id: "m1" },
      user: "juno",
    });
    expect(fwd.status).toBe(201);
    expect(fwd.data.message.forwardedFrom.channelName).toBe("general");
    expect(fwd.data.message.forwardedFrom.authorName).toBe("Kai");
    expect(fwd.data.message.text).toContain("Morning everyone");
    const target = await call(messagesGET as unknown as Handler, "/api/messages?channelId=dev-log", { method: "GET", user: "juno" });
    expect(target.data.messages.some((m: { forwardedFrom?: { channelId: string } }) => m.forwardedFrom?.channelId === "general")).toBe(true);
    // secret channel cannot be forwarded into by a non-member
    const denied = await call(forwardPOST as unknown as Handler, "/api/messages/m1/forward", {
      body: { channelId: "mod-chat" },
      params: { id: "m1" },
      user: "juno",
    });
    expect(denied.status).toBe(403);
  });

  it("archives a thread, blocks new posts, and unarchives it", async () => {
    const noPerm = await call(archivePOST as unknown as Handler, "/api/threads/thread-theme/archive", {
      body: { archived: true },
      params: { id: "thread-theme" },
      user: "juno",
    });
    expect(noPerm.status).toBe(403);

    const archived = await call(archivePOST as unknown as Handler, "/api/threads/thread-theme/archive", {
      body: { archived: true },
      params: { id: "thread-theme" },
      user: "me",
    });
    expect(archived.status).toBe(200);
    expect(archived.data.thread.archived).toBe(true);
    const blocked = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "thread-theme", text: "late reply" },
      user: "juno",
    });
    expect(blocked.status).toBe(403);
    expect(blocked.data.error).toMatch(/archived/i);

    const back = await call(archivePOST as unknown as Handler, "/api/threads/thread-theme/archive", {
      body: { archived: false },
      params: { id: "thread-theme" },
      user: "me",
    });
    expect(back.status).toBe(200);
    const ok = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "thread-theme", text: "open again" },
      user: "juno",
    });
    expect(ok.status).toBe(201);
    // not a thread
    const notThread = await call(archivePOST as unknown as Handler, "/api/threads/general/archive", { body: { archived: true }, params: { id: "general" }, user: "me" });
    expect(notThread.status).toBe(400);
  });

  it("applies per-channel notification overrides: none hides unread and mentions stop unread", async () => {
    // clear the seeded unread messages first
    await call(readPOST as unknown as Handler, "/api/channels/general/read", { params: { id: "general" }, body: {}, user: "juno" });
    const set = await call(overridePUT as unknown as Handler, "/api/channels/general/override", {
      method: "PUT",
      body: { mode: "none" },
      params: { id: "general" },
      user: "juno",
    });
    expect(set.status).toBe(200);
    const post = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "general", text: "hey <@juno> look" },
      user: "kai",
    });
    expect(post.status).toBe(201);
    const muted = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(muted.data.unreadByChannel.general ?? 0).toBe(0);
    expect(muted.data.mentionsByChannel.general ?? 0).toBe(0);
    // no notification was created for the muted channel
    const notifications = getStore().notifications.filter((n) => n.userId === "juno" && n.channelId === "general");
    expect(notifications).toHaveLength(0);

    await call(overridePUT as unknown as Handler, "/api/channels/general/override", {
      method: "PUT",
      body: { mode: "mentions" },
      params: { id: "general" },
      user: "juno",
    });
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "plain message" }, user: "kai" });
    const mentionOnly = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(mentionOnly.data.unreadByChannel.general).toBe(1);
    expect(mentionOnly.data.mentionsByChannel.general).toBe(1);

    // back to all: plain messages count again
    await call(overridePUT as unknown as Handler, "/api/channels/general/override", {
      method: "PUT",
      body: { mode: "all" },
      params: { id: "general" },
      user: "juno",
    });
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "another plain message" }, user: "kai" });
    const all = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET", user: "juno" });
    expect(all.data.unreadByChannel.general).toBe(3);
    expect(all.data.mentionsByChannel.general).toBe(1);

    const bad = await call(overridePUT as unknown as Handler, "/api/channels/general/override", {
      method: "PUT",
      body: { mode: "loud" },
      params: { id: "general" },
      user: "juno",
    });
    expect(bad.status).toBe(400);
    // private channel cannot be set by a non-member
    const secret = await call(overridePUT as unknown as Handler, "/api/channels/mod-chat/override", {
      method: "PUT",
      body: { mode: "none" },
      params: { id: "mod-chat" },
      user: "juno",
    });
    expect(secret.status).toBe(403);
  });

  it("sends and validates sticker messages", async () => {
    const s = getStore();
    const sticker = s.stickers[0];
    expect(sticker).toBeTruthy();
    const guildId = sticker.guildId;
    const ch = s.channels.find((c) => c.guildId === guildId && c.type === "text")!;
    const sent = await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: ch.id, text: "", stickerId: sticker.id }, user: "me" });
    expect(sent.status).toBe(201);
    expect(sent.data.message.stickerId).toBe(sticker.id);
    const bad = await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: ch.id, text: "", stickerId: "nope" }, user: "me" });
    expect(bad.status).toBe(400);
  });
});

// keep unused import warning away: guild creation helper is exercised in other suites
void guildPOST;
