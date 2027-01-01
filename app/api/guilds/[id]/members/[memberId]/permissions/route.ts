import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { getMemberPermissions, setMemberPermission } from "@/lib/store";

type Ctx = { params: Promise<{ id: string; memberId: string }> };

/** GET - every permission of one member: role-inherited, allow, deny and effective. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id, memberId } = await params;
    return json(getMemberPermissions(id, memberId, actorId(req)));
  } catch (e) {
    return errorResponse(e);
  }
}

/** PUT { perm, state: "allow" | "deny" | "inherit" } - change one permission for one member (Manage Roles). */
export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const { id, memberId } = await params;
    const data = await body(req);
    if (typeof data.perm !== "string" || (data.state !== "allow" && data.state !== "deny" && data.state !== "inherit")) {
      return json({ error: "perm and state (allow|deny|inherit) required" }, 400);
    }
    return json(setMemberPermission(id, memberId, data.perm, data.state, actorId(req)));
  } catch (e) {
    return errorResponse(e);
  }
}
