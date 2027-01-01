import { NextRequest, NextResponse } from "next/server";
import { body, errorResponse, json } from "@/lib/http";
import { login } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { SESSION_COOKIE } from "@/lib/crypto";

export const dynamic = "force-dynamic";

/** POST { login | email, password, totp? } → sets the session cookie. */
export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    const loginName = String(data.login ?? data.email ?? data.name ?? "");
    const res = login(getStore(), {
      login: loginName,
      password: String(data.password ?? ""),
      totp: typeof data.totp === "string" ? data.totp : undefined,
    });
    const out = NextResponse.json({ ok: true, user: res.user });
    out.cookies.set(SESSION_COOKIE, res.token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 3600,
      // Nexus is usually served over http on the LAN, so the cookie is not marked Secure.
      secure: false,
    });
    return out;
  } catch (e) {
    if (e instanceof Error && e.message === "TWO_FACTOR_REQUIRED") {
      return json({ error: "Two-factor code required", twoFactorRequired: true }, 401);
    }
    return errorResponse(e);
  }
}
