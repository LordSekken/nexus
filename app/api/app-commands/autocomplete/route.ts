import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { autocompleteAppCommand } from "@/lib/store";

/** GET ?name=echo&option=text&query=he&guildId=g-nexus&subcommand=manage%20show - choices for one command argument.
 * Fixed choices are filtered here; options with autocomplete ask the bot (autocomplete.create) and wait for its answer. */
export async function GET(req: NextRequest) {
  try {
    const p = req.nextUrl.searchParams;
    const name = p.get("name") ?? "";
    const option = p.get("option") ?? "";
    if (!name || !option) return json({ error: "name and option required" }, 400);
    const actor = actorId(req);
    const choices = await autocompleteAppCommand(
      p.get("guildId"),
      name,
      option,
      p.get("query") ?? "",
      p.get("subcommand") ?? "",
      actor,
      p.get("channelId"),
    );
    return json({ choices });
  } catch (e) {
    return errorResponse(e);
  }
}
