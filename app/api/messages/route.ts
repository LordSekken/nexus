import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { addMessage, getMessages, getStore, getThreadsForChannel, requireChannelAccess, viewMessage } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = actorId(req);
    const channelId = req.nextUrl.searchParams.get("channelId");
    if (!channelId) return json({ error: "channelId required" }, 400);
    requireChannelAccess(getStore(), channelId, actor);
    return json({
      messages: getMessages(channelId, actor),
      threads: getThreadsForChannel(getStore(), channelId),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = actorId(req);
    const data = await body(req);
    if (typeof data.channelId !== "string" || (!data.text && !data.attachments)) {
      return json({ error: "channelId and text required" }, 400);
    }
    const msg = addMessage({
      channelId: data.channelId,
      authorId: actor,
      text: typeof data.text === "string" ? data.text : "",
      kind: data.kind === "action" ? "action" : undefined,
      replyToId: typeof data.replyToId === "string" ? data.replyToId : undefined,
      attachments: data.attachments,
    });
    return json({ message: viewMessage(msg, actor) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
