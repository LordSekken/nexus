import { NextRequest } from "next/server";
import { actorId, errorResponse, json } from "@/lib/http";
import { joinThread } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    return json({ thread: joinThread(id, actorId(req)) });
  } catch (e) {
    return errorResponse(e);
  }
}
