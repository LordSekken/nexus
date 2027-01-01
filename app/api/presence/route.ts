import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { setPresence } from "@/lib/store";
import type { Presence } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    const presence = data.presence as Presence;
    if (!["online", "idle", "dnd", "offline"].includes(presence)) {
      return json({ error: "presence must be online, idle, dnd or offline" }, 400);
    }
    const member = setPresence(actorId(req), presence, typeof data.customStatus === "string" ? data.customStatus : undefined);
    return json({ member });
  } catch (e) {
    return errorResponse(e);
  }
}
