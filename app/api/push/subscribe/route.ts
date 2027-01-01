import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { addPushSubscription, removePushSubscription } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    return json({ ok: true, ...addPushSubscription(actorId(req), { endpoint: data.endpoint, keys: data.keys as { p256dh?: unknown; auth?: unknown } }) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const data = await body(req);
    return json({ ok: true, ...removePushSubscription(actorId(req), data.endpoint) });
  } catch (e) {
    return errorResponse(e);
  }
}
