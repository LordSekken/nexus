import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const DATA_DIR = process.env.NEXUS_DATA_DIR || path.join(process.cwd(), "data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

export type UploadMeta = {
  id: string;
  name: string;
  type: string;
  size: number;
  uploaderId: string;
  channelId?: string | null;
  createdAt: string;
  hasThumb: boolean;
};

/** Extension -> canonical MIME type. Anything not in this list is rejected. */
const ALLOWED_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  flac: "audio/flac",
  pdf: "application/pdf",
  txt: "text/plain",
  log: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  zip: "application/zip",
  "7z": "application/x-7z-compressed",
  rar: "application/vnd.rar",
  gz: "application/gzip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Extensions that are never accepted, even if a MIME type claims otherwise. */
const BLOCKED_EXT = new Set([
  "exe", "bat", "cmd", "com", "msi", "dll", "scr", "ps1", "vbs", "vbe", "wsf", "wsh",
  "js", "mjs", "cjs", "html", "htm", "xhtml", "svg", "svgz", "php", "sh", "jar", "apk",
  "lnk", "reg", "hta", "iso", "img", "dmg", "app", "deb", "rpm", "pif", "cpl", "inf",
]);

const INLINE_TYPES = /^(image\/(png|jpeg|gif|webp|avif)|video\/|audio\/|application\/pdf$|text\/)/;

export class UploadError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function cleanName(raw: string): string {
  const base = raw.replace(/\\/g, "/").split("/").pop() ?? "file";
  // keep printable ASCII plus common unicode letters, drop control characters
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return cleaned || "file";
}

export function extOf(name: string): string {
  const m = /\.([a-zA-Z0-9]{1,10})$/.exec(name);
  return m ? m[1].toLowerCase() : "";
}

function sniffKind(bytes: Uint8Array): "png" | "jpeg" | "gif" | "webp" | "pdf" | "zip" | "mp4" | "webm" | "ogg" | "wav" | "mp3" | "flac" | "avif" | null {
  const b = bytes;
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (starts(0xff, 0xd8, 0xff)) return "jpeg";
  if (starts(0x47, 0x49, 0x46, 0x38)) return "gif";
  if (starts(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  if (starts(0x25, 0x50, 0x44, 0x46)) return "pdf";
  if (starts(0x50, 0x4b, 0x03, 0x04) || starts(0x50, 0x4b, 0x05, 0x06)) return "zip";
  if (starts(0x1a, 0x45, 0xdf, 0xa3)) return "webm";
  if (starts(0x4f, 0x67, 0x67, 0x53)) return "ogg";
  if (starts(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x41 && b[10] === 0x56 && b[11] === 0x45) return "wav";
  if (starts(0x66, 0x4c, 0x61, 0x43)) return "flac";
  if (starts(0x49, 0x44, 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "mp3";
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (brand.startsWith("avif") || brand.startsWith("avis")) return "avif";
    return "mp4";
  }
  return null;
}

/** Expected binary file signature for a canonical MIME type (null = no signature check). */
function expectedKind(type: string): ReturnType<typeof sniffKind>[] | null {
  switch (type) {
    case "image/png":
      return ["png"];
    case "image/jpeg":
      return ["jpeg"];
    case "image/gif":
      return ["gif"];
    case "image/webp":
      return ["webp"];
    case "image/avif":
      return ["avif"];
    case "video/mp4":
    case "video/quicktime":
    case "audio/mp4":
      return ["mp4"];
    case "video/webm":
      return ["webm", "mp4"];
    case "audio/webm":
      return ["webm"];
    case "audio/ogg":
      return ["ogg"];
    case "audio/wav":
      return ["wav"];
    case "audio/flac":
      return ["flac"];
    case "audio/mpeg":
      return ["mp3"];
    case "application/pdf":
      return ["pdf"];
    case "application/zip":
    case "application/gzip":
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
      return ["zip"];
    default:
      return null;
  }
}

export type ValidatedUpload = { name: string; type: string; size: number };

/**
 * Validate a file before it is written. Checks name, size, extension allow-list,
 * declared MIME agreement and the file signature for binary types.
 */
export function validateUpload(input: { name: string; declaredType?: string; bytes: Uint8Array }): ValidatedUpload {
  const name = cleanName(input.name);
  const ext = extOf(name);
  if (!ext) throw new UploadError(415, `"${name}" has no file extension and cannot be accepted`);
  if (BLOCKED_EXT.has(ext)) throw new UploadError(415, `File type .${ext} is not allowed`);
  const type = ALLOWED_EXT[ext];
  if (!type) throw new UploadError(415, `File type .${ext} is not allowed`);
  const size = input.bytes.byteLength;
  if (size <= 0) throw new UploadError(400, `"${name}" is empty`);
  if (size > MAX_UPLOAD_BYTES) throw new UploadError(413, `"${name}" is larger than ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB`);
  const declared = (input.declaredType ?? "").split(";")[0].trim().toLowerCase();
  if (declared && declared !== "application/octet-stream" && declared !== type) {
    const sameFamily =
      (declared.startsWith("image/") && type.startsWith("image/")) ||
      (declared.startsWith("video/") && type.startsWith("video/")) ||
      (declared.startsWith("audio/") && (type.startsWith("audio/") || type === "video/webm")) ||
      (declared.startsWith("text/") && (type.startsWith("text/") || type === "application/json"));
    if (!sameFamily) throw new UploadError(415, `"${name}" content type ${declared} does not match its extension`);
  }
  const expected = expectedKind(type);
  if (expected) {
    const kind = sniffKind(input.bytes);
    if (!kind || !expected.includes(kind)) {
      throw new UploadError(415, `"${name}" does not look like a valid ${type} file`);
    }
  }
  return { name, type, size };
}

function uploadDir(): string {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  return UPLOAD_DIR;
}

function metaPath(id: string): string {
  return path.join(uploadDir(), `${id}.json`);
}

function blobPath(id: string, thumb: boolean): string {
  return path.join(uploadDir(), `${id}${thumb ? ".thumb" : ".bin"}`);
}

export function uploadDescription(meta: UploadMeta): { id: string; name: string; size: number; type: string; url: string; thumbUrl?: string } {
  return {
    id: meta.id,
    name: meta.name,
    size: meta.size,
    type: meta.type,
    url: `/api/files/${meta.id}`,
    ...(meta.hasThumb ? { thumbUrl: `/api/files/${meta.id}?thumb=1` } : {}),
  };
}

export function saveUpload(input: {
  name: string;
  declaredType?: string;
  bytes: Uint8Array;
  uploaderId: string;
  channelId?: string | null;
  thumb?: Uint8Array | null;
}): { meta: UploadMeta; attachment: ReturnType<typeof uploadDescription> } {
  const v = validateUpload({ name: input.name, declaredType: input.declaredType, bytes: input.bytes });
  let thumbBytes: Uint8Array | null = null;
  if (input.thumb && input.thumb.byteLength > 0) {
    if (v.type !== "image/png" && v.type !== "image/jpeg" && v.type !== "image/webp" && v.type !== "image/gif" && v.type !== "image/avif") {
      throw new UploadError(415, "Thumbnails are only accepted for image files");
    }
    if (input.thumb.byteLength > 2 * 1024 * 1024) throw new UploadError(413, "Thumbnail is larger than 2 MB");
    const kind = sniffKind(input.thumb);
    if (kind !== "jpeg" && kind !== "png" && kind !== "webp") throw new UploadError(415, "Thumbnail must be a JPEG, PNG or WebP image");
    thumbBytes = input.thumb;
  }
  const dir = uploadDir();
  const id = `f-${crypto.randomBytes(10).toString("hex")}`;
  const meta: UploadMeta = {
    id,
    name: v.name,
    type: v.type,
    size: v.size,
    uploaderId: input.uploaderId,
    channelId: input.channelId ?? null,
    createdAt: new Date().toISOString(),
    hasThumb: !!thumbBytes,
  };
  fs.writeFileSync(blobPath(id, false), input.bytes);
  if (thumbBytes) fs.writeFileSync(blobPath(id, true), thumbBytes);
  fs.writeFileSync(metaPath(id), JSON.stringify(meta));
  return { meta, attachment: uploadDescription(meta) };
}

const ID_RE = /^f-[a-z0-9]{4,40}$/;

export function readUploadMeta(id: string): UploadMeta | null {
  if (!ID_RE.test(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath(id), "utf8")) as UploadMeta;
  } catch {
    return null;
  }
}

export function readUploadBytes(id: string, thumb = false): Uint8Array | null {
  if (!ID_RE.test(id)) return null;
  const meta = readUploadMeta(id);
  if (!meta) return null;
  if (thumb && !meta.hasThumb) return null;
  try {
    return new Uint8Array(fs.readFileSync(blobPath(id, thumb)));
  } catch {
    return null;
  }
}

export function isInlineType(type: string): boolean {
  return INLINE_TYPES.test(type);
}

export function thumbnailContentType(bytes: Uint8Array): string {
  const kind = sniffKind(bytes);
  if (kind === "png") return "image/png";
  if (kind === "webp") return "image/webp";
  return "image/jpeg";
}

/** Look up a /api/files/<id> URL and return its metadata, or null. */
export function uploadIdFromUrl(url: string): string | null {
  const m = /^\/api\/files\/(f-[a-z0-9]{4,40})$/.exec(url);
  return m ? m[1] : null;
}
