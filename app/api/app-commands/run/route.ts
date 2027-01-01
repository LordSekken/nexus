import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { runAppCommand } from "@/lib/store";

/** POST { channelId, name, args? } - a member runs a bot slash command. The bot gets an interaction.create event. */
export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.channelId !== "string" || typeof data.name !== "string") return json({ error: "channelId and name required" }, 400);
    const args = {
      raw: typeof data.args === "string" ? data.args : "",
      options: data.options && typeof data.options === "object" ? (data.options as Record<string, unknown>) : undefined,
      subcommand: typeof data.subcommand === "string" ? data.subcommand : undefined,
    };
    return json(runAppCommand(data.channelId, data.name, args, actorId(req)), 201);
  } catch (e) {
    return errorResponse(e);
  }
}
