import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { guildMembers, isGuildMember, getStore } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    if (!isGuildMember(getStore(), id, actor)) return json({ error: "Not a member of this server" }, 403);
    return json({ members: guildMembers(id) });
  } catch (e) {
    return errorResponse(e);
  }
}
