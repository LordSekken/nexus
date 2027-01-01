import { NextRequest, NextResponse } from "next/server";
import { ApiError, ME, getStore } from "./store";
import { SESSION_COOKIE } from "./crypto";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function errorResponse(e: unknown): NextResponse {
  if (e instanceof ApiError) return NextResponse.json({ error: e.message }, { status: e.status });
  const message = e instanceof Error ? e.message : "Server error";
  return NextResponse.json({ error: message }, { status: 500 });
}

export async function body(req: NextRequest): Promise<Record<string, unknown>> {
  const data = await req.json().catch(() => null);
  return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
}

/**
 * Who is calling? A bot token (Authorization: Bearer ...) identifies a bot member.
 * Otherwise a header X-Nexus-User (demo accounts) or the default demo user "me".
 */
export function sessionToken(req: NextRequest): string | undefined {
  return req.cookies.get(SESSION_COOKIE)?.value;
}

/** Resolve the signed-in user from the session cookie, or null. */
export function sessionActor(req: NextRequest): string | null {
  const token = sessionToken(req);
  if (!token) return null;
  const s = getStore();
  if (!Array.isArray(s.sessions)) return null;
  const now = new Date().toISOString();
  const sess = s.sessions.find((x) => x.token === token && x.expiresAt > now);
  if (!sess) return null;
  return s.members.some((m) => m.id === sess.userId) ? sess.userId : null;
}

export function actorId(req: NextRequest): string {
  const s = getStore();
  const session = sessionActor(req);
  if (session) return session;
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (match) {
    const bot = s.bots.find((b) => b.token === match[1].trim());
    if (bot) return bot.id;
  }
  const raw = req.headers.get("x-nexus-user");
  if (raw) {
    const found = s.members.find((m) => m.id === raw || m.name.toLowerCase() === raw.toLowerCase());
    if (found) return found.id;
  }
  return ME;
}

export function isBotRequest(req: NextRequest): boolean {
  const s = getStore();
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return false;
  return s.bots.some((b) => b.token === match[1].trim());
}

export function paramInt(v: string | null, fallback?: number): number | undefined {
  if (v === null || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
