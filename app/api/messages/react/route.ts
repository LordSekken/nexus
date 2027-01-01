import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { getStore, toggleReaction, viewMessage } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const actor = actorId(req);
    const data = await body(req);
    const id = typeof data.id === "string" ? data.id : typeof data.messageId === "string" ? data.messageId : "";
    const emoji = typeof data.emoji === "string" ? data.emoji : "";
    if (!id || !emoji) return json({ error: "id and emoji required" }, 400);
    const msg = toggleReaction(id, emoji, actor);
    return json({ message: viewMessage(msg, actor) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function GET() {
  return json({ ok: true, hint: "POST { id, emoji }", count: getStore().messages.length });
}
