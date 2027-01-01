import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { listDiscoverable } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q") ?? "";
    const tag = req.nextUrl.searchParams.get("tag") ?? "";
    const guilds = listDiscoverable(actorId(req), q, tag);
    const tags = [...new Set(guilds.flatMap((g) => g.tags))].sort();
    return json({ guilds, tags });
  } catch (e) {
    return errorResponse(e);
  }
}
