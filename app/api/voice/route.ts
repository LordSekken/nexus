import { NextRequest } from "next/server";
import { actorId, body, errorResponse, json } from "@/lib/http";
import {
  channelParticipants,
  getAllVoiceState,
  getVisibleVoiceState,
  approveSpeaker,
  denySpeaker,
  joinVoice,
  leaveVoice,
  moveToAudience,
  raiseHand,
  setVoiceState,
  stageSpeakerQueue,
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

/** POST { action: "join", channelId } | { action: "leave" } | { action: "state", muted?, deafened?, screen?, camera? } | { action: "raiseHand", raised } | { action: "approveSpeaker" | "moveToAudience", channelId, userId } */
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
    if (action === "raiseHand") {
      const p = raiseHand(actor, !!data.raised);
      return json({ ok: true, me: p, voice: getVisibleVoiceState(actor) });
    }
    if (action === "approveSpeaker" || action === "moveToAudience" || action === "denySpeaker") {
      const channelId = String(data.channelId ?? "");
      const userId = String(data.userId ?? "");
      if (!channelId || !userId) return json({ error: "channelId and userId required" }, 400);
      const p =
        action === "approveSpeaker"
          ? approveSpeaker(channelId, userId, actor)
          : action === "denySpeaker"
            ? denySpeaker(channelId, userId, actor)
            : moveToAudience(channelId, userId, actor);
      return json({ ok: true, member: p, queue: stageSpeakerQueue(channelId), voice: getVisibleVoiceState(actor) });
    }
    return json({ error: "action must be join, leave, state, raiseHand, approveSpeaker, denySpeaker or moveToAudience" }, 400);
  } catch (e) {
    return errorResponse(e);
  }
}
