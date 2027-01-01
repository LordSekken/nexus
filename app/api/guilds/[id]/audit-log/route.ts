import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { getAuditLog } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    return json({ entries: getAuditLog(id, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}
