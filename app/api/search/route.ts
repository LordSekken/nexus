import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { searchMessages } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const p = req.nextUrl.searchParams;
    const results = searchMessages(
      {
        q: p.get("q") ?? undefined,
        from: p.get("from") ?? undefined,
        inChannelId: p.get("in") ?? undefined,
        guildId: p.get("guild") ?? undefined,
        has: (p.get("has") as "link" | "image" | "file" | "embed" | "reaction" | null) ?? undefined,
        before: p.get("before") ?? undefined,
        after: p.get("after") ?? undefined,
        pinned: p.get("pinned") === "1" ? true : undefined,
        mentions: p.get("mentions") ?? undefined,
        limit: p.get("limit") ? Number(p.get("limit")) : undefined,
      },
      actorId(req),
    );
    return json({ results });
  } catch (e) {
    return errorResponse(e);
  }
}
