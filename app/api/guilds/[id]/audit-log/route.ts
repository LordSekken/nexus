import { NextRequest, NextResponse } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { auditLogCsv, getAuditActions, getAuditLog } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

/** GET ?action=&actor=&from=&to=&format=csv - audit log with filters; format=csv downloads a CSV file. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const p = req.nextUrl.searchParams;
    const filters = {
      action: p.get("action") ?? undefined,
      actor: p.get("actor") ?? undefined,
      from: p.get("from") ?? undefined,
      to: p.get("to") ?? undefined,
    };
    const actor = actorId(req);
    if (p.get("format") === "csv") {
      const { filename, csv } = auditLogCsv(id, actor, filters);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    const limitRaw = Number(p.get("limit") ?? "");
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(500, Math.floor(limitRaw)) : 50;
    return json({ entries: getAuditLog(id, actor, limit, filters), actions: getAuditActions(id, actor) });
  } catch (e) {
    return errorResponse(e);
  }
}
