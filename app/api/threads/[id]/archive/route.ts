import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { setThreadArchived } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    return json({ thread: setThreadArchived(id, data.archived !== false, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}
