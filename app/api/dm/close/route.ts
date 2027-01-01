import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { closeDm } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.channelId !== "string") return json({ error: "channelId required" }, 400);
    return json(closeDm(data.channelId, actorId(req)));
  } catch (e) {
    return errorResponse(e);
  }
}
