import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { getSettings, getStore, updateSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    return json({ settings: getSettings(getStore(), actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const actor = actorId(req);
    const data = await body(req);
    const settings = updateSettings(actor, data);
    return json({ settings });
  } catch (e) {
    return errorResponse(e);
  }
}
