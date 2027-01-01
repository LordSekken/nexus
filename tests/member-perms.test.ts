import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";
import { PERMISSION_KEYS, guildPermission, hasPermission } from "@/lib/permissions";

import { POST as guildPOST } from "@/app/api/guilds/route";
import { GET as permsGET, PUT as permsPUT } from "@/app/api/guilds/[id]/members/[memberId]/permissions/route";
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
  return { status: res.status, data };
}

type Row = { key: string; roleInherited: boolean; allow: boolean; deny: boolean; effective: boolean };

const getScreen = (guildId: string, memberId: string, user = "me") =>
  call(permsGET, `/api/guilds/${guildId}/members/${memberId}/permissions`, { method: "GET", params: { id: guildId, memberId }, user });
const putPerm = (guildId: string, memberId: string, body: unknown, user = "me") =>
  call(permsPUT, `/api/guilds/${guildId}/members/${memberId}/permissions`, { method: "PUT", params: { id: guildId, memberId }, body, user });

const row = (data: { permissions: Row[] }, key: string) => data.permissions.find((r) => r.key === key)!;

async function setup() {
  const g = await call(guildPOST, "/api/guilds", { body: { name: "Perm Test", template: "blank" }, user: "me" });
  const guildId = g.data.guild.id as string;
  getStore().roles.find((r) => r.id === guildId)!.memberIds.push("kai", "mira");
  const channel = getStore().channels.find((c) => c.guildId === guildId && c.type === "text")!;
  return { guildId, channelId: channel.id };
}

