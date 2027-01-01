import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";
import { ensureAuth, publicUser } from "@/lib/auth";
import { hashPassword, totpCode, verifyPassword, verifyTotp } from "@/lib/crypto";
import { POST as loginPOST } from "@/app/api/auth/login/route";
import { POST as logoutPOST } from "@/app/api/auth/logout/route";
import { POST as signupPOST } from "@/app/api/auth/signup/route";
import { GET as authMeGET } from "@/app/api/auth/me/route";
import { POST as passwordPOST } from "@/app/api/auth/password/route";
import { POST as twofaPOST } from "@/app/api/auth/2fa/route";
import { GET as bootstrapGET } from "@/app/api/bootstrap/route";

type Res = { status: number; data: Record<string, unknown>; cookie: string };

async function post(
  handler: (req: NextRequest) => Promise<Response>,
  path: string,
  body: unknown,
  cookie?: string,
): Promise<Res> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  const res = await handler(req);
  const setCookie = res.headers.get("set-cookie") ?? "";
  const match = /nexus_session=([^;]*)/.exec(setCookie);
  return { status: res.status, data: (await res.json()) as Record<string, unknown>, cookie: match ? `nexus_session=${match[1]}` : "" };
}

async function get(handler: (req: NextRequest) => Promise<Response>, path: string, cookie?: string): Promise<Res> {
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, { headers });
  const res = await handler(req);
  return { status: res.status, data: (await res.json()) as Record<string, unknown>, cookie: "" };
}

async function loginDemo(login = "zac@nexus.local", password = "nexus-demo"): Promise<string> {
  const res = await post(loginPOST, "/api/auth/login", { login, password });
  expect(res.status).toBe(200);
  expect(res.cookie).toMatch(/^nexus_session=[a-f0-9]{64}$/);
  return res.cookie;
}

