import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createEmoji, createSticker, deleteEmoji, deleteSticker, getStore } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    return json({
      emojis: getStore().emojis.filter((e) => e.guildId === id),
      stickers: getStore().stickers.filter((e) => e.guildId === id),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const kind = data.kind === "sticker" ? "sticker" : "emoji";
    if (kind === "sticker") {
      if (typeof data.name !== "string" || typeof data.emoji !== "string") return json({ error: "name and emoji required" }, 400);
      return json({ sticker: createSticker(id, { name: data.name, emoji: data.emoji, description: typeof data.description === "string" ? data.description : "" }, actorId(req)) }, 201);
    }
    if (typeof data.name !== "string") return json({ error: "name required" }, 400);
    const emoji = typeof data.emoji === "string" ? data.emoji : "";
    const url = typeof data.url === "string" ? data.url : undefined;
    if (!emoji.trim() && !url) return json({ error: "name and emoji character or uploaded image required" }, 400);
    return json({ emoji: createEmoji(id, { name: data.name, emoji, url }, actorId(req)) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (typeof data.id !== "string") return json({ error: "id required" }, 400);
    if (data.kind === "sticker") deleteSticker(data.id, id, actorId(req));
    else deleteEmoji(data.id, id, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
