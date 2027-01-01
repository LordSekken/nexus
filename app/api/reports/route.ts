import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createReport, listReports } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const guildId = req.nextUrl.searchParams.get("guildId");
    if (!guildId) return json({ error: "guildId required" }, 400);
    return json({ reports: listReports(guildId, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    const report = createReport(
      {
        guildId: typeof data.guildId === "string" ? data.guildId : undefined,
        targetType: typeof data.targetType === "string" ? data.targetType : undefined,
        targetId: typeof data.targetId === "string" ? data.targetId : undefined,
        reason: typeof data.reason === "string" ? data.reason : undefined,
        detail: typeof data.detail === "string" ? data.detail : undefined,
      },
      actorId(req),
    );
    return json({ report }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
