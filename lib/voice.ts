import { publish } from "./events";
import { ApiError, getStore, canAccessChannel, guildPermission, requireChannel } from "./store";

export type VoiceParticipant = {
  userId: string;
  channelId: string;
  muted: boolean;
  deafened: boolean;
  screen: boolean;
  camera: boolean;
  joinedAt: string;
  /** Stage channels: speaker can talk, audience listens. Voice channels: everyone is a speaker. */
  role?: "speaker" | "audience";
  /** Stage audience: raised hand to ask to speak. */
  handRaised?: boolean;
  /** When the hand was raised (request-to-speak queue order). */
  requestedAt?: string;
};

type VoiceState = Map<string, Map<string, VoiceParticipant>>;

const g = globalThis as unknown as { __nexusVoice?: VoiceState };

function rooms(): VoiceState {
  g.__nexusVoice ??= new Map();
  return g.__nexusVoice;
}

export function resetVoice(): void {
  g.__nexusVoice = new Map();
}

export function channelParticipants(channelId: string): VoiceParticipant[] {
  const room = rooms().get(channelId);
  if (!room) return [];
  return [...room.values()].sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
}

export function getUserVoice(userId: string): VoiceParticipant | null {
  for (const room of rooms().values()) {
    const p = room.get(userId);
    if (p) return p;
  }
  return null;
}

/** All voice rooms as a plain object: channelId -> participants (no secrets). */
export function getAllVoiceState(): Record<string, VoiceParticipant[]> {
  const out: Record<string, VoiceParticipant[]> = {};
  for (const channelId of rooms().keys()) {
    const list = channelParticipants(channelId);
    if (list.length > 0) out[channelId] = list;
  }
  return out;
}

/** Voice rooms the actor is allowed to see. */
export function getVisibleVoiceState(actorId: string): Record<string, VoiceParticipant[]> {
  const s = getStore();
  const out: Record<string, VoiceParticipant[]> = {};
  for (const [channelId, list] of Object.entries(getAllVoiceState())) {
    if (list.length === 0) continue;
    if (canAccessChannel(s, actorId, channelId)) out[channelId] = list;
  }
  return out;
}

function publishState(channelId: string): void {
  const s = getStore();
  const ch = s.channels.find((c) => c.id === channelId);
  publish({
    type: "voice.state",
    guildId: ch?.guildId ?? null,
    channelId,
    data: { channelId, participants: channelParticipants(channelId) },
  });
}

export function joinVoice(channelId: string, userId: string): VoiceParticipant[] {
  const s = getStore();
  const ch = requireChannel(s, channelId);
  if (ch.type !== "voice" && ch.type !== "stage") throw new ApiError(400, "This channel is not a voice or stage channel");
  if (!ch.guildId) throw new ApiError(400, "Voice is only available in server channels");
  if (!canAccessChannel(s, userId, channelId)) throw new ApiError(403, "You cannot view this channel");
  if (!s.members.some((m) => m.id === userId)) throw new ApiError(404, "Member not found");

  // Leave any other room first.
  const current = getUserVoice(userId);
  if (current && current.channelId !== channelId) {
    leaveVoice(userId);
  }
  const room = rooms().get(channelId) ?? new Map<string, VoiceParticipant>();
  rooms().set(channelId, room);
  const existing = room.get(userId);
  if (!existing) {
    const isStage = ch.type === "stage";
    // On a stage the first person becomes the speaker; everyone else joins the audience.
    const hasSpeaker = [...room.values()].some((p) => (p.role ?? "speaker") === "speaker");
    const audience = isStage && hasSpeaker;
    room.set(userId, {
      userId,
      channelId,
      // Listeners join with the microphone off; the server keeps it off until they are a speaker.
      muted: audience,
      deafened: false,
      screen: false,
      camera: false,
      joinedAt: new Date().toISOString(),
      role: audience ? "audience" : "speaker",
      handRaised: false,
    });
    publishState(channelId);
  }
  return channelParticipants(channelId);
}

