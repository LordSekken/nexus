import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createThread, getStore, getThreadsForChannel, requireChannelAccess } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    requireChannelAccess(getStore(), id, actorId(req));
    return json({ threads: getThreadsForChannel(getStore(), id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const thread = createThread(id, {
      name: typeof data.name === "string" ? data.name : "",
      messageId: typeof data.messageId === "string" ? data.messageId : undefined,
      tags: Array.isArray(data.tags) ? data.tags.map(String) : undefined,
      actorId: actorId(req),
    });
    return json({ thread }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
