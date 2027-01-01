import { NextRequest } from "next/server";
import { body, errorResponse, json } from "@/lib/http";
import { executeWebhook, viewMessage } from "@/lib/store";

type Ctx = { params: Promise<{ id: string; token: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id, token } = await params;
    const data = await body(req);
    const msg = executeWebhook(id, token, {
      content: typeof data.content === "string" ? data.content : typeof data.text === "string" ? data.text : "",
      username: typeof data.username === "string" ? data.username : undefined,
      embeds: Array.isArray(data.embeds) ? (data.embeds as never) : undefined,
    });
    return json({ message: viewMessage(msg, "me") }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