describe("accounts, sessions, signup and 2FA", () => {
  beforeEach(() => {
    resetStore();
  });

  it("hashes passwords with scrypt and checks them safely", () => {
    const h1 = hashPassword("correct horse battery staple");
    const h2 = hashPassword("correct horse battery staple");
    expect(h1).not.toBe(h2); // salted
    expect(h1.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("correct horse battery staple", h1)).toBe(true);
    expect(verifyPassword("wrong password", h1)).toBe(false);
    expect(verifyPassword("anything", "not-a-hash")).toBe(false);
  });

  it("generates and verifies TOTP codes with a ±1 step window", () => {
    const secret = "JBSWY3DPEHPK3PXP";
    const now = Date.now();
    const code = totpCode(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotp(secret, code, now)).toBe(true);
    expect(verifyTotp(secret, totpCode(secret, now - 30_000), now)).toBe(true);
    expect(verifyTotp(secret, totpCode(secret, now - 90_000), now)).toBe(false);
    expect(verifyTotp(secret, "000000", now)).toBe(false);
    expect(verifyTotp(secret, "abcdef", now)).toBe(false);
  });

  it("seeds a demo account for every human member and logs in with a session cookie", async () => {
    const s = getStore();
    expect(s.accounts.map((a) => a.userId)).toEqual(expect.arrayContaining(["me", "kai", "mira", "juno"]));
    expect(s.accounts.some((a) => a.userId === "aria")).toBe(false); // bots have no password

    const cookie = await loginDemo();
    const me = await get(authMeGET, "/api/auth/me", cookie);
    expect(me.status).toBe(200);
    expect(me.data).toMatchObject({ actor: "me", session: true, demoMode: false });
    expect((me.data.user as { email: string }).email).toBe("zac@nexus.local");

    const boot = await get(bootstrapGET, "/api/bootstrap", cookie);
    expect(boot.data.me).toBe("me");

    // another seeded member logs in and is seen as themselves
    const kaiCookie = await loginDemo("kai@nexus.local");
    const kaiBoot = await get(bootstrapGET, "/api/bootstrap", kaiCookie);
    expect(kaiBoot.data.me).toBe("kai");
    expect(kaiBoot.data.myGuildIds).toContain("g-nexus");
    expect((kaiBoot.data.settings as { email: string }).email).toBe("kai@nexus.local");
  });

  it("rejects bad credentials and falls back to the demo user without a cookie", async () => {
    expect((await post(loginPOST, "/api/auth/login", { login: "zac@nexus.local", password: "nope" })).status).toBe(401);
    expect((await post(loginPOST, "/api/auth/login", { login: "nobody@nexus.local", password: "nexus-demo" })).status).toBe(401);
    expect((await post(loginPOST, "/api/auth/login", { login: "", password: "" })).status).toBe(400);
    const forged = await get(authMeGET, "/api/auth/me", "nexus_session=deadbeef");
    expect(forged.data).toMatchObject({ actor: "me", session: false, demoMode: true });
  });

  it("signs up a new member with an invite code and logs them in", async () => {
    const res = await post(signupPOST, "/api/auth/signup", {
      name: "Testy",
      email: "Testy@Example.com",
      password: "supersecret1",
      inviteCode: "nexus",
    });
    expect(res.status).toBe(201);
    expect(res.cookie).toMatch(/^nexus_session=/);
    const user = res.data.user as { id: string; name: string; email: string; signedIn: boolean };
    expect(user).toMatchObject({ name: "Testy", email: "testy@example.com", signedIn: true });
    expect(res.data.guildId).toBe("g-nexus");

    const s = getStore();
    expect(s.invites.find((i) => i.code === "nexus")!.uses).toBe(5);
    expect(s.roles.find((r) => r.id === "g-nexus")!.memberIds).toContain(user.id);

    const boot = await get(bootstrapGET, "/api/bootstrap", res.cookie);
    expect(boot.data.me).toBe(user.id);
    expect(boot.data.myGuildIds).toEqual(["g-nexus"]);
    expect((boot.data.channelPermissions as Record<string, string[]>).general).toContain("SEND_MESSAGES");

    // new account can log in again with its password
    const again = await post(loginPOST, "/api/auth/login", { login: "testy@example.com", password: "supersecret1" });
    expect(again.status).toBe(200);
    expect((again.data.user as { id: string }).id).toBe(user.id);
  });

  it("validates signup fields and invite limits", async () => {
    const base = { name: "Newbie", email: "newbie@example.com", password: "supersecret1", inviteCode: "nexus" };
    expect((await post(signupPOST, "/api/auth/signup", { ...base, name: "A" })).status).toBe(400);
    expect((await post(signupPOST, "/api/auth/signup", { ...base, email: "nope" })).status).toBe(400);
    expect((await post(signupPOST, "/api/auth/signup", { ...base, password: "short" })).status).toBe(400);
    expect((await post(signupPOST, "/api/auth/signup", { ...base, inviteCode: "" })).status).toBe(400);
    expect((await post(signupPOST, "/api/auth/signup", { ...base, inviteCode: "missing" })).status).toBe(404);
    expect((await post(signupPOST, "/api/auth/signup", { ...base, name: "Kai" })).status).toBe(409);
    expect((await post(signupPOST, "/api/auth/signup", { ...base, name: "kai" })).status).toBe(409);
    expect((await post(signupPOST, "/api/auth/signup", { ...base, email: "kai@nexus.local" })).status).toBe(409);

    // guest invite has maxUses 1
    const first = await post(signupPOST, "/api/auth/signup", { ...base, inviteCode: "guest" });
    expect(first.status).toBe(201);
    const second = await post(signupPOST, "/api/auth/signup", { ...base, name: "Second", email: "second@example.com", inviteCode: "guest" });
    expect(second.status).toBe(410);
    // the failed signup must not leave a member or account behind
    expect(getStore().members.some((m) => m.name === "Second")).toBe(false);
    expect(getStore().accounts.some((a) => a.email === "second@example.com")).toBe(false);
  });

  it("enforces TOTP two-factor login once enabled", async () => {
    const cookie = await loginDemo();
    // needs a session
    expect((await post(twofaPOST, "/api/auth/2fa", { action: "setup" })).status).toBe(401);

    const setup = await post(twofaPOST, "/api/auth/2fa", { action: "setup" }, cookie);
    expect(setup.status).toBe(200);
    const secret = String(setup.data.secret);
    expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
    const otpauth = String(setup.data.otpauthUrl);
    expect(otpauth.startsWith("otpauth://totp/")).toBe(true);
    expect(otpauth).toContain(`secret=${secret}`);
    expect(otpauth).toContain("issuer=Nexus");

    const wrong = await post(twofaPOST, "/api/auth/2fa", { action: "enable", code: "000000" }, cookie);
    expect(wrong.status).toBe(400);
    const enable = await post(twofaPOST, "/api/auth/2fa", { action: "enable", code: totpCode(secret) }, cookie);
    expect(enable.status).toBe(200);
    expect(getStore().settings.me.twoFactor).toEqual({ enabled: true, method: "totp" });

    const noCode = await post(loginPOST, "/api/auth/login", { login: "zac@nexus.local", password: "nexus-demo" });
    expect(noCode.status).toBe(401);
    expect(noCode.data.twoFactorRequired).toBe(true);

    const badCode = await post(loginPOST, "/api/auth/login", { login: "zac@nexus.local", password: "nexus-demo", totp: "123456" });
    expect(badCode.status).toBe(401);
    expect(badCode.data.twoFactorRequired).toBeUndefined();

    const ok = await post(loginPOST, "/api/auth/login", { login: "zac@nexus.local", password: "nexus-demo", totp: totpCode(secret) });
    expect(ok.status).toBe(200);
    expect(ok.cookie).toMatch(/^nexus_session=/);

    // other accounts are not affected
    const kai = await post(loginPOST, "/api/auth/login", { login: "kai@nexus.local", password: "nexus-demo" });
    expect(kai.status).toBe(200);

    // turning 2FA off needs a valid code too
    expect((await post(twofaPOST, "/api/auth/2fa", { action: "disable", code: "000000" }, cookie)).status).toBe(400);
    expect((await post(twofaPOST, "/api/auth/2fa", { action: "disable", code: totpCode(secret) }, cookie)).status).toBe(200);
    expect(getStore().settings.me.twoFactor.enabled).toBe(false);
    expect((await post(loginPOST, "/api/auth/login", { login: "zac@nexus.local", password: "nexus-demo" })).status).toBe(200);
  });

  it("changes the password only with the right current password and a session", async () => {
    const cookie = await loginDemo();
    const noSession = await post(passwordPOST, "/api/auth/password", { currentPassword: "nexus-demo", newPassword: "newpassword1" });
    expect(noSession.status).toBe(401);
    const wrong = await post(passwordPOST, "/api/auth/password", { currentPassword: "bad", newPassword: "newpassword1" }, cookie);
    expect(wrong.status).toBe(403);
    const short = await post(passwordPOST, "/api/auth/password", { currentPassword: "nexus-demo", newPassword: "short" }, cookie);
    expect(short.status).toBe(400);
    const ok = await post(passwordPOST, "/api/auth/password", { currentPassword: "nexus-demo", newPassword: "newpassword1" }, cookie);
    expect(ok.status).toBe(200);

    expect((await post(loginPOST, "/api/auth/login", { login: "zac@nexus.local", password: "nexus-demo" })).status).toBe(401);
    const login = await post(loginPOST, "/api/auth/login", { login: "zac@nexus.local", password: "newpassword1" });
    expect(login.status).toBe(200);
  });

  it("logs out by destroying the session", async () => {
    const cookie = await loginDemo();
    const out = await post(logoutPOST, "/api/auth/logout", {}, cookie);
    expect(out.status).toBe(200);
    expect(out.cookie).toBe("nexus_session=");
    const after = await get(authMeGET, "/api/auth/me", cookie);
    expect(after.data).toMatchObject({ actor: "me", session: false, demoMode: true });
    expect(getStore().sessions.some((s) => `nexus_session=${s.token}` === cookie)).toBe(false);
  });

  it("adds demo accounts to older store files that have none", () => {
    const s = getStore();
    // simulate an old store file
    delete (s as unknown as Record<string, unknown>).accounts;
    delete (s as unknown as Record<string, unknown>).sessions;
    ensureAuth(s);
    expect(s.accounts.length).toBe(s.members.filter((m) => !m.bot).length);
    expect(s.sessions).toEqual([]);
    expect(verifyPassword("nexus-demo", s.accounts.find((a) => a.userId === "me")!.passwordHash)).toBe(true);
    const view = publicUser(s, "me", false);
    expect(view).toMatchObject({ id: "me", signedIn: false, totpEnabled: false });
  });
});
