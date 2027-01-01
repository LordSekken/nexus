import type { Account, Member, Session, Store } from "./types";
import { ApiError, acceptInvite, getMember, getSettings, save } from "./store";
import {
  demoPasswordHash,
  generateTotpSecret,
  hashPassword,
  otpauthUrl,
  randomToken,
  verifyPassword,
  verifyTotp,
} from "./crypto";

const SESSION_DAYS = 30;
const AVATAR_COLORS = ["#6b8afd", "#ec4899", "#22d3ee", "#f97316", "#a78bfa", "#3ecf8e", "#f59e0b", "#f43f5e"];

export type PublicUser = {
  id: string;
  name: string;
  color: string;
  email: string;
  bot?: boolean;
  totpEnabled: boolean;
  signedIn: boolean;
};

/** Fill in auth data for stores created before accounts existed. */
export function ensureAuth(s: Store): void {
  if (!Array.isArray(s.accounts)) {
    s.accounts = [];
    for (const m of s.members) {
      if (m.bot) continue;
      s.accounts.push({
        userId: m.id,
        email: m.id === "me" ? (s.settings?.me?.email ?? "zac@nexus.local") : `${m.name.toLowerCase()}@nexus.local`,
        passwordHash: demoPasswordHash(),
        totpEnabled: false,
        createdAt: m.createdAt ?? new Date().toISOString(),
      });
    }
  }
  if (!Array.isArray(s.sessions)) s.sessions = [];
}

function accountOf(s: Store, userId: string): Account | undefined {
  return s.accounts.find((a) => a.userId === userId);
}

export function publicUser(s: Store, userId: string, signedIn: boolean): PublicUser | null {
  const m = getMember(s, userId);
  if (!m) return null;
  const acc = accountOf(s, userId);
  return {
    id: m.id,
    name: m.name,
    color: m.color,
    email: acc?.email ?? getSettings(s, userId).email,
    bot: m.bot,
    totpEnabled: !!acc?.totpEnabled,
    signedIn,
  };
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

export function createSession(s: Store, userId: string): Session {
  ensureAuth(s);
  const now = Date.now();
  // prune expired sessions and keep at most 20 per user
  s.sessions = s.sessions.filter((x) => x.expiresAt > new Date(now).toISOString());
  const mine = s.sessions.filter((x) => x.userId === userId);
  if (mine.length >= 20) {
    const oldest = mine.sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    s.sessions = s.sessions.filter((x) => x !== oldest);
  }
  const session: Session = {
    token: randomToken(32),
    userId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_DAYS * 86_400_000).toISOString(),
  };
  s.sessions.push(session);
  save(s);
  return session;
}

export function sessionUserId(s: Store, token: string | undefined | null): string | null {
  if (!token) return null;
  const list = s.sessions;
  if (!Array.isArray(list)) return null;
  const now = new Date().toISOString();
  const sess = list.find((x) => x.token === token && x.expiresAt > now);
  if (!sess) return null;
  if (!s.members.some((m) => m.id === sess.userId)) return null;
  return sess.userId;
}

export function destroySession(s: Store, token: string | undefined | null): void {
  if (!token || !Array.isArray(s.sessions)) return;
  const before = s.sessions.length;
  s.sessions = s.sessions.filter((x) => x.token !== token);
  if (s.sessions.length !== before) save(s);
}

/* ------------------------------------------------------------------ */
/* Login, sign-up, password                                            */
/* ------------------------------------------------------------------ */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function login(
  s: Store,
  input: { login: string; password: string; totp?: string },
): { userId: string; token: string; user: PublicUser } {
  ensureAuth(s);
  const raw = (input.login ?? "").trim();
  if (!raw || !input.password) throw new ApiError(400, "Enter your email (or name) and password");
  const q = raw.toLowerCase();
  const byEmail = s.accounts.find((a) => a.email.toLowerCase() === q);
  let account: Account | undefined = byEmail;
  if (!account) {
    const m = s.members.find((x) => !x.bot && (x.name.toLowerCase() === q || x.id.toLowerCase() === q));
    if (m) account = accountOf(s, m.id);
  }
  if (!account || !verifyPassword(input.password, account.passwordHash)) {
    throw new ApiError(401, "Wrong email or password");
  }
  const member = getMember(s, account.userId);
  if (!member) throw new ApiError(401, "This account has no member record");
  if (account.totpEnabled) {
    if (!input.totp) throw new ApiError(401, "TWO_FACTOR_REQUIRED");
    if (!account.totpSecret || !verifyTotp(account.totpSecret, input.totp)) {
      throw new ApiError(401, "Invalid two-factor code");
    }
  }
  account.lastLoginAt = new Date().toISOString();
  const settings = getSettings(s, account.userId);
  if (settings.email !== account.email) {
    settings.email = account.email;
    save(s);
  }
  const session = createSession(s, account.userId);
  return { userId: account.userId, token: session.token, user: publicUser(s, account.userId, true)! };
}

