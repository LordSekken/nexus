import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createInteraction } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    const interaction = createInteraction(
      {
        messageId: typeof data.messageId === "string" ? data.messageId : undefined,
        customId: typeof data.customId === "string" ? data.customId : undefined,
        values: data.values && typeof data.values === "object" ? (data.values as Record<string, string>) : undefined,
        modal: data.type === "modal_submit",
      },
      actorId(req),
    );
    return json({ interaction }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