export function leaveVoice(userId: string): { channelId: string } | null {
  for (const [channelId, room] of rooms().entries()) {
    if (room.delete(userId)) {
      if (room.size === 0) rooms().delete(channelId);
      publishState(channelId);
      return { channelId };
    }
  }
  return null;
}

function requireStage(s: ReturnType<typeof getStore>, channelId: string) {
  const ch = requireChannel(s, channelId);
  if (ch.type !== "stage") throw new ApiError(400, "This channel is not a stage channel");
  return ch;
}

/** Can this member moderate a stage (Move Members or Manage Channels)? */
function canModerateStage(s: ReturnType<typeof getStore>, guildId: string | null, userId: string): boolean {
  if (!guildId) return false;
  return guildPermission(s, guildId, userId, "MOVE_MEMBERS") || guildPermission(s, guildId, userId, "MANAGE_CHANNELS");
}

/** Stage audience: raise or lower your hand to join the request-to-speak queue. */
export function raiseHand(userId: string, raised: boolean): VoiceParticipant {
  const s = getStore();
  const p = getUserVoice(userId);
  if (!p) throw new ApiError(400, "You are not in a stage channel");
  requireStage(s, p.channelId);
  if ((p.role ?? "speaker") !== "audience") throw new ApiError(400, "Only the audience can raise a hand");
  p.handRaised = raised;
  p.requestedAt = raised ? new Date().toISOString() : undefined;
  publishState(p.channelId);
  return p;
}

/** The request-to-speak queue of a stage, in the order hands were raised. */
export function stageSpeakerQueue(channelId: string): VoiceParticipant[] {
  return channelParticipants(channelId)
    .filter((p) => (p.role ?? "speaker") === "audience" && p.handRaised)
    .sort((a, b) => (a.requestedAt ?? "").localeCompare(b.requestedAt ?? ""));
}

/** A speaker or a moderator invites someone from the audience onto the stage. */
export function approveSpeaker(channelId: string, targetId: string, actorId: string): VoiceParticipant {
  const s = getStore();
  const ch = requireStage(s, channelId);
  const actor = getUserVoice(actorId);
  const actorIsSpeaker = !!actor && actor.channelId === channelId && (actor.role ?? "speaker") === "speaker";
  const moderator = canModerateStage(s, ch.guildId, actorId);
  if (!actorIsSpeaker && !moderator) throw new ApiError(403, "Only a speaker or a member with Move Members can invite someone to speak");
  const room = rooms().get(channelId);
  const target = room?.get(targetId);
  if (!target) throw new ApiError(400, "That member is not in this stage");
  target.role = "speaker";
  target.handRaised = false;
  target.requestedAt = undefined;
  // The server turns the microphone on only when the member becomes a speaker.
  target.muted = false;
  publishState(channelId);
  return target;
}

/** A speaker or a member with Move Members denies a raised hand: the request leaves the queue. */
export function denySpeaker(channelId: string, targetId: string, actorId: string): VoiceParticipant {
  const s = getStore();
  const ch = requireStage(s, channelId);
  const actor = getUserVoice(actorId);
  const actorIsSpeaker = !!actor && actor.channelId === channelId && (actor.role ?? "speaker") === "speaker";
  if (!actorIsSpeaker && !canModerateStage(s, ch.guildId, actorId)) {
    throw new ApiError(403, "Only a speaker or a member with Move Members can deny a request to speak");
  }
  const target = rooms().get(channelId)?.get(targetId);
  if (!target) throw new ApiError(400, "That member is not in this stage");
  if ((target.role ?? "speaker") === "speaker") throw new ApiError(400, "That member is already a speaker");
  if (!target.handRaised) throw new ApiError(400, "That member has not raised a hand");
  target.handRaised = false;
  target.requestedAt = undefined;
  publishState(channelId);
  return target;
}

