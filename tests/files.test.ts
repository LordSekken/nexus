import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore } from "@/lib/store";
import { MAX_UPLOAD_BYTES } from "@/lib/uploads";
import { POST as filesPOST } from "@/app/api/files/route";
import { GET as fileGET } from "@/app/api/files/[id]/route";
import { POST as messagesPOST } from "@/app/api/messages/route";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64",
);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

async function upload(files: File[], fields: Record<string, string | Blob> = {}, user?: string) {
  const fd = new FormData();
  for (const f of files) fd.append("file", f, f.name);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const headers: Record<string, string> = {};
  if (user) headers["x-nexus-user"] = user;
  const req = new NextRequest("http://127.0.0.1:3002/api/files", { method: "POST", headers, body: fd });
  const res = await filesPOST(req);
  return { status: res.status, data: (await res.json()) as { files?: Array<{ id: string; name: string; size: number; type: string; url: string; thumbUrl?: string }>; error?: string } };
}

async function fetchFile(id: string, opts: { user?: string; query?: string } = {}) {
  const headers: Record<string, string> = {};
  if (opts.user) headers["x-nexus-user"] = opts.user;
  const req = new NextRequest(`http://127.0.0.1:3002/api/files/${id}${opts.query ? `?${opts.query}` : ""}`, { headers });
  const res = await fileGET(req, { params: Promise.resolve({ id }) });
  return { status: res.status, headers: res.headers, bytes: Buffer.from(await res.arrayBuffer()) };
}

async function postMessage(body: unknown, user?: string) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (user) headers["x-nexus-user"] = user;
  const req = new NextRequest("http://127.0.0.1:3002/api/messages", { method: "POST", headers, body: JSON.stringify(body) });
  const res = await messagesPOST(req);
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

