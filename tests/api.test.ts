import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { GET as bootstrapGET } from "@/app/api/bootstrap/route";
import { GET as messagesGET, POST as messagesPOST } from "@/app/api/messages/route";
import { PATCH as messagePATCH, DELETE as messageDELETE } from "@/app/api/messages/[id]/route";
import { POST as reactPOST } from "@/app/api/messages/react/route";
import { POST as pinPOST, DELETE as pinDELETE } from "@/app/api/messages/[id]/pin/route";
import { GET as permsGET, PUT as permsPUT } from "@/app/api/channels/[id]/permissions/route";
import { POST as readPOST } from "@/app/api/channels/[id]/read/route";
import { POST as typingPOST } from "@/app/api/channels/[id]/typing/route";
import { POST as dmPOST } from "@/app/api/dm/route";
import { POST as groupDmPOST } from "@/app/api/dm/group/route";
import { GET as searchGET } from "@/app/api/search/route";
import { GET as friendsGET, POST as friendsPOST } from "@/app/api/friends/route";
import { PATCH as friendPATCH } from "@/app/api/friends/[id]/route";
import { GET as invitesGET, POST as invitesPOST } from "@/app/api/guilds/[id]/invites/route";
import { GET as inviteGET, POST as invitePOST } from "@/app/api/invites/[code]/route";
import { DELETE as kickDELETE } from "@/app/api/guilds/[id]/members/[memberId]/route";
import { GET as bansGET, POST as bansPOST, DELETE as bansDELETE } from "@/app/api/guilds/[id]/bans/route";
import { GET as auditGET } from "@/app/api/guilds/[id]/audit-log/route";
import { POST as rolesPOST } from "@/app/api/guilds/[id]/roles/route";
import { PATCH as rolePATCH, DELETE as roleDELETE } from "@/app/api/guilds/[id]/roles/[roleId]/route";
import { PUT as roleMemberPUT } from "@/app/api/guilds/[id]/roles/[roleId]/members/route";
import { GET as webhooksGET, POST as webhooksPOST } from "@/app/api/guilds/[id]/webhooks/route";
import { DELETE as webhookDELETE } from "@/app/api/webhooks/[id]/route";
import { POST as webhookExec } from "@/app/api/webhooks/[id]/[token]/route";
import { GET as botsGET, POST as botsPOST, PATCH as botsPATCH, DELETE as botsDELETE } from "@/app/api/bots/route";
import { GET as botMeGET } from "@/app/api/bot/me/route";
import { GET as settingsGET, PATCH as settingsPATCH } from "@/app/api/settings/route";
import { POST as presencePOST } from "@/app/api/presence/route";
import { GET as notifGET, POST as notifPOST } from "@/app/api/notifications/route";
import { GET as commandsGET, POST as commandsPOST, DELETE as commandsDELETE } from "@/app/api/commands/route";
import { POST as commandRunPOST } from "@/app/api/commands/run/route";
import { POST as guildCreate } from "@/app/api/guilds/route";
import { PATCH as channelPATCH, DELETE as channelDELETE } from "@/app/api/channels/[id]/route";
import { POST as channelPOST } from "@/app/api/channels/route";
import { POST as categoryPOST } from "@/app/api/categories/route";
import { PATCH as categoryPATCH, DELETE as categoryDELETE } from "@/app/api/categories/[id]/route";
import { POST as emojiPOST, DELETE as emojiDELETE } from "@/app/api/guilds/[id]/emojis/route";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(
  handler: Handler,
  path: string,
  options: { method?: string; body?: unknown; user?: string; token?: string; params?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) });
  const data = await res.json();
  return { status: res.status, data };
}

