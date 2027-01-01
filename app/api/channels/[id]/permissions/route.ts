import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import {
  getAncestors,
  getOverwrites,
  getPermissionTrace,
  requireChannelAccess,
  setOverwrite,
  getStore,
} from "@/lib/store";
import { resolveOverwriteLevel } from "@/lib/permissions";

type Ctx = { params: Promise<{ id: string }> };

/** GET ?memberId=me -> effective permission trace for a member in this channel/category. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const s = getStore();
    const memberId = req.nextUrl.searchParams.get("memberId") ?? actorId(req);
    const ch = s.channels.find((c) => c.id === id);
    const cat = s.categories.find((c) => c.id === id);
    if (!ch && !cat) return json({ error: "Channel or category not found" }, 404);
    if (ch) requireChannelAccess(s, id, actorId(req));
    const anc = ch ? getAncestors(id) : { server: cat!.guildId, categoryId: id, parentChannelId: null };
    return json({
      targetId: id,
      ancestors: anc,
      overwrites: getOverwrites(id),
      trace: ch ? getPermissionTrace(id, memberId) : null,
    });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT { targetType, targetId, perm, state } where state = allow | deny | inherit. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (
      (data.targetType !== "role" && data.targetType !== "member") ||
      typeof data.targetId !== "string" ||
      typeof data.perm !== "string" ||
      (data.state !== "allow" && data.state !== "deny" && data.state !== "inherit")
    ) {
      return json({ error: "targetType, targetId, perm and state (allow|deny|inherit) required" }, 400);
    }
    const overwrite = setOverwrite(
      id,
      { targetType: data.targetType, targetId: data.targetId, perm: data.perm, state: data.state },
      actorId(req),
    );
    const s = getStore();
    const ch = s.channels.find((c) => c.id === id);
    const cat = s.categories.find((c) => c.id === id);
    const guildId = ch?.guildId ?? cat?.guildId ?? "";
    return json({
      overwrite,
      overwrites: getOverwrites(id),
      state: resolveOverwriteLevel(s, id, guildId, data.targetId, data.perm),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
