import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { setPinned, viewMessage } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    return json({ message: viewMessage(setPinned(id, true, actor), actor) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    return json({ message: viewMessage(setPinned(id, false, actor), actor) });
  } catch (e) {
    return errorResponse(e);
  }
}
