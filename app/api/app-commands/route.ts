import { NextRequest } from "next/server";
import { actorId, body, errorResponse, isBotRequest, json } from "@/lib/http";
import { deleteAppCommand, listAppCommands, registerAppCommand } from "@/lib/store";

export const dynamic = "force-dynamic";

/** GET ?guildId=... - bot slash commands available in that server. */
export async function GET(req: NextRequest) {
  try {
    const guildId = req.nextUrl.searchParams.get("guildId");
    return json({ commands: listAppCommands(guildId) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST (bot token) { name, description, guildId?, options? } - register or replace a slash command. */
export async function POST(req: NextRequest) {
  try {
    if (!isBotRequest(req)) return json({ error: "Bot token required" }, 401);
    const data = await body(req);
    const command = registerAppCommand(
      { name: data.name, description: data.description, guildId: data.guildId, options: data.options },
      actorId(req),
    );
    return json({ command }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}

/** DELETE ?name=...&guildId=... (bot token) - remove a slash command. */
export async function DELETE(req: NextRequest) {
  try {
    if (!isBotRequest(req)) return json({ error: "Bot token required" }, 401);
    const name = req.nextUrl.searchParams.get("name");
    const guildId = req.nextUrl.searchParams.get("guildId") || null;
    if (!name) return json({ error: "name required" }, 400);
    deleteAppCommand(name, guildId, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
