import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { deleteCategory, updateCategory } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    return json({ category: updateCategory(id, { name: typeof data.name === "string" ? data.name : undefined }, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    deleteCategory(id, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
