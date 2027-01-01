import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createEvent, getStore, listEvents } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const guildId = req.nextUrl.searchParams.get("guildId");
    if (!guildId) return json({ error: "guildId required" }, 400);
    return json({ events: listEvents(guildId, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.guildId !== "string" || !data.guildId) return json({ error: "guildId required" }, 400);
    const event = createEvent(
      data.guildId,
      {
        title: typeof data.title === "string" ? data.title : "",
        description: typeof data.description === "string" ? data.description : "",
        startsAt: typeof data.startsAt === "string" ? data.startsAt : "",
        endsAt: typeof data.endsAt === "string" ? data.endsAt : null,
        channelId: typeof data.channelId === "string" && data.channelId ? data.channelId : null,
      },
      actorId(req),
    );
    return json({ event }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

