import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { POST as filesPOST } from "@/app/api/files/route";
import { POST as emojisPOST, DELETE as emojisDELETE } from "@/app/api/guilds/[id]/emojis/route";
import { GET as settingsGET, PATCH as settingsPATCH } from "@/app/api/settings/route";
import { GET as auditGET } from "@/app/api/guilds/[id]/audit-log/route";
import { GET as voiceGET, POST as voicePOST } from "@/app/api/voice/route";
import { POST as channelPOST } from "@/app/api/channels/route";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(handler: Handler, path: string, options: { method?: string; body?: unknown; user?: string; params?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data } as { status: number; data: any };
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");

async function upload(bytes: Buffer, name: string, type: string, user = "me") {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)], { type }), name);
  const req = new NextRequest("http://127.0.0.1:3002/api/files", {
    method: "POST",
    headers: { "x-nexus-user": user },
    body: form,
  });
  const res = await filesPOST(req);
  const data = await res.json();
  return { status: res.status, data } as { status: number; data: any };
}

describe("Batch 13: emoji uploads, notification sound settings, audit log, voice state", () => {
  beforeEach(() => {
    resetStore();
  });

  it("creates a custom emoji from an uploaded image and renders its :name: in the store", async () => {
    const up = await upload(PNG, "hype.png", "image/png");
    expect(up.status).toBe(201);
    const url = up.data.file.url as string;
    const created = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", {
      body: { kind: "emoji", name: "Hype!", url },
      params: { id: "g-nexus" },
      user: "me",
    });
    expect(created.status).toBe(201);
    expect(created.data.emoji.name).toBe("hype");
    expect(created.data.emoji.url).toBe(url);
    expect(created.data.emoji.emoji).toBe(":hype:");
    const boot = getStore().emojis.find((e) => e.id === created.data.emoji.id);
    expect(boot?.url).toBe(url);
    // the image file exists in the uploads folder
    const { readUploadMeta, uploadIdFromUrl } = await import("@/lib/uploads");
    expect(readUploadMeta(uploadIdFromUrl(url)!)).toBeTruthy();
  });

  it("validates emoji uploads: duplicate name, non-image file, missing image, bad url, permission", async () => {
    const up = await upload(PNG, "wave.png", "image/png");
    const url = up.data.file.url as string;
    const first = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", { body: { name: "wave", url }, params: { id: "g-nexus" }, user: "me" });
    expect(first.status).toBe(201);
    const dup = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", { body: { name: "wave", url }, params: { id: "g-nexus" }, user: "me" });
    expect(dup.status).toBe(409);

    const txt = await upload(Buffer.from("hello world"), "note.txt", "text/plain");
    expect(txt.status).toBe(201);
    const notImage = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", { body: { name: "note", url: txt.data.file.url }, params: { id: "g-nexus" }, user: "me" });
    expect(notImage.status).toBe(400);

    const badUrl = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", { body: { name: "fake", url: "https://example.com/x.png" }, params: { id: "g-nexus" }, user: "me" });
    expect(badUrl.status).toBe(400);
    const missing = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", { body: { name: "missing" }, params: { id: "g-nexus" }, user: "me" });
    expect(missing.status).toBe(400);
    const short = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", { body: { name: "x", emoji: "*" }, params: { id: "g-nexus" }, user: "me" });
    expect(short.status).toBe(400);
    // juno has no MANAGE_EMOJIS
    const denied = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", { body: { name: "nope", url }, params: { id: "g-nexus" }, user: "juno" });
    expect(denied.status).toBe(403);
    // unicode emoji still works
    const uni = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", { body: { name: "party", emoji: "🎉" }, params: { id: "g-nexus" }, user: "me" });
    expect(uni.status).toBe(201);
    expect(uni.data.emoji.emoji).toBe("🎉");
  });

  it("writes audit entries for emoji create/delete and shows the audit log to moderators only", async () => {
    const up = await upload(PNG, "cat.png", "image/png");
    const created = await call(emojisPOST as unknown as Handler, "/api/guilds/g-nexus/emojis", { body: { name: "cat", url: up.data.file.url }, params: { id: "g-nexus" }, user: "me" });
    const del = await call(emojisDELETE as unknown as Handler, "/api/guilds/g-nexus/emojis", { method: "DELETE", body: { id: created.data.emoji.id, kind: "emoji" }, params: { id: "g-nexus" }, user: "me" });
    expect(del.status).toBe(200);
    expect(getStore().emojis.some((e) => e.name === "cat")).toBe(false);
    const actions = getStore().auditLog.filter((a) => a.guildId === "g-nexus").map((a) => a.action);
    expect(actions).toContain("EMOJI_CREATE");
    expect(actions).toContain("EMOJI_DELETE");

    // audit log API: me (owner) sees entries; juno without VIEW_AUDIT_LOG gets 403
    const list = await call(auditGET as unknown as Handler, "/api/guilds/g-nexus/audit-log", { method: "GET", params: { id: "g-nexus" }, user: "me" });
    expect(list.status).toBe(200);
    expect(list.data.entries.length).toBeGreaterThan(0);
    expect(list.data.entries[0]).toHaveProperty("action");
    expect(list.data.entries[0]).toHaveProperty("ts");
    const denied = await call(auditGET as unknown as Handler, "/api/guilds/g-nexus/audit-log", { method: "GET", params: { id: "g-nexus" }, user: "juno" });
    expect(denied.status).toBe(403);

    // a channel create also shows up at the top of the audit log screen data
    await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId: "g-nexus", name: "audit-test", type: "text" }, user: "me" });
    const after = await call(auditGET as unknown as Handler, "/api/guilds/g-nexus/audit-log", { method: "GET", params: { id: "g-nexus" }, user: "me" });
    expect(after.data.entries.some((e: { action: string; target: string }) => e.action === "CHANNEL_CREATE" && e.target === "#audit-test")).toBe(true);
  });

  it("saves the notification tone and volume in user settings", async () => {
    const before = await call(settingsGET as unknown as Handler, "/api/settings", { method: "GET", user: "juno" });
    expect(before.data.settings.notifications.sound).toBe("chime");
    expect(before.data.settings.notifications.soundVolume).toBe(70);
    const res = await call(settingsPATCH as unknown as Handler, "/api/settings", {
      method: "PATCH",
      body: { notifications: { sound: "bell", soundVolume: 35 } },
      user: "juno",
    });
    expect(res.status).toBe(200);
    expect(res.data.settings.notifications.sound).toBe("bell");
    expect(res.data.settings.notifications.soundVolume).toBe(35);
    // other notification fields are kept
    expect(res.data.settings.notifications.desktop).toBe(before.data.settings.notifications.desktop);
    // another user is not changed
    const kai = await call(settingsGET as unknown as Handler, "/api/settings", { method: "GET", user: "kai" });
    expect(kai.data.settings.notifications.sound).toBe("chime");
  });

  it("keeps deafen state in the voice room and per-user state is separate", async () => {
    const a = await call(voicePOST as unknown as Handler, "/api/voice", { body: { action: "join", channelId: "voice-lounge" }, user: "me" });
    expect(a.status).toBe(200);
    const d = await call(voicePOST as unknown as Handler, "/api/voice", { body: { action: "state", deafened: true }, user: "me" });
    expect(d.status).toBe(200);
    expect(d.data.me.deafened).toBe(true);
    expect(d.data.participants.find((p: { userId: string }) => p.userId === "me").deafened).toBe(true);
    const other = await call(voicePOST as unknown as Handler, "/api/voice", { body: { action: "join", channelId: "voice-lounge" }, user: "kai" });
    expect(other.data.participants.find((p: { userId: string }) => p.userId === "me").deafened).toBe(true);
    expect(other.data.participants.find((p: { userId: string }) => p.userId === "kai").deafened).toBe(false);
    await call(voicePOST as unknown as Handler, "/api/voice", { body: { action: "state", deafened: false }, user: "me" });
    const after = await call(voiceGET as unknown as Handler, "/api/voice", { method: "GET", user: "me" });
    expect(after.data.me.deafened).toBe(false);
  });
});
