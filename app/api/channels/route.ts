import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json, paramInt } from "@/lib/http";
import { createChannel, getStore, getThreadsForChannel, requireChannelAccess } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const channelId = req.nextUrl.searchParams.get("threadsOf");
    if (channelId) return json({ threads: getThreadsForChannel(getStore(), channelId) });
    return json({ channels: getStore().channels });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = actorId(req);
    const data = await body(req);
    if (typeof data.guildId !== "string" || typeof data.name !== "string") {
      return json({ error: "guildId and name required" }, 400);
    }
    const channel = createChannel(data.guildId, {
      name: data.name,
      type: typeof data.type === "string" ? (data.type as "text" | "voice" | "announcement" | "forum" | "stage") : "text",
      categoryId: typeof data.categoryId === "string" ? data.categoryId : null,
      topic: typeof data.topic === "string" ? data.topic : "",
      slowmodeSec: paramInt(String(data.slowmodeSec ?? ""), 0),
      actorId: actor,
    });
    return json({ channel }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
