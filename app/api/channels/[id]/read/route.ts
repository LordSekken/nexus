import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { getUnreadMap, markRead, getStore } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    const state = markRead(id, actor);
    return json({ state, unreadByChannel: getUnreadMap(getStore(), actor) });
  } catch (e) {
    return errorResponse(e);
  }
}
