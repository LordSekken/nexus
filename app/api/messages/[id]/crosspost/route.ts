import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { crosspostMessage, viewMessage } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

/** POST - publish an announcement message to every channel that follows it. */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    const res = crosspostMessage(id, actor);
    return json({ message: viewMessage(res.message, actor), delivered: res.delivered });
  } catch (e) {
    return errorResponse(e);
  }
}
