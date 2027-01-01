import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { acceptScreening, getStore, requireGuild, setScreening } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    return json(acceptScreening(id, actorId(req)));
  } catch (e) {
    return errorResponse(e);
  }
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    return json({ screening: setScreening(id, { enabled: typeof data.enabled === "boolean" ? data.enabled : undefined, rules: data.rules }, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const guild = requireGuild(getStore(), id);
    return json({ screening: guild.screening ?? { enabled: false, rules: [] } });
  } catch (e) {
    return errorResponse(e);
  }
}
