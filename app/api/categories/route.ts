import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { createCategory, getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return json({ categories: getStore().categories });
}

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.guildId !== "string" || typeof data.name !== "string") {
      return json({ error: "guildId and name required" }, 400);
    }
    return json({ category: createCategory(data.guildId, data.name, actorId(req)) }, 201);
  } catch (e) {
    return errorResponse(e);
  }
}
