import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { setForumPostResolved } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

/** POST { resolved?: boolean } - mark a forum post resolved (default true) or open again (false). */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const resolved = data.resolved !== false;
    return json({ thread: setForumPostResolved(id, resolved, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}
