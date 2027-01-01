import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { runCommand } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const data = await body(req);
    if (typeof data.name !== "string" || typeof data.channelId !== "string") {
      return json({ error: "name and channelId required" }, 400);
    }
    const result = runCommand(data.name, typeof data.args === "string" ? data.args : "", data.channelId, actorId(req));
    return json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
