import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { listFriends, sendFriendRequest } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    return json({ friends: listFriends(actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.toId !== "string" && typeof data.name !== "string") {
      return json({ error: "toId or name required" }, 400);
    }
    const request = sendFriendRequest({
      toId: typeof data.toId === "string" ? data.toId : undefined,
      name: typeof data.name === "string" ? data.name : undefined,
      fromId: actorId(req),
    });
    return json({ request }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
