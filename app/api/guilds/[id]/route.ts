import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { deleteGuild, getStore, requireGuild, updateGuild } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const s = getStore();
    const guild = requireGuild(s, id);
    return json({
      guild,
      channels: s.channels.filter((c) => c.guildId === id),
      categories: s.categories.filter((c) => c.guildId === id),
      roles: s.roles.filter((r) => r.guildId === id),
      overwrites: s.overwrites.filter((o) => o.guildId === id),
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const guild = updateGuild(
      id,
      {
        name: typeof data.name === "string" ? data.name : undefined,
        icon: typeof data.icon === "string" ? data.icon : undefined,
        description: typeof data.description === "string" ? data.description : undefined,
        color: typeof data.color === "string" ? data.color : undefined,
        discoverable: typeof data.discoverable === "boolean" ? data.discoverable : undefined,
        tags: Array.isArray(data.tags) ? data.tags : undefined,
      },
      actorId(req),
    );
    return json({ guild });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    deleteGuild(id, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