describe("API routes", () => {
  beforeEach(() => {
    resetStore();
  });

  it("serves bootstrap with guilds, roles, settings and unread counts", async () => {
    const { status, data } = await call(bootstrapGET as unknown as Handler, "/api/bootstrap", { method: "GET" });
    expect(status).toBe(200);
    expect(data.guilds.length).toBeGreaterThan(1);
    expect(data.settings.theme).toBe("midnight");
    expect(data.unreadByChannel.general).toBeGreaterThan(0);
    expect(data.me).toBe("me");
  });

  it("sends, edits, reacts, pins and deletes a message", async () => {
    const sent = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "general", text: "hello from the API" },
    });
    expect(sent.status).toBe(201);
    const id = sent.data.message.id;
    const edited = await call(messagePATCH as unknown as Handler, `/api/messages/${id}`, {
      method: "PATCH",
      params: { id },
      body: { text: "edited text" },
    });
    expect(edited.data.message.text).toBe("edited text");
    expect(edited.data.message.editedAt).toBeTruthy();
    const reacted = await call(reactPOST as unknown as Handler, "/api/messages/react", {
      body: { id, emoji: "🎉" },
    });
    expect(reacted.data.message.reactions.find((r: { emoji: string }) => r.emoji === "🎉").count).toBe(1);
    const pinned = await call(pinPOST as unknown as Handler, `/api/messages/${id}/pin`, { params: { id }, body: {} });
    expect(pinned.data.message.pinned).toBe(true);
    const unpinned = await call(pinDELETE as unknown as Handler, `/api/messages/${id}/pin`, { method: "DELETE", params: { id } });
    expect(unpinned.data.message.pinned).toBe(false);
    const del = await call(messageDELETE as unknown as Handler, `/api/messages/${id}`, { method: "DELETE", params: { id } });
    expect(del.data.ok).toBe(true);
  });

  it("enforces permissions on the API (403 for denied members)", async () => {
    const denied = await call(messagesPOST as unknown as Handler, "/api/messages", {
      user: "theo",
      body: { channelId: "dev-log", text: "nope" },
    });
    expect(denied.status).toBe(403);
    const hidden = await call(messagesGET as unknown as Handler, "/api/messages?channelId=mod-chat", { method: "GET", user: "juno" });
    expect(hidden.status).toBe(403);
    const allowed = await call(messagesGET as unknown as Handler, "/api/messages?channelId=mod-chat", { method: "GET", user: "mira" });
    expect(allowed.status).toBe(200);
    expect(allowed.data.messages.length).toBeGreaterThan(0);
  });

  it("returns permission trace and edits overwrites with allow/deny/inherit", async () => {
    const trace = await call(permsGET as unknown as Handler, "/api/channels/mod-chat/permissions?memberId=mira", {
      method: "GET",
      params: { id: "mod-chat" },
    });
    expect(trace.status).toBe(200);
    const view = trace.data.trace.find((t: { perm: string }) => t.perm === "VIEW_CHANNEL");
    expect(view).toMatchObject({ category: "deny", channel: "allow", effective: true });

    const put = await call(permsPUT as unknown as Handler, "/api/channels/dev-log/permissions", {
      method: "PUT",
      params: { id: "dev-log" },
      body: { targetType: "member", targetId: "juno", perm: "SEND_MESSAGES", state: "deny" },
    });
    expect(put.status).toBe(200);
    expect(put.data.state).toBe("deny");
    const blocked = await call(messagesPOST as unknown as Handler, "/api/messages", {
      user: "juno",
      body: { channelId: "dev-log", text: "blocked" },
    });
    expect(blocked.status).toBe(403);
    const reset = await call(permsPUT as unknown as Handler, "/api/channels/dev-log/permissions", {
      method: "PUT",
      params: { id: "dev-log" },
      body: { targetType: "member", targetId: "juno", perm: "SEND_MESSAGES", state: "inherit" },
    });
    expect(reset.data.state).toBe("inherit");
    const unblocked = await call(messagesPOST as unknown as Handler, "/api/messages", {
      user: "juno",
      body: { channelId: "dev-log", text: "allowed again" },
    });
    expect(unblocked.status).toBe(201);
  });

  it("marks read, sets typing, search filters and notifications", async () => {
    const read = await call(readPOST as unknown as Handler, "/api/channels/general/read", { params: { id: "general" } });
    expect(read.data.unreadByChannel.general).toBe(0);
    const typing = await call(typingPOST as unknown as Handler, "/api/channels/general/typing", { params: { id: "general" }, body: {} });
    expect(typing.status).toBe(200);
    const search = await call(searchGET as unknown as Handler, "/api/search?q=nebula&from=mira", { method: "GET" });
    expect(search.data.results.some((m: { id: string }) => m.id === "m2")).toBe(true);
    expect(search.data.results.every((m: { authorId: string }) => m.authorId === "mira")).toBe(true);
    const notifs = await call(notifGET as unknown as Handler, "/api/notifications", { method: "GET" });
    expect(notifs.data.notifications.length).toBeGreaterThan(0);
    const markAll = await call(notifPOST as unknown as Handler, "/api/notifications", { body: {} });
    expect(markAll.data.ok).toBe(true);
    const after = await call(notifGET as unknown as Handler, "/api/notifications", { method: "GET" });
    expect(after.data.notifications.every((n: { read: boolean }) => n.read)).toBe(true);
  });

  it("handles friend requests and DMs", async () => {
    const sent = await call(friendsPOST as unknown as Handler, "/api/friends", { body: { name: "Nova" } });
    expect(sent.status).toBe(201);
    // Juno accepts their pending request to me... instead: act as Nova? Nova has no user header? Use juno's inbound request
    const list = await call(friendsGET as unknown as Handler, "/api/friends", { method: "GET" });
    const incoming = list.data.friends.find((f: { toId: string; status: string }) => f.toId === "me" && f.status === "pending");
    expect(incoming).toBeTruthy();
    const accepted = await call(friendPATCH as unknown as Handler, `/api/friends/${incoming.id}`, {
      method: "PATCH",
      params: { id: incoming.id },
      body: { action: "accept" },
    });
    expect(accepted.data.request.status).toBe("accepted");
    const dm = await call(dmPOST as unknown as Handler, "/api/dm", { body: { memberId: "nova" } });
    expect(dm.status).toBe(200);
    const gdm = await call(groupDmPOST as unknown as Handler, "/api/dm/group", { body: { recipientIds: ["mira", "kai"] } });
    expect(gdm.status).toBe(201);
    expect(gdm.data.channel.type).toBe("group-dm");
  });

  it("manages invites and joins a guild with an invite", async () => {
    const created = await call(invitesPOST as unknown as Handler, "/api/guilds/g-nexus/invites", {
      params: { id: "g-nexus" },
      body: { channelId: "general", maxUses: 1 },
    });
    expect(created.status).toBe(201);
    const code = created.data.invite.code;
    const resolved = await call(inviteGET as unknown as Handler, `/api/invites/${code}`, { method: "GET", params: { code } });
    expect(resolved.data.guild.name).toBe("Nexus");
    // make a fresh member who is not in g-nexus
    getStore().members.push({ id: "guest", name: "Guest", color: "#999999", online: true });
    getStore().roles.find((r) => r.id === "g-drift")!.memberIds.push("guest");
    const joined = await call(invitePOST as unknown as Handler, `/api/invites/${code}`, { user: "guest", params: { code }, body: {} });
    expect(joined.status).toBe(200);
    expect(joined.data.guild.id).toBe("g-nexus");
    const second = await call(invitePOST as unknown as Handler, `/api/invites/${code}`, { user: "guest", params: { code }, body: {} });
    expect(second.status).toBe(200); // already a member: fine
    const list = await call(invitesGET as unknown as Handler, "/api/guilds/g-nexus/invites", { method: "GET", params: { id: "g-nexus" } });
    expect(list.data.invites.some((i: { code: string }) => i.code === code)).toBe(true);
  });

  it("kicks, bans, unbans and writes the audit log", async () => {
    const kicked = await call(kickDELETE as unknown as Handler, "/api/guilds/g-nexus/members/nova", {
      method: "DELETE",
      params: { id: "g-nexus", memberId: "nova" },
      body: { reason: "test kick" },
    });
    expect(kicked.status).toBe(200);
    const junoKick = await call(kickDELETE as unknown as Handler, "/api/guilds/g-nexus/members/nova", {
      method: "DELETE",
      user: "juno",
      params: { id: "g-nexus", memberId: "nova" },
      body: {},
    });
    expect(junoKick.status).toBe(403);
    const banned = await call(bansPOST as unknown as Handler, "/api/guilds/g-nexus/bans", {
      params: { id: "g-nexus" },
      body: { memberId: "theo", reason: "spam" },
    });
    expect(banned.status).toBe(201);
    const bans = await call(bansGET as unknown as Handler, "/api/guilds/g-nexus/bans", { method: "GET", params: { id: "g-nexus" } });
    expect(bans.data.bans.some((b: { memberId: string }) => b.memberId === "theo")).toBe(true);
    const unban = await call(bansDELETE as unknown as Handler, "/api/guilds/g-nexus/bans?memberId=theo", {
      method: "DELETE",
      params: { id: "g-nexus" },
    });
    expect(unban.status).toBe(200);
    const audit = await call(auditGET as unknown as Handler, "/api/guilds/g-nexus/audit-log", { method: "GET", params: { id: "g-nexus" } });
    expect(audit.data.entries.some((e: { action: string }) => e.action === "KICK_MEMBER")).toBe(true);
    expect(audit.data.entries.some((e: { action: string }) => e.action === "BAN_MEMBER")).toBe(true);
    const forbidden = await call(auditGET as unknown as Handler, "/api/guilds/g-nexus/audit-log", { method: "GET", user: "juno", params: { id: "g-nexus" } });
    expect(forbidden.status).toBe(403);
  });

  it("creates roles, edits permissions and role members", async () => {
    const created = await call(rolesPOST as unknown as Handler, "/api/guilds/g-nexus/roles", {
      params: { id: "g-nexus" },
      body: { name: "Event Host", color: "#22d3ee", permissions: ["SEND_MESSAGES"] },
    });
    expect(created.status).toBe(201);
    const roleId = created.data.role.id;
    const patched = await call(rolePATCH as unknown as Handler, `/api/guilds/g-nexus/roles/${roleId}`, {
      method: "PATCH",
      params: { id: "g-nexus", roleId },
      body: { permissions: ["SEND_MESSAGES", "MANAGE_MESSAGES"] },
    });
    expect(patched.data.role.permissions).toContain("MANAGE_MESSAGES");
    const assigned = await call(roleMemberPUT as unknown as Handler, `/api/guilds/g-nexus/roles/${roleId}/members`, {
      method: "PUT",
      params: { id: "g-nexus", roleId },
      body: { memberId: "juno", add: true },
    });
    expect(assigned.data.role.memberIds).toContain("juno");
    const denied = await call(rolesPOST as unknown as Handler, "/api/guilds/g-nexus/roles", {
      user: "juno",
      params: { id: "g-nexus" },
      body: { name: "Nope" },
    });
    expect(denied.status).toBe(403);
    const removed = await call(roleDELETE as unknown as Handler, `/api/guilds/g-nexus/roles/${roleId}`, {
      method: "DELETE",
      params: { id: "g-nexus", roleId },
    });
    expect(removed.status).toBe(200);
  });

  it("connects bots: token auth, handshake, posting and reacting", async () => {
    const me = await call(botMeGET as unknown as Handler, "/api/bot/me", { method: "GET", token: "nexus-bot-aria-token-1" });
    expect(me.status).toBe(200);
    expect(me.data.bot.name).toBe("Aria");
    expect(me.data.channels.some((c: { id: string }) => c.id === "general")).toBe(true);
    const unauthorized = await call(botMeGET as unknown as Handler, "/api/bot/me", { method: "GET", token: "wrong" });
    expect(unauthorized.status).toBe(401);
    const posted = await call(messagesPOST as unknown as Handler, "/api/messages", {
      token: "nexus-bot-aria-token-1",
      body: { channelId: "general", text: "Bot online." },
    });
    expect(posted.status).toBe(201);
    expect(posted.data.message.authorId).toBe("aria");
    const reacted = await call(reactPOST as unknown as Handler, "/api/messages/react", {
      token: "nexus-bot-aria-token-1",
      body: { id: posted.data.message.id, emoji: "✅" },
    });
    expect(reacted.status).toBe(200);
    const created = await call(botsPOST as unknown as Handler, "/api/bots", { body: { name: "Helper" } });
    expect(created.status).toBe(201);
    const rotated = await call(botsPATCH as unknown as Handler, "/api/bots", { method: "PATCH", body: { id: created.data.bot.id } });
    expect(rotated.data.bot.token).not.toBe(created.data.bot.token);
    const deleted = await call(botsDELETE as unknown as Handler, `/api/bots?id=${created.data.bot.id}`, { method: "DELETE" });
    expect(deleted.status).toBe(200);
    const list = await call(botsGET as unknown as Handler, "/api/bots", { method: "GET" });
    expect(list.data.bots.some((b: { name: string }) => b.name === "Helper")).toBe(false);
  });

  it("runs webhooks and rejects bad tokens", async () => {
    const created = await call(webhooksPOST as unknown as Handler, "/api/guilds/g-nexus/webhooks", {
      params: { id: "g-nexus" },
      body: { channelId: "dev-log", name: "CI" },
    });
    expect(created.status).toBe(201);
    const wh = created.data.webhook;
    const bad = await call(webhookExec as unknown as Handler, `/api/webhooks/${wh.id}/wrong`, {
      params: { id: wh.id, token: "wrong" },
      body: { content: "nope" },
    });
    expect(bad.status).toBe(401);
    const ok = await call(webhookExec as unknown as Handler, `/api/webhooks/${wh.id}/${wh.token}`, {
      params: { id: wh.id, token: wh.token },
      body: { content: "Build 143 is green", embeds: [{ title: "Build", url: "https://ci.example/143" }] },
    });
    expect(ok.status).toBe(201);
    expect(ok.data.message.webhookId).toBe(wh.id);
    expect(ok.data.message.embeds[0].title).toBe("Build");
    const list = await call(webhooksGET as unknown as Handler, "/api/guilds/g-nexus/webhooks", { method: "GET", params: { id: "g-nexus" } });
    expect(list.data.webhooks.some((w: { id: string }) => w.id === wh.id)).toBe(true);
    const del = await call(webhookDELETE as unknown as Handler, `/api/webhooks/${wh.id}`, { method: "DELETE", params: { id: wh.id } });
    expect(del.status).toBe(200);
  });

  it("handles slash commands (built-in + custom)", async () => {
    const list = await call(commandsGET as unknown as Handler, "/api/commands?guildId=g-nexus", { method: "GET" });
    expect(list.data.commands.some((c: { name: string }) => c.name === "rules")).toBe(true);
    const flip = await call(commandRunPOST as unknown as Handler, "/api/commands/run", {
      body: { name: "flip", args: "", channelId: "general" },
    });
    expect(["Heads", "Tails"]).toContain(flip.data.text);
    const rules = await call(commandRunPOST as unknown as Handler, "/api/commands/run", {
      body: { name: "rules", args: "", channelId: "general" },
    });
    expect(rules.data.text).toContain("Be cool");
    const created = await call(commandsPOST as unknown as Handler, "/api/commands", {
      body: { guildId: "g-nexus", name: "hello", description: "greet", response: "Hi {{name}}! {{args}}" },
    });
    expect(created.status).toBe(201);
    const run = await call(commandRunPOST as unknown as Handler, "/api/commands/run", {
      body: { name: "hello", args: "there", channelId: "general" },
    });
    expect(run.data.text).toBe("Hi You! there");
    const del = await call(commandsDELETE as unknown as Handler, `/api/commands?id=${created.data.command.id}`, { method: "DELETE" });
    expect(del.status).toBe(200);
    const denied = await call(commandsPOST as unknown as Handler, "/api/commands", {
      user: "juno",
      body: { guildId: "g-nexus", name: "bad", response: "x" },
    });
    expect(denied.status).toBe(403);
  });

  it("saves nested settings and presence", async () => {
    const patched = await call(settingsPATCH as unknown as Handler, "/api/settings", {
      method: "PATCH",
      body: { theme: "nebula", fontScale: 110, notifications: { mentionsOnly: true }, voice: { inputVolume: 55 }, privacy: { dmFromMembers: "friends" } },
    });
    expect(patched.data.settings.theme).toBe("nebula");
    expect(patched.data.settings.notifications.mentionsOnly).toBe(true);
    expect(patched.data.settings.voice.inputVolume).toBe(55);
    expect(patched.data.settings.privacy.dmFromMembers).toBe("friends");
    // other values survive a partial update
    expect(patched.data.settings.notifications.desktop).toBe(true);
    const got = await call(settingsGET as unknown as Handler, "/api/settings", { method: "GET" });
    expect(got.data.settings.theme).toBe("nebula");
    const presence = await call(presencePOST as unknown as Handler, "/api/presence", { body: { presence: "dnd", customStatus: "AFK" } });
    expect(presence.data.member.presence).toBe("dnd");
    const bad = await call(presencePOST as unknown as Handler, "/api/presence", { body: { presence: "nope" } });
    expect(bad.status).toBe(400);
  });

  it("creates and deletes guilds, channels, categories and emojis", async () => {
    const guild = await call(guildCreate as unknown as Handler, "/api/guilds", { body: { name: "Weekend Racing" } });
    expect(guild.status).toBe(201);
    const gid = guild.data.guild.id;
    const cat = await call(categoryPOST as unknown as Handler, "/api/categories", { body: { guildId: gid, name: "Race" } });
    expect(cat.status).toBe(201);
    const ch = await call(channelPOST as unknown as Handler, "/api/channels", {
      body: { guildId: gid, name: "race-control", categoryId: cat.data.category.id, topic: "Lights out" },
    });
    expect(ch.status).toBe(201);
    const patched = await call(channelPATCH as unknown as Handler, `/api/channels/${ch.data.channel.id}`, {
      method: "PATCH",
      params: { id: ch.data.channel.id },
      body: { name: "race-ops", slowmodeSec: 5 },
    });
    expect(patched.data.channel.name).toBe("race-ops");
    expect(patched.data.channel.slowmodeSec).toBe(5);
    const renamedCat = await call(categoryPATCH as unknown as Handler, `/api/categories/${cat.data.category.id}`, {
      method: "PATCH",
      params: { id: cat.data.category.id },
      body: { name: "Race Day" },
    });
    expect(renamedCat.data.category.name).toBe("Race Day");
    const emoji = await call(emojiPOST as unknown as Handler, `/api/guilds/${gid}/emojis`, {
      params: { id: gid },
      body: { name: "fast", emoji: "🏁" },
    });
    expect(emoji.status).toBe(201);
    const delEmoji = await call(emojiDELETE as unknown as Handler, `/api/guilds/${gid}/emojis`, {
      method: "DELETE",
      params: { id: gid },
      body: { id: emoji.data.emoji.id },
    });
    expect(delEmoji.status).toBe(200);
    const delCh = await call(channelDELETE as unknown as Handler, `/api/channels/${ch.data.channel.id}`, {
      method: "DELETE",
      params: { id: ch.data.channel.id },
    });
    expect(delCh.status).toBe(200);
    const delCat = await call(categoryDELETE as unknown as Handler, `/api/categories/${cat.data.category.id}`, {
      method: "DELETE",
      params: { id: cat.data.category.id },
    });
    expect(delCat.status).toBe(200);
  });
});
