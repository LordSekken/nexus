import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { resolveReport } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const report = resolveReport(
      id,
      typeof data.action === "string" ? data.action : "",
      { minutes: typeof data.minutes === "number" ? data.minutes : undefined, note: typeof data.note === "string" ? data.note : undefined },
      actorId(req),
    );
    return json({ report });
  } catch (e) {
    return errorResponse(e);
  }
}
