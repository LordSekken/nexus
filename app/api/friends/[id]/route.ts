import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { removeFriend, respondFriendRequest, getStore } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (data.action !== "accept" && data.action !== "decline") {
      return json({ error: "action must be accept or decline" }, 400);
    }
    return json({ request: respondFriendRequest(id, data.action === "accept", actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    const req0 = getStore().friends.find((f) => f.id === id);
    if (!req0) return json({ error: "Friend request not found" }, 404);
    removeFriend(req0.fromId, req0.toId, actor);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
