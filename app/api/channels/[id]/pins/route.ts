import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { getPinnedMessages, getStore, requireChannelAccess } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    requireChannelAccess(getStore(), id, actor);
    return json({ messages: getPinnedMessages(id, actor) });
  } catch (e) {
    return errorResponse(e);
  }
}
