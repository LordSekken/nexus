import { NextRequest } from "next/server";
import { actorId, body, errorResponse, isBotRequest, json } from "@/lib/http";
import { interactionCallback } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    if (!isBotRequest(req)) return json({ error: "Bot token required" }, 401);
    const { id } = await params;
    const data = await body(req);
    return json(interactionCallback(id, actorId(req), data));
  } catch (e) {
    return errorResponse(e);
  }
}
