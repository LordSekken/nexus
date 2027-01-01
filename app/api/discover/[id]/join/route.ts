import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { joinDiscoverable } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const result = joinDiscoverable(id, actorId(req));
    return json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
