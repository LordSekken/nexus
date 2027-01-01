import { NextRequest } from "next/server";
import { body, errorResponse, json, sessionActor } from "@/lib/http";
import { disable2fa, enable2fa, setup2fa } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * POST { action: "setup" } → { secret, otpauthUrl }
 * POST { action: "enable", code } → turns TOTP on
 * POST { action: "disable", code } → turns TOTP off
 * Needs a signed-in session.
 */
export async function POST(req: NextRequest) {
  try {
    const userId = sessionActor(req);
    if (!userId) return json({ error: "Sign in first to set up two-factor login" }, 401);
    const data = await body(req);
    const s = getStore();
    const action = String(data.action ?? "");
    if (action === "setup") {
      return json({ ok: true, ...setup2fa(s, userId) });
    }
    if (action === "enable") {
      enable2fa(s, userId, String(data.code ?? ""));
      return json({ ok: true, enabled: true });
    }
    if (action === "disable") {
      disable2fa(s, userId, String(data.code ?? ""));
      return json({ ok: true, enabled: false });
    }
    return json({ error: "action must be setup, enable or disable" }, 400);
  } catch (e) {
    return errorResponse(e);
  }
}
