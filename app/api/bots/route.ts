import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createBot, deleteBot, getStore, rotateBotToken } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = actorId(req);
    return json({ bots: getStore().bots.filter((b) => b.ownerId === actor) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.name !== "string" || !data.name.trim()) return json({ error: "name required" }, 400);
    const bot = createBot({ name: data.name, ownerId: actorId(req), guildId: typeof data.guildId === "string" ? data.guildId : undefined });
    return json({ bot }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.id !== "string") return json({ error: "id required" }, 400);
    return json({ bot: rotateBotToken(data.id, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return json({ error: "id required" }, 400);
    deleteBot(id, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
