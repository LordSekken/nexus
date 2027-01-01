import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore, createInvite } from "@/lib/store";

import { GET as raidGET, PUT as raidPUT } from "@/app/api/guilds/[id]/raid/route";
import { POST as invitePOST } from "@/app/api/invites/[code]/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { GET as auditGET } from "@/app/api/guilds/[id]/audit-log/route";
import { POST as guildPOST } from "@/app/api/guilds/route";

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

let G = "";

function driftChannel(): string {
  return getStore().channels.find((c) => c.guildId === G)!.id;
}

function newInvite(): string {
  return createInvite(G, driftChannel(), { actorId: "me" }).code;
}

async function makeGuild() {
  const g = await call(guildPOST as unknown as Handler, "/api/guilds", { body: { name: "Raid Test", template: "blank" }, user: "me" });
  expect(g.status).toBe(201);
  G = g.data.guild.id;
}

async function putRaid(body: Record<string, unknown>, user = "me") {
  return call(raidPUT as unknown as Handler, `/api/guilds/${G}/raid`, { method: "PUT", body, params: { id: G }, user });
}

async function join(code: string, user: string) {
  return call(invitePOST as unknown as Handler, `/api/invites/${code}`, { params: { code }, user });
}

function inDrift(id: string): boolean {
  return !!getStore().roles.find((r) => r.id === G)?.memberIds.includes(id);
}

describe("Batch 13: raid protection for joins", () => {
  beforeEach(async () => {
    resetStore();
    await makeGuild();
  });

  it("hold-joins pauses new joins and writes audit entries", async () => {
    const code = newInvite();
    const on = await putRaid({ holdJoins: true });
    expect(on.status).toBe(200);
    expect(on.data.raid.holdJoins).toBe(true);

    // ravi is not in g-drift
    const blocked = await join(code, "ravi");
    expect(blocked.status).toBe(423);
    expect(String(blocked.data.error)).toContain("raid protection");
    expect(inDrift("ravi")).toBe(false);
    const blockedAudit = getStore().auditLog.find((a) => a.guildId === G && a.action === "JOIN_BLOCKED");
    expect(blockedAudit).toBeTruthy();
    expect(blockedAudit!.detail).toContain("hold");
    expect(getStore().auditLog.some((a) => a.guildId === G && a.action === "RAID_UPDATE")).toBe(true);

    // turning hold off lets the same invite work
    const off = await putRaid({ holdJoins: false });
    expect(off.data.raid.holdJoins).toBe(false);
    const ok = await join(code, "ravi");
    expect(ok.status).toBe(200);
    expect(ok.data.guild.id).toBe(G);
    expect(inDrift("ravi")).toBe(true);
    expect(getStore().auditLog.some((a) => a.guildId === G && a.action === "MEMBER_JOIN" && a.actorId === "ravi")).toBe(true);
  });

  it("minimum account age blocks a brand new account, and the signup rolls back", async () => {
    const code = newInvite();
    await putRaid({ minAccountAgeDays: 7 });
    const res = await call(signupPOST as unknown as Handler, "/api/auth/signup", {
      body: { name: "Fresh Guy", email: "fresh@example.com", password: "longpassword1", inviteCode: code },
    });
    expect(res.status).toBe(403);
    expect(String(res.data.error)).toContain("at least 7 day(s) old");
    expect(getStore().members.some((m) => m.name === "Fresh Guy")).toBe(false);
    expect(getStore().accounts.some((a) => a.email === "fresh@example.com")).toBe(false);
    const blockedAudit = getStore().auditLog.find((a) => a.guildId === G && a.action === "JOIN_BLOCKED");
    expect(blockedAudit?.detail).toContain("account age");
    // invite was not used
    expect(getStore().invites.find((i) => i.code === code)!.uses).toBe(0);

    // with the check off, the same signup works
    await putRaid({ minAccountAgeDays: 0 });
    const ok = await call(signupPOST as unknown as Handler, "/api/auth/signup", {
      body: { name: "Fresh Guy", email: "fresh@example.com", password: "longpassword1", inviteCode: code },
    });
    expect(ok.status).toBe(201);
    expect(ok.data.guildId).toBe(G);
    // an old seed member (no createdAt = old) can still join with the age check on
    await putRaid({ minAccountAgeDays: 7 });
    const other = newInvite();
    const old = await join(other, "nova");
    expect(old.status).toBe(200);
  });

  it("rate limits joins per invite inside the window, and a fresh invite works", async () => {
    const code = newInvite();
    const saved = await putRaid({ inviteJoinLimit: 1, inviteJoinWindowMinutes: 10 });
    expect(saved.data.raid).toMatchObject({ inviteJoinLimit: 1, inviteJoinWindowMinutes: 10 });

    const first = await join(code, "ravi");
    expect(first.status).toBe(200);
    const blocked = await join(code, "nova");
    expect(blocked.status).toBe(429);
    expect(String(blocked.data.error)).toContain("invite rate limit");
    expect(inDrift("nova")).toBe(false);
    expect(getStore().auditLog.find((a) => a.guildId === G && a.action === "JOIN_BLOCKED")?.detail).toContain("invite rate limit");

    // a new invite for the same server still works
    const code2 = newInvite();
    const ok = await join(code2, "nova");
    expect(ok.status).toBe(200);

    // when the old join is outside the window, the first invite works again
    const inv = getStore().invites.find((i) => i.code === code)!;
    inv.joinTimes = [new Date(Date.now() - 11 * 60000).toISOString()];
    // juno is already in g-drift -> remove ravi so a real join happens
    const everyone = getStore().roles.find((r) => r.id === G)!;
    everyone.memberIds = everyone.memberIds.filter((id) => id !== "ravi");
    const again = await join(code, "ravi");
    expect(again.status).toBe(200);
  });

  it("validates permissions and numbers", async () => {
    const defaults = await call(raidGET as unknown as Handler, `/api/guilds/${G}/raid`, { method: "GET", params: { id: G }, user: "me" });
    expect(defaults.status).toBe(200);
    expect(defaults.data.raid).toEqual({ holdJoins: false, minAccountAgeDays: 0, inviteJoinLimit: 0, inviteJoinWindowMinutes: 10 });
    const denied = await putRaid({ holdJoins: true }, "juno");
    expect(denied.status).toBe(403);
    const bad = await putRaid({ minAccountAgeDays: "abc" });
    expect(bad.status).toBe(400);
    const clamped = await putRaid({ minAccountAgeDays: 9999, inviteJoinWindowMinutes: 0 });
    expect(clamped.status).toBe(200);
    expect(clamped.data.raid.minAccountAgeDays).toBe(365);
    expect(clamped.data.raid.inviteJoinWindowMinutes).toBe(1);
    const missing = await call(raidPUT as unknown as Handler, "/api/guilds/nope/raid", { method: "PUT", body: {}, params: { id: "nope" }, user: "me" });
    expect(missing.status).toBe(404);
  });

  it("raid actions and blocked joins show in the audit log API", async () => {
    const code = newInvite();
    await putRaid({ holdJoins: true, minAccountAgeDays: 3 });
    await join(code, "ravi");
    const log = await call(auditGET as unknown as Handler, `/api/guilds/${G}/audit-log`, { method: "GET", params: { id: G }, user: "me" });
    expect(log.status).toBe(200);
    const actions = (log.data.entries as Array<{ action: string; detail?: string }>).map((e) => e.action);
    expect(actions).toContain("RAID_UPDATE");
    expect(actions).toContain("JOIN_BLOCKED");
    expect(log.data.entries[0].action).toBe("JOIN_BLOCKED");
  });
});
