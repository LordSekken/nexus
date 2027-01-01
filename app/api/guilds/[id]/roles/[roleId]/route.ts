import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { deleteRole, updateRole } from "@/lib/store";

type Ctx = { params: Promise<{ id: string; roleId: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { roleId } = await params;
    const data = await body(req);
    const role = updateRole(
      roleId,
      {
        name: typeof data.name === "string" ? data.name : undefined,
        color: typeof data.color === "string" ? data.color : undefined,
        hoist: typeof data.hoist === "boolean" ? data.hoist : undefined,
        mentionable: typeof data.mentionable === "boolean" ? data.mentionable : undefined,
        permissions: Array.isArray(data.permissions) ? data.permissions.map(String) : undefined,
      },
      actorId(req),
    );
    return json({ role });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { roleId } = await params;
    deleteRole(roleId, actorId(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
