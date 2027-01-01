import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createGroupDm, updateGroupDm } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    const ids = Array.isArray(data.recipientIds) ? data.recipientIds.map(String) : [];
    const channel = createGroupDm({
      recipientIds: ids,
      name: typeof data.name === "string" ? data.name : undefined,
      ownerId: actorId(req),
    });
    return json({ channel }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.channelId !== "string") return json({ error: "channelId required" }, 400);
    const channel = updateGroupDm(
      data.channelId,
      {
        name: typeof data.name === "string" ? data.name : undefined,
        add: typeof data.add === "string" ? data.add : undefined,
        remove: typeof data.remove === "string" ? data.remove : undefined,
      },
      actorId(req),
    );
    return json({ channel });
  } catch (e) {
    return errorResponse(e);
  }
}
