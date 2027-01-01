import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { getStore, requireChannelPerm } from "@/lib/store";
import { MAX_UPLOAD_BYTES, UploadError, uploadDescription } from "@/lib/uploads";
import { saveUpload } from "@/lib/uploads";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_FILES_PER_REQUEST = 10;

/**
 * Upload files as multipart/form-data.
 * Fields: `file` (one or more), optional `thumb` (image/png|jpeg|webp thumbnail for the
 * first image), optional `channelId` (checked against ATTACH_FILES).
 * Limit: 25 MB per file. Returns { files: [{ id, name, size, type, url, thumbUrl? }] }.
 */
export async function POST(req: NextRequest) {
  try {
    const actor = actorId(req);
    const s = getStore();
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return json({ error: "Send multipart/form-data with a file field" }, 400);
    }
    const channelId = typeof form.get("channelId") === "string" ? String(form.get("channelId")) : "";
    if (channelId) {
      requireChannelPerm(s, channelId, actor, "ATTACH_FILES");
    }
    const entries: File[] = [];
    for (const [key, value] of form.entries()) {
      if ((key === "file" || key === "files") && typeof value === "object" && value !== null && "arrayBuffer" in value) {
        entries.push(value as File);
      }
    }
    if (entries.length === 0) return json({ error: "No file in the request" }, 400);
    if (entries.length > MAX_FILES_PER_REQUEST) return json({ error: `At most ${MAX_FILES_PER_REQUEST} files per upload` }, 400);

    // Check declared sizes before reading the whole body into memory.
    for (const f of entries) {
      if (f.size > MAX_UPLOAD_BYTES) {
        throw new UploadError(413, `"${f.name}" is larger than ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB`);
      }
      if (f.size === 0) throw new UploadError(400, `"${f.name}" is empty`);
    }

    const thumbField = form.get("thumb");
    const thumbFile =
      entries.length === 1 && thumbField && typeof thumbField === "object" && thumbField !== null && "arrayBuffer" in thumbField
        ? (thumbField as File)
        : null;
    const thumbBytes = thumbFile ? new Uint8Array(await thumbFile.arrayBuffer()) : null;

    const files = [];
    for (let i = 0; i < entries.length; i++) {
      const f = entries[i];
      const bytes = new Uint8Array(await f.arrayBuffer());
      const { attachment } = saveUpload({
        name: f.name,
        declaredType: f.type,
        bytes,
        uploaderId: actor,
        channelId: channelId || null,
        thumb: i === 0 ? thumbBytes : null,
      });
      files.push(attachment);
    }
    return json({ files, file: files[0] }, 201);
  } catch (e) {
    if (e instanceof UploadError) return json({ error: e.message }, e.status);
    return errorResponse(e);
  }
}

export async function GET() {
  return json({
    hint: "POST multipart/form-data with a file field; GET /api/files/<id> to download",
    maxBytes: MAX_UPLOAD_BYTES,
  });
}
