import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { deleteEvent, toggleEventInterest } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const event = toggleEventInterest(id, actorId(req));
    return json({ event });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    deleteEvent(id, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
