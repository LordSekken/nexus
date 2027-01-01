import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { blockUser, getSettings, getStore, unblockUser } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    return json({ blocked: getSettings(getStore(), actorId(req)).blocked ?? [] });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.memberId !== "string") return json({ error: "memberId required" }, 400);
    return json({ blocked: blockUser(data.memberId, actorId(req)).blocked ?? [] });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const memberId = req.nextUrl.searchParams.get("memberId");
    if (!memberId) return json({ error: "memberId required" }, 400);
    return json({ blocked: unblockUser(memberId, actorId(req)).blocked ?? [] });
  } catch (e) {
    return errorResponse(e);
  }
}
