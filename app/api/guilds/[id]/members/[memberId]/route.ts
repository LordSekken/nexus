import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { kickMember } from "@/lib/store";

type Ctx = { params: Promise<{ id: string; memberId: string }> };

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id, memberId } = await params;
    const data = await body(req);
    kickMember(id, memberId, typeof data.reason === "string" ? data.reason : "", actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