export function signup(
  s: Store,
  input: { name: string; email: string; password: string; inviteCode: string },
): { userId: string; token: string; user: PublicUser; guildId: string; channelId: string } {
  ensureAuth(s);
  const name = (input.name ?? "").trim();
  const email = (input.email ?? "").trim().toLowerCase();
  const inviteCode = (input.inviteCode ?? "").trim();
  if (name.length < 2 || name.length > 30) throw new ApiError(400, "Name must be 2 to 30 characters");
  if (!/^[a-zA-Z0-9 _.-]+$/.test(name)) throw new ApiError(400, "Name can use letters, numbers, spaces, _ . and -");
  if (!EMAIL_RE.test(email)) throw new ApiError(400, "Enter a valid email address");
  if ((input.password ?? "").length < 8) throw new ApiError(400, "Password must be at least 8 characters");
  if (!inviteCode) throw new ApiError(400, "An invite code is required to sign up");
  if (s.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) throw new ApiError(409, "That name is already taken");
  if (s.accounts.some((a) => a.email.toLowerCase() === email)) throw new ApiError(409, "That email already has an account");

  const id = `u-${randomToken(5)}`;
  const member: Member = {
    id,
    name,
    color: AVATAR_COLORS[s.members.length % AVATAR_COLORS.length],
    online: true,
    presence: "online",
    roleIds: [],
    createdAt: new Date().toISOString(),
  };
  s.members.push(member);
  s.accounts.push({
    userId: id,
    email,
    passwordHash: hashPassword(input.password),
    totpEnabled: false,
    createdAt: new Date().toISOString(),
  });
  let joined: { guildId: string; channelId: string };
  try {
    const res = acceptInvite(inviteCode, id);
    joined = { guildId: res.guild.id, channelId: res.channel.id };
  } catch (e) {
    // roll back the member and account when the invite is bad
    s.members = s.members.filter((m) => m.id !== id);
    s.accounts = s.accounts.filter((a) => a.userId !== id);
    throw e;
  }
  save(s);
  const session = createSession(s, id);
  return { userId: id, token: session.token, user: publicUser(s, id, true)!, ...joined };
}

export function changePassword(s: Store, userId: string, currentPassword: string, newPassword: string): void {
  ensureAuth(s);
  const account = accountOf(s, userId);
  if (!account) throw new ApiError(400, "No account for this user. Sign in or create an account first.");
  if (!verifyPassword(currentPassword ?? "", account.passwordHash)) throw new ApiError(403, "Current password is wrong");
  if ((newPassword ?? "").length < 8) throw new ApiError(400, "New password must be at least 8 characters");
  account.passwordHash = hashPassword(newPassword);
  save(s);
}

/* ------------------------------------------------------------------ */
/* Two-factor (TOTP)                                                   */
/* ------------------------------------------------------------------ */

export function setup2fa(s: Store, userId: string): { secret: string; otpauthUrl: string } {
  ensureAuth(s);
  const account = accountOf(s, userId);
  if (!account) throw new ApiError(400, "No account for this user. Sign in or create an account first.");
  if (account.totpEnabled) throw new ApiError(400, "Two-factor login is already on");
  const secret = generateTotpSecret();
  account.totpSecret = secret;
  save(s);
  return { secret, otpauthUrl: otpauthUrl(secret, account.email) };
}

export function enable2fa(s: Store, userId: string, code: string): void {
  ensureAuth(s);
  const account = accountOf(s, userId);
  if (!account) throw new ApiError(400, "No account for this user");
  if (account.totpEnabled) throw new ApiError(400, "Two-factor login is already on");
  if (!account.totpSecret) throw new ApiError(400, "Start 2FA setup first");
  if (!verifyTotp(account.totpSecret, code)) throw new ApiError(400, "That code is not valid. Check your authenticator app.");
  account.totpEnabled = true;
  const settings = getSettings(s, userId);
  settings.twoFactor = { enabled: true, method: "totp" };
  save(s);
}

export function disable2fa(s: Store, userId: string, code: string): void {
  ensureAuth(s);
  const account = accountOf(s, userId);
  if (!account) throw new ApiError(400, "No account for this user");
  if (!account.totpEnabled) throw new ApiError(400, "Two-factor login is already off");
  if (!account.totpSecret || !verifyTotp(account.totpSecret, code)) throw new ApiError(400, "That code is not valid");
  account.totpEnabled = false;
  account.totpSecret = undefined;
  const settings = getSettings(s, userId);
  settings.twoFactor = { enabled: false, method: "none" };
  save(s);
}

