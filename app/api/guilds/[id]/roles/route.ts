import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createRole, listRoles } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    return json({ roles: listRoles(id) });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const data = await body(req);
    if (typeof data.name !== "string") return json({ error: "name required" }, 400);
    const role = createRole(id, {
      name: data.name,
      color: typeof data.color === "string" ? data.color : undefined,
      permissions: Array.isArray(data.permissions) ? data.permissions.map(String) : undefined,
      actorId: actorId(req),
    });
    return json({ role }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