describe("file uploads", () => {
  beforeEach(() => {
    resetStore();
  });

  it("uploads a PNG to disk and serves it back with safe headers", async () => {
    const { status, data } = await upload([new File([PNG_1X1], "shot.png", { type: "image/png" })], { channelId: "general" });
    expect(status).toBe(201);
    const f = data.files![0];
    expect(f.name).toBe("shot.png");
    expect(f.type).toBe("image/png");
    expect(f.size).toBe(PNG_1X1.byteLength);
    expect(f.url).toMatch(/^\/api\/files\/f-[a-z0-9]+$/);
    expect(f.thumbUrl).toBeUndefined();

    const diskFile = path.join(process.env.NEXUS_DATA_DIR!, "uploads", `${f.id}.bin`);
    expect(fs.existsSync(diskFile)).toBe(true);
    expect(fs.readFileSync(diskFile).equals(PNG_1X1)).toBe(true);

    const got = await fetchFile(f.id);
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("image/png");
    expect(got.headers.get("x-content-type-options")).toBe("nosniff");
    expect(got.headers.get("content-disposition")).toContain("inline");
    expect(got.bytes.equals(PNG_1X1)).toBe(true);
  });

  it("stores a thumbnail for images and serves it with ?thumb=1", async () => {
    const { status, data } = await upload([new File([PNG_1X1], "wide.png", { type: "image/png" })], {
      channelId: "general",
      thumb: new File([JPEG_MAGIC], "thumb.jpg", { type: "image/jpeg" }),
    });
    expect(status).toBe(201);
    const f = data.files![0];
    expect(f.thumbUrl).toBe(`/api/files/${f.id}?thumb=1`);

    const thumb = await fetchFile(f.id, { query: "thumb=1" });
    expect(thumb.status).toBe(200);
    expect(thumb.headers.get("content-type")).toBe("image/jpeg");
    expect(thumb.bytes.equals(JPEG_MAGIC)).toBe(true);

    const full = await fetchFile(f.id);
    expect(full.headers.get("content-type")).toBe("image/png");
    expect(full.bytes.equals(PNG_1X1)).toBe(true);
  });

  it("serves non-media files as attachments", async () => {
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
    const { status, data } = await upload([new File([pdf], "notes.pdf", { type: "application/pdf" })], { channelId: "general" });
    expect(status).toBe(201);
    const got = await fetchFile(data.files![0].id);
    expect(got.headers.get("content-type")).toBe("application/pdf");
    expect(got.headers.get("content-disposition")).toContain("inline");

    const txt = await upload([new File([Buffer.from("hello world")], "log.txt", { type: "text/plain" })], { channelId: "general" });
    expect(txt.status).toBe(201);
    expect(txt.data.files![0].type).toBe("text/plain");

    const download = await fetchFile(txt.data.files![0].id, { query: "download=1" });
    expect(download.headers.get("content-disposition")).toContain("attachment");
  });

  it("rejects dangerous or mismatched files", async () => {
    const html = await upload([new File(["<script>alert(1)</script>"], "page.html", { type: "text/html" })]);
    expect(html.status).toBe(415);
    expect(html.data.error).toMatch(/not allowed/i);

    const svg = await upload([new File([Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")], "x.svg", { type: "image/svg+xml" })]);
    expect(svg.status).toBe(415);

    const exe = await upload([new File([Buffer.from("MZ")], "tool.exe", { type: "application/octet-stream" })]);
    expect(exe.status).toBe(415);

    const fakePng = await upload([new File(["not a real png"], "fake.png", { type: "image/png" })]);
    expect(fakePng.status).toBe(415);
    expect(fakePng.data.error).toMatch(/does not look like/i);

    const wrongType = await upload([new File([PNG_1X1], "pic.png", { type: "text/html" })]);
    expect(wrongType.status).toBe(415);

    const noExt = await upload([new File(["hi"], "README", { type: "text/plain" })]);
    expect(noExt.status).toBe(415);
  });

  it("enforces the 25 MB size limit and non-empty files", async () => {
    const big = new File([Buffer.alloc(MAX_UPLOAD_BYTES + 1)], "huge.png", { type: "image/png" });
    const res = await upload([big]);
    expect(res.status).toBe(413);
    expect(res.data.error).toMatch(/25 MB/);

    const empty = await upload([new File([], "empty.txt", { type: "text/plain" })]);
    expect(empty.status).toBe(400);
  });

  it("checks channel permissions for uploads and downloads", async () => {
    const denied = await upload([new File([PNG_1X1], "shot.png", { type: "image/png" })], { channelId: "mod-chat" }, "juno");
    expect(denied.status).toBe(403);

    const allowed = await upload([new File([PNG_1X1], "shot.png", { type: "image/png" })], { channelId: "general" }, "juno");
    expect(allowed.status).toBe(201);
    const got = await fetchFile(allowed.data.files![0].id, { user: "mira" });
    expect(got.status).toBe(200);

    const noChannel = await upload([new File([PNG_1X1], "shot.png", { type: "image/png" })], {}, "juno");
    expect(noChannel.status).toBe(201);
    const anyUser = await fetchFile(noChannel.data.files![0].id, { user: "me" });
    expect(anyUser.status).toBe(200);

    const missing = await fetchFile("f-doesnotexist");
    expect(missing.status).toBe(404);
    const badId = await fetchFile("../../store");
    expect(badId.status).toBe(404);
  });

  it("attaches uploaded files to messages and rejects inline data URLs", async () => {
    const up = await upload([new File([PNG_1X1], "shot.png", { type: "image/png" })], { channelId: "general" });
    const f = up.data.files![0];
    const sent = await postMessage({
      channelId: "general",
      text: "here is a shot",
      attachments: [{ id: f.id, name: f.name, size: f.size, type: f.type, url: f.url }],
    });
    expect(sent.status).toBe(201);
    const msg = sent.data.message as { attachments: Array<{ id: string; url: string; name: string }> };
    expect(msg.attachments).toHaveLength(1);
    expect(msg.attachments[0]).toMatchObject({ id: f.id, url: f.url, name: "shot.png" });

    const inline = await postMessage({
      channelId: "general",
      text: "old style",
      attachments: [{ name: "a.png", size: 10, type: "image/png", url: "data:image/png;base64,AAAA" }],
    });
    expect(inline.status).toBe(400);
    expect(String(inline.data.error)).toMatch(/uploaded first/i);
  });
});
