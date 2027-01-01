/**
 * In-process pub/sub for live events. The SSE route (/api/events) subscribes
 * each connected client or bot, and store mutations publish here.
 *
 * Events are scoped:
 *  - `to`: deliver only to these member ids (notifications, voice signals, DMs-by-user)
 *  - `channelId`: deliver only to actors who can access that channel (SSE route checks)
 *  - `guildId`: deliver only to members of that guild (SSE route checks)
 */
export type NexusEvent = {
  type: string;
  ts: string;
  guildId?: string | null;
  channelId?: string | null;
  to?: string[];
  data?: unknown;
};

export type EventInput = Omit<NexusEvent, "ts"> & { ts?: string };

type Sub = {
  id: number;
  actorId: string;
  send: (ev: NexusEvent) => void;
};

type EventHub = {
  __nexusSubs?: Map<number, Sub>;
  __nexusSubSeq?: number;
};

const hub = globalThis as unknown as EventHub;

function subs(): Map<number, Sub> {
  hub.__nexusSubs ??= new Map();
  return hub.__nexusSubs;
}

export function subscribe(actorId: string, send: (ev: NexusEvent) => void): () => void {
  hub.__nexusSubSeq = (hub.__nexusSubSeq ?? 0) + 1;
  const id = hub.__nexusSubSeq;
  subs().set(id, { id, actorId, send });
  return () => {
    subs().delete(id);
  };
}

/** Deliver an event to every subscriber that should see it. */
export function publish(input: EventInput): NexusEvent {
  const ev: NexusEvent = { ...input, ts: input.ts ?? new Date().toISOString() };
  for (const sub of [...subs().values()]) {
    if (ev.to && !ev.to.includes(sub.actorId)) continue;
    try {
      sub.send(ev);
    } catch {
      /* broken pipe: the SSE route removes the subscriber on abort */
    }
  }
  return ev;
}

export function subscriberCount(): number {
  return subs().size;
}

/** True when this actor has at least one live event-stream connection (the app is open). */
export function hasSubscriber(actorId: string): boolean {
  for (const sub of subs().values()) if (sub.actorId === actorId) return true;
  return false;
}
