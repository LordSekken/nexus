import { NextRequest } from "next/server";
import { errorResponse, json } from "@/lib/http";
import { autocompleteAppCommand } from "@/lib/store";

/** GET ?name=echo&option=text&query=he&guildId=g-nexus - choices for one command option. */
export async function GET(req: NextRequest) {
  try {
    const p = req.nextUrl.searchParams;
    const name = p.get("name") ?? "";
    const option = p.get("option") ?? "";
    if (!name || !option) return json({ error: "name and option required" }, 400);
    return json({ choices: autocompleteAppCommand(p.get("guildId"), name, option, p.get("query") ?? "") });
  } catch (e) {
    return errorResponse(e);
  }
}
