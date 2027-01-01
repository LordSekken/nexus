import { NextRequest } from "next/server";
import { actorId, errorResponse, json, sessionActor } from "@/lib/http";
import { ensureAuth, publicUser } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Who is calling: session user if signed in, otherwise the demo user. */
export async function GET(req: NextRequest) {
  try {
    const s = getStore();
    ensureAuth(s);
    const signed = sessionActor(req);
    const actor = actorId(req);
    return json({
      actor,
      session: !!signed,
      user: publicUser(s, actor, !!signed),
      demoMode: !signed,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