/** Move a speaker back to the audience (moderator), or step down yourself. */
export function moveToAudience(channelId: string, targetId: string, actorId: string): VoiceParticipant {
  const s = getStore();
  const ch = requireStage(s, channelId);
  const moderator = canModerateStage(s, ch.guildId, actorId);
  if (actorId !== targetId && !moderator) throw new ApiError(403, "Only a member with Move Members can move another speaker");
  const target = rooms().get(channelId)?.get(targetId);
  if (!target) throw new ApiError(400, "That member is not in this stage");
  target.role = "audience";
  target.handRaised = false;
  target.requestedAt = undefined;
  // Back in the audience: the microphone goes off and the server keeps it off.
  target.muted = true;
  publishState(channelId);
  return target;
}

export function setVoiceState(
  userId: string,
  patch: { muted?: boolean; deafened?: boolean; screen?: boolean; camera?: boolean },
): VoiceParticipant {
  const s = getStore();
  const p = getUserVoice(userId);
  if (!p) throw new ApiError(400, "You are not in a voice channel");
  // Stage listen-only enforcement: an audience member cannot turn on mic, camera or screen share
  // unless a speaker invited them up, or they have Move Members (or Manage Channels).
  if (typeof patch.muted === "boolean" && patch.muted === false || patch.camera === true || patch.screen === true) {
    const ch = s.channels.find((c) => c.id === p.channelId);
    if (ch?.type === "stage" && (p.role ?? "speaker") === "audience" && !canModerateStage(s, ch.guildId, userId)) {
      throw new ApiError(403, "You are in the audience. You cannot speak or share until a speaker invites you to speak.");
    }
  }
  if (typeof patch.muted === "boolean") p.muted = patch.muted;
  if (typeof patch.deafened === "boolean") p.deafened = patch.deafened;
  if (typeof patch.screen === "boolean") p.screen = patch.screen;
  if (typeof patch.camera === "boolean") p.camera = patch.camera;
  publishState(p.channelId);
  return p;
}

/** Relay a WebRTC signal (offer, answer or ICE candidate) to one other member in the same room. */
export function relayVoiceSignal(
  from: string,
  channelId: string,
  to: string,
  signal: unknown,
): void {
  const s = getStore();
  requireChannel(s, channelId);
  const fromP = getUserVoice(from);
  if (!fromP || fromP.channelId !== channelId) throw new ApiError(403, "Join the voice channel first");
  const toP = getUserVoice(to);
  if (!toP || toP.channelId !== channelId) throw new ApiError(400, "That member is not in this voice channel");
  if (to === from) throw new ApiError(400, "Cannot signal yourself");
  if (!signal || typeof signal !== "object") throw new ApiError(400, "signal object is required");
  const rec = signal as Record<string, unknown>;
  const type = String(rec.type ?? "");
  if (!["offer", "answer", "ice"].includes(type)) throw new ApiError(400, "signal.type must be offer, answer or ice");
  const clean: Record<string, unknown> = { type };
  if (type === "ice") {
    const cand = rec.candidate as Record<string, unknown> | undefined;
    if (cand && typeof cand === "object") {
      clean.candidate = {
        candidate: String(cand.candidate ?? "").slice(0, 2000),
        sdpMid: cand.sdpMid == null ? null : String(cand.sdpMid).slice(0, 40),
        sdpMLineIndex: typeof cand.sdpMLineIndex === "number" ? cand.sdpMLineIndex : null,
        usernameFragment: cand.usernameFragment == null ? null : String(cand.usernameFragment).slice(0, 80),
      };
    } else {
      clean.candidate = null;
    }
  } else {
    const sdp = String(rec.sdp ?? "");
    if (!sdp) throw new ApiError(400, "signal.sdp is required");
    if (sdp.length > 64_000) throw new ApiError(413, "signal.sdp is too large");
    clean.sdp = sdp;
  }
  publish({
    type: "voice.signal",
    to: [to],
    data: { from, channelId, signal: clean },
  });
}
