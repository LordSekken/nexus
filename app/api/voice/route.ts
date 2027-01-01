import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import {
  channelParticipants,
  getAllVoiceState,
  getVisibleVoiceState,
  joinVoice,
  leaveVoice,
  setVoiceState,
} from "@/lib/voice";

export const dynamic = "force-dynamic";

/** Voice room state. GET returns the rooms the caller can see plus their own room. */
export async function GET(req: NextRequest) {
  try {
    const actor = actorId(req);
    const voice = getVisibleVoiceState(actor);
    const me = Object.values(getAllVoiceState())
      .flat()
      .find((p) => p.userId === actor) ?? null;
    return json({ voice, me });
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST { action: "join", channelId } | { action: "leave" } | { action: "state", muted?, deafened?, screen?, camera? } */
export async function POST(req: NextRequest) {
  try {
    const actor = actorId(req);
    const data = await body(req);
    const action = String(data.action ?? "");
    if (action === "join") {
      const channelId = String(data.channelId ?? "");
      if (!channelId) return json({ error: "channelId required" }, 400);
      const participants = joinVoice(channelId, actor);
      return json({ ok: true, channelId, participants, voice: getVisibleVoiceState(actor) });
    }
    if (action === "leave") {
      const left = leaveVoice(actor);
      return json({ ok: true, left: left?.channelId ?? null, voice: getVisibleVoiceState(actor) });
    }
    if (action === "state") {
      const p = setVoiceState(actor, {
        muted: typeof data.muted === "boolean" ? data.muted : undefined,
        deafened: typeof data.deafened === "boolean" ? data.deafened : undefined,
        screen: typeof data.screen === "boolean" ? data.screen : undefined,
        camera: typeof data.camera === "boolean" ? data.camera : undefined,
      });
      return json({ ok: true, me: p, participants: channelParticipants(p.channelId), voice: getVisibleVoiceState(actor) });
    }
    return json({ error: "action must be join, leave or state" }, 400);
  } catch (e) {
    return errorResponse(e);
  }
}
