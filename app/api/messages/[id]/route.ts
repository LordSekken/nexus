import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { deleteMessage, editMessage, viewMessage } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const text = typeof data.text === "string" ? data.text : "";
    const hasComponents = data.components !== undefined;
    if (!text.trim() && !hasComponents) return json({ error: "text required" }, 400);
    const msg = editMessage(id, text, actorId(req), hasComponents ? data.components : undefined);
    return json({ message: viewMessage(msg, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    deleteMessage(id, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
