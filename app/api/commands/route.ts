import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createCommand, getStore, listCommands } from "@/lib/store";

export async function GET(req: NextRequest) {
  try {
    const guildId = req.nextUrl.searchParams.get("guildId");
    return json({ commands: listCommands(guildId) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.guildId !== "string" || typeof data.name !== "string" || typeof data.response !== "string") {
      return json({ error: "guildId, name and response required" }, 400);
    }
    const command = createCommand(
      data.guildId,
      { name: data.name, description: typeof data.description === "string" ? data.description : "", response: data.response },
      actorId(req),
    );
    return json({ command }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return json({ error: "id required" }, 400);
    const { deleteCommand } = await import("@/lib/store");
    deleteCommand(id, actorId(req));
    return json({ ok: true, count: getStore().commands.length });
  } catch (e) {
    return errorResponse(e);
  }
}
