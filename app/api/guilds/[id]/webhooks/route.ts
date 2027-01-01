import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createWebhook, getStore } from "@/lib/store";
import { reqGuildPerm } from "../bans/helpers";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    reqGuildPerm(id, actorId(req), "MANAGE_WEBHOOKS");
    return json({ webhooks: getStore().webhooks.filter((w) => w.guildId === id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (typeof data.channelId !== "string" || typeof data.name !== "string") {
      return json({ error: "channelId and name required" }, 400);
    }
    const webhook = createWebhook(id, data.channelId, data.name, actorId(req));
    return json({ webhook }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
