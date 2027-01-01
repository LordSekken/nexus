import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { canAccessChannel, getStore } from "@/lib/store";
import { cleanName, isInlineType, readUploadBytes, readUploadMeta, thumbnailContentType } from "@/lib/uploads";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

/** Serve an uploaded file: GET /api/files/<id>[?thumb=1|?download=1]. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const meta = readUploadMeta(id);
    if (!meta) return json({ error: "File not found" }, 404);
    if (meta.channelId) {
      const actor = actorId(req);
      if (!canAccessChannel(getStore(), actor, meta.channelId)) {
        return json({ error: "You cannot view this channel" }, 403);
      }
    }
    const wantThumb = req.nextUrl.searchParams.get("thumb") === "1" && meta.hasThumb;
    const bytes = readUploadBytes(id, wantThumb);
    if (!bytes) return json({ error: "File not found" }, 404);
    const forceDownload = req.nextUrl.searchParams.get("download") === "1";
    const type = wantThumb ? thumbnailContentType(bytes) : meta.type;
    const disposition = forceDownload || !isInlineType(type) ? "attachment" : "inline";
    const headers: Record<string, string> = {
      "Content-Type": type,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `${disposition}; filename="${cleanName(wantThumb ? `${meta.name}.thumb.jpg` : meta.name).replace(/"/g, "")}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, max-age=3600",
    };
    return new Response(Buffer.from(bytes), { status: 200, headers });
  } catch (e) {
    return errorResponse(e);
  }
}