describe("Batch 15: member-level permission editing", () => {
  beforeEach(() => {
    resetStore();
  });

  it("lists every permission with role-inherited, allow, deny and effective states", async () => {
    const { guildId } = await setup();
    const res = await getScreen(guildId, "kai");
    expect(res.status).toBe(200);
    expect(res.data.memberName).toBe("Kai");
    expect(res.data.canEdit).toBe(true);
    expect((res.data.permissions as Row[]).map((r) => r.key)).toEqual(PERMISSION_KEYS);
    // default member role from the template: can send messages, cannot manage the server
    const send = row(res.data, "SEND_MESSAGES");
    expect(send.roleInherited).toBe(true);
    expect(send.allow).toBe(false);
    expect(send.deny).toBe(false);
    expect(send.effective).toBe(true);
    const manage = row(res.data, "MANAGE_GUILD");
    expect(manage.roleInherited).toBe(false);
    expect(manage.effective).toBe(false);
    // a member without Manage Roles can look, but cannot edit
    const asMira = await getScreen(guildId, "kai", "mira");
    expect(asMira.status).toBe(200);
    expect(asMira.data.canEdit).toBe(false);
    // an outsider cannot see it
    const outsider = await getScreen(guildId, "kai", "nova");
    expect([403, 404]).toContain(outsider.status);
  });

  it("allow gives a permission, deny takes one away, inherit returns to the role", async () => {
    const { guildId, channelId } = await setup();
    const s = getStore();
    expect(guildPermission(s, guildId, "kai", "MANAGE_GUILD")).toBe(false);

    // Allow: give Manage Server to kai only, no role
    const allowed = await putPerm(guildId, "kai", { perm: "MANAGE_GUILD", state: "allow" });
    expect(allowed.status).toBe(200);
    expect(row(allowed.data, "MANAGE_GUILD").allow).toBe(true);
    expect(row(allowed.data, "MANAGE_GUILD").effective).toBe(true);
    expect(guildPermission(getStore(), guildId, "kai", "MANAGE_GUILD")).toBe(true);
    // only for kai, not for mira
    expect(guildPermission(getStore(), guildId, "mira", "MANAGE_GUILD")).toBe(false);
    // audit entry written
    expect(getStore().auditLog.some((e) => e.guildId === guildId && e.action === "MEMBER_PERMISSION_ALLOW" && e.target.includes("Kai: MANAGE_GUILD"))).toBe(true);

    // Deny: take Send Messages from kai, even though the role has it
    const denied = await putPerm(guildId, "kai", { perm: "SEND_MESSAGES", state: "deny" });
    expect(denied.status).toBe(200);
    expect(row(denied.data, "SEND_MESSAGES").roleInherited).toBe(true);
    expect(row(denied.data, "SEND_MESSAGES").deny).toBe(true);
    expect(row(denied.data, "SEND_MESSAGES").effective).toBe(false);
    expect(hasPermission(getStore(), "kai", channelId, "SEND_MESSAGES")).toBe(false);
    // server refuses a message from kai now
    const blocked = await call(messagePOST, "/api/messages", { body: { channelId, text: "hello from kai" }, user: "kai" });
    expect(blocked.status).toBe(403);
    // audit entry
    expect(getStore().auditLog.some((e) => e.action === "MEMBER_PERMISSION_DENY" && e.target.includes("Kai: SEND_MESSAGES"))).toBe(true);

    // Inherit: back to the role
    const inherited = await putPerm(guildId, "kai", { perm: "SEND_MESSAGES", state: "inherit" });
    expect(inherited.status).toBe(200);
    expect(row(inherited.data, "SEND_MESSAGES").deny).toBe(false);
    expect(row(inherited.data, "SEND_MESSAGES").effective).toBe(true);
    expect(hasPermission(getStore(), "kai", channelId, "SEND_MESSAGES")).toBe(true);
    const sent = await call(messagePOST, "/api/messages", { body: { channelId, text: "hello from kai" }, user: "kai" });
    expect(sent.status).toBeLessThan(300);
    expect(getStore().auditLog.some((e) => e.action === "MEMBER_PERMISSION_INHERIT" && e.target.includes("Kai: SEND_MESSAGES"))).toBe(true);

    // allow and deny are exclusive: denying clears an earlier allow
    const flipped = await putPerm(guildId, "kai", { perm: "MANAGE_GUILD", state: "deny" });
    expect(row(flipped.data, "MANAGE_GUILD").allow).toBe(false);
    expect(row(flipped.data, "MANAGE_GUILD").deny).toBe(true);
    expect(guildPermission(getStore(), guildId, "kai", "MANAGE_GUILD")).toBe(false);
  });

  it("checks Manage Roles, ownership, unknown permissions and grants you do not hold", async () => {
    const { guildId } = await setup();
    // needs Manage Roles
    const noPerm = await putPerm(guildId, "kai", { perm: "SEND_MESSAGES", state: "deny" }, "mira");
    expect(noPerm.status).toBe(403);
    // the owner always has every permission
    const owner = await putPerm(guildId, "me", { perm: "SEND_MESSAGES", state: "deny" });
    expect(owner.status).toBe(400);
    // unknown key and bad state
    expect((await putPerm(guildId, "kai", { perm: "FLY", state: "allow" })).status).toBe(400);
    expect((await putPerm(guildId, "kai", { perm: "SEND_MESSAGES", state: "maybe" })).status).toBe(400);
    // not a member of this server
    expect((await putPerm(guildId, "nova", { perm: "SEND_MESSAGES", state: "deny" })).status).toBeGreaterThanOrEqual(400);
    // a member with Manage Roles cannot grant a permission they do not hold
    expect((await putPerm(guildId, "kai", { perm: "MANAGE_ROLES", state: "allow" })).status).toBe(200);
    const cantGrant = await putPerm(guildId, "mira", { perm: "BAN_MEMBERS", state: "allow" }, "kai");
    expect(cantGrant.status).toBe(403);
    // after kai gets Ban Members from the owner, kai can grant it to mira
    expect((await putPerm(guildId, "kai", { perm: "BAN_MEMBERS", state: "allow" })).status).toBe(200);
    const granted = await putPerm(guildId, "mira", { perm: "BAN_MEMBERS", state: "allow" }, "kai");
    expect(granted.status).toBe(200);
    expect(row(granted.data, "BAN_MEMBERS").allow).toBe(true);
  });
});
