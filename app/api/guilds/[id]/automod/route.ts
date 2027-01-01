import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { getAutoMod, getStore, requireGuildPerm, setAutoMod } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    requireGuildPerm(getStore(), id, actorId(req), "MANAGE_GUILD");
    return json({ automod: getAutoMod(getStore(), id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    const automod = setAutoMod(id, data, actorId(req));
    return json({ automod });
  } catch (e) {
    return errorResponse(e);
  }
}
