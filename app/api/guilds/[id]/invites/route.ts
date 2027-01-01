import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json, paramInt } from "@/lib/http";
import { createInvite, listInvites } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    return json({ invites: listInvites(id, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (typeof data.channelId !== "string") return json({ error: "channelId required" }, 400);
    const invite = createInvite(id, data.channelId, {
      maxUses: paramInt(String(data.maxUses ?? ""), 0),
      expiresInHours: paramInt(String(data.expiresInHours ?? ""), 0),
      actorId: actorId(req),
    });
    return json({ invite }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
