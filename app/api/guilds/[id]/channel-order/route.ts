import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { reorderChannels } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (!Array.isArray(data.ids)) {
      return json({ error: "ids required" }, 400);
    }
    const categoryId = typeof data.categoryId === "string" && data.categoryId ? data.categoryId : null;
    const channels = reorderChannels(id, categoryId, data.ids, actorId(req));
    return json({ channels });
  } catch (e) {
    return errorResponse(e);
  }
}
