import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createThread, getStore } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    const data = await body(req);
    const msg = getStore().messages.find((m) => m.id === id);
    if (!msg) return json({ error: "Message not found" }, 404);
    const name = typeof data.name === "string" && data.name.trim() ? data.name : msg.text.slice(0, 60) || "Thread";
    const thread = createThread(msg.channelId, { name, messageId: id, actorId: actor });
    return json({ thread }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
