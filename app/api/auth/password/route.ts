import { NextRequest } from "next/server";
import { body, errorResponse, json, sessionActor } from "@/lib/http";
import { changePassword } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** POST { currentPassword, newPassword } — needs a signed-in session. */
export async function POST(req: NextRequest) {
  try {
    const userId = sessionActor(req);
    if (!userId) return json({ error: "Sign in first to change your password" }, 401);
    const data = await body(req);
    changePassword(getStore(), userId, String(data.currentPassword ?? ""), String(data.newPassword ?? ""));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
