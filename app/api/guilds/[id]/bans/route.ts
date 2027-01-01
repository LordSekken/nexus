import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { banMember, getStore, reqGuildPerm, unbanMember } from "./helpers";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    reqGuildPerm(id, actor, "BAN_MEMBERS");
    return json({ bans: getStore().bans.filter((b) => b.guildId === id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (typeof data.memberId !== "string" || !data.memberId) return json({ error: "memberId required" }, 400);
    const ban = banMember(id, data.memberId, typeof data.reason === "string" ? data.reason : "", actorId(req));
    return json({ ban }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const memberId = req.nextUrl.searchParams.get("memberId");
    if (!memberId) return json({ error: "memberId required" }, 400);
    unbanMember(id, memberId, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
