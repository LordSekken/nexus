import { NextRequest, NextResponse } from "next/server";
import { body, errorResponse } from "@/lib/http";
import { signup } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { SESSION_COOKIE } from "@/lib/crypto";

export const dynamic = "force-dynamic";

/** POST { name, email, password, inviteCode } → creates the account and signs in. */
export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    const res = signup(getStore(), {
      name: String(data.name ?? ""),
      email: String(data.email ?? ""),
      password: String(data.password ?? ""),
      inviteCode: String(data.inviteCode ?? ""),
    });
    const out = NextResponse.json({ ok: true, user: res.user, guildId: res.guildId, channelId: res.channelId }, { status: 201 });
    out.cookies.set(SESSION_COOKIE, res.token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 3600,
      secure: false,
    });
    return out;
  } catch (e) {
    return errorResponse(e);
  }
}
