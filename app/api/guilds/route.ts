import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createGuild, getStore, listGuildsFor } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return json({ guilds: listGuildsFor(actorId(req)) });
}

export async function POST(req: NextRequest) {
  try {
    const actor = actorId(req);
    const data = await body(req);
    if (typeof data.name !== "string") return json({ error: "name required" }, 400);
    const guild = createGuild({
      name: data.name,
      ownerId: actor,
      icon: typeof data.icon === "string" ? data.icon : undefined,
      color: typeof data.color === "string" ? data.color : undefined,
      template: typeof data.template === "string" ? data.template : undefined,
    });
    return json({ guild, store: undefined, channels: getStore().channels.filter((c) => c.guildId === guild.id) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
