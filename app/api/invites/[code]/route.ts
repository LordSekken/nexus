import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { acceptInvite, deleteInvite, resolveInvite } from "@/lib/store";

type Ctx = { params: Promise<{ code: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const { code } = await params;
    const { invite, guild, channel } = resolveInvite(code);
    return json({ invite, guild: { id: guild.id, name: guild.name, icon: guild.icon, color: guild.color }, channel: { id: channel.id, name: channel.name } });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { code } = await params;
    const result = acceptInvite(code, actorId(req));
    return json({ guild: result.guild, channel: result.channel });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { code } = await params;
    const guildId = req.nextUrl.searchParams.get("guildId");
    if (!guildId) return json({ error: "guildId required" }, 400);
    deleteInvite(code, guildId, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
