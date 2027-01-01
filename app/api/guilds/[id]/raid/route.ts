import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { getRaidSettings, getStore, requireGuild, requireGuildPerm, setRaidSettings } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const s = getStore();
    return json({ raid: getRaidSettings(s, requireGuild(s, id)) });
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT { holdJoins?, minAccountAgeDays?, inviteJoinLimit?, inviteJoinWindowMinutes? } (Manage Server) */
export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const actor = actorId(req);
    requireGuildPerm(getStore(), id, actor, "MANAGE_GUILD");
    const data = await body(req);
    return json({
      raid: setRaidSettings(
        id,
        {
          holdJoins: typeof data.holdJoins === "boolean" ? data.holdJoins : undefined,
          minAccountAgeDays: data.minAccountAgeDays === undefined ? undefined : Number(data.minAccountAgeDays),
          inviteJoinLimit: data.inviteJoinLimit === undefined ? undefined : Number(data.inviteJoinLimit),
          inviteJoinWindowMinutes: data.inviteJoinWindowMinutes === undefined ? undefined : Number(data.inviteJoinWindowMinutes),
        },
        actor,
      ),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
