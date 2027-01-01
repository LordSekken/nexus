import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    return json({ notifications: listNotifications(actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = actorId(req);
    const data = await body(req);
    if (typeof data.id === "string") {
      return json({ notification: markNotificationRead(data.id, actor) });
    }
    markAllNotificationsRead(actor);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
