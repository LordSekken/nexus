import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json, paramInt } from "@/lib/http";
import { deleteChannel, getStore, requireChannelAccess, updateChannel } from "@/lib/store";
import { tracePermission, PERMISSION_KEYS } from "@/lib/permissions";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    requireChannelAccess(getStore(), id, actor);
    const s = getStore();
    return json({
      channel: s.channels.find((c) => c.id === id),
      permissions: PERMISSION_KEYS.map((k) => tracePermission(s, actor, id, k)),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const channel = updateChannel(
      id,
      {
        name: typeof data.name === "string" ? data.name : undefined,
        topic: typeof data.topic === "string" ? data.topic : undefined,
        slowmodeSec: data.slowmodeSec !== undefined ? paramInt(String(data.slowmodeSec), 0) : undefined,
        categoryId: data.categoryId === null ? null : typeof data.categoryId === "string" ? data.categoryId : undefined,
        nsfw: typeof data.nsfw === "boolean" ? data.nsfw : undefined,
        forumTags: Array.isArray(data.forumTags) ? data.forumTags.map(String) : undefined,
        forumSort: data.forumSort === "latest" || data.forumSort === "activity" ? data.forumSort : undefined,
        forumArchiveHours: data.forumArchiveHours !== undefined ? Number(data.forumArchiveHours) : undefined,
        threadTags: Array.isArray(data.threadTags) ? data.threadTags.map(String) : undefined,
      },
      actorId(req),
    );
    return json({ channel });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    deleteChannel(id, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
