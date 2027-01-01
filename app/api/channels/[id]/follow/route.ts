import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { followAnnouncement, getAnnouncementFollowers, getChannelFollows, getStore, requireChannel, unfollowAnnouncement } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/channels/<id>/follow - channels this channel follows, announcement channels it can follow, and (if it is an announcement channel) who follows it. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    const s = getStore();
    const ch = requireChannel(s, id);
    const { followers, available } = getChannelFollows(id, actor);
    return json({ followers, available, following: ch.type === "announcement" ? getAnnouncementFollowers(id, actor) : [] });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST { sourceChannelId } - follow that announcement channel into this channel. */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (typeof data.sourceChannelId !== "string") return json({ error: "sourceChannelId required" }, 400);
    return json({ follow: followAnnouncement(data.sourceChannelId, id, actorId(req)) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE ?sourceChannelId=... - stop following that announcement channel. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const sourceChannelId = req.nextUrl.searchParams.get("sourceChannelId");
    if (!sourceChannelId) return json({ error: "sourceChannelId required" }, 400);
    unfollowAnnouncement(id, sourceChannelId, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
