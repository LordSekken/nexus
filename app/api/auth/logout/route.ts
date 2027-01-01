import { NextRequest, NextResponse } from "next/server";
import { errorResponse, sessionToken } from "@/lib/http";
import { destroySession } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { SESSION_COOKIE } from "@/lib/crypto";

export const dynamic = "force-dynamic";

/** POST → ends the current session and clears the cookie. */
export async function POST(req: NextRequest) {
  try {
    destroySession(getStore(), sessionToken(req));
    const out = NextResponse.json({ ok: true });
    out.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0, secure: false });
    return out;
  } catch (e) {
    return errorResponse(e);
  }
}
