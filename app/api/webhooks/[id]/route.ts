import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { deleteWebhook } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    deleteWebhook(id, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
