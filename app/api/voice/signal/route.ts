import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import { relayVoiceSignal } from "@/lib/voice";

export const dynamic = "force-dynamic";

/**
 * WebRTC signalling relay. POST { channelId, to, signal } where signal is
 * { type: "offer" | "answer", sdp } or { type: "ice", candidate }.
 * The signal is pushed to the target over the SSE stream as a voice.signal event.
 */
export async function POST(req: NextRequest) {
  try {
    const actor = actorId(req);
    const data = await body(req);
    const channelId = String(data.channelId ?? "");
    const to = String(data.to ?? "");
    if (!channelId || !to) return json({ error: "channelId and to are required" }, 400);
    relayVoiceSignal(actor, channelId, to, data.signal);
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
