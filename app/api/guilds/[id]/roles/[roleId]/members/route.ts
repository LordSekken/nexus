import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { setRoleMember } from "@/lib/store";

type Ctx = { params: Promise<{ id: string; roleId: string }> };

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const { roleId } = await params;
    const data = await body(req);
    if (typeof data.memberId !== "string") return json({ error: "memberId required" }, 400);
    const add = data.add !== false;
    const role = setRoleMember(roleId, data.memberId, add, actorId(req));
    return json({ role });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  return PUT(req, ctx);
}
