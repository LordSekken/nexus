import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { forwardMessage, viewMessage } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (typeof data.channelId !== "string") return json({ error: "channelId required" }, 400);
    const actor = actorId(req);
    const msg = forwardMessage(id, data.channelId, actor);
    return json({ message: viewMessage(msg, actor) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
