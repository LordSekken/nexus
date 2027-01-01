import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { updateChannelOverride } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const mode = data.mode === null ? null : typeof data.mode === "string" ? data.mode : "";
    return json({ settings: updateChannelOverride(id, mode, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}
