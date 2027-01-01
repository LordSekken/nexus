import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { listTimeouts, removeTimeout, timeoutMember } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    return json({ timeouts: listTimeouts(id, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (typeof data.memberId !== "string" || !data.memberId) return json({ error: "memberId required" }, 400);
    const timeout = timeoutMember(
      id,
      data.memberId,
      Number(data.minutes),
      typeof data.reason === "string" ? data.reason : "",
      actorId(req),
    );
    return json({ timeout }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const memberId = req.nextUrl.searchParams.get("memberId");
    if (!memberId) return json({ error: "memberId required" }, 400);
    removeTimeout(id, memberId, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
