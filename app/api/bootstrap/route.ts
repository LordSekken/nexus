import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { getBootstrap } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    return json(getBootstrap(actorId(req)));
  } catch (e) {
    return errorResponse(e);
  }
}
