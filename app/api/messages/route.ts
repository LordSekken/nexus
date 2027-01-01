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
    const hasComponents = Array.isArray(data.components) && data.components.length > 0;
    if (typeof data.channelId !== "string" || (!data.text && !data.attachments && !data.stickerId && !hasComponents)) {
      return json({ error: "channelId and text required" }, 400);
    }
    const isBot = !!getStore().members.find((m) => m.id === actor)?.bot;
    if (data.components !== undefined && !isBot) return json({ error: "Only bots can attach components" }, 403);
    const msg = addMessage({
      channelId: data.channelId,
      authorId: actor,
      text: typeof data.text === "string" ? data.text : "",
      kind: data.kind === "action" ? "action" : undefined,
      replyToId: typeof data.replyToId === "string" ? data.replyToId : undefined,
      attachments: data.attachments,
      components: isBot ? data.components : undefined,
      stickerId: typeof data.stickerId === "string" ? data.stickerId : undefined,
    });
    return json({ message: viewMessage(msg, actor) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
