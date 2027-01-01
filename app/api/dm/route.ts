import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createDm } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.memberId !== "string") return json({ error: "memberId required" }, 400);
    return json({ channel: createDm(data.memberId, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}
