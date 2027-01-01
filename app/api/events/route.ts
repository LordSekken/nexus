import { NextRequest } from "next/server";
import { actorId, json } from "@/lib/http";
import { isBotRequest } from "@/lib/http";
import { subscribe } from "@/lib/events";
import { canAccessChannel, getStore, isGuildMember } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Live event stream (Server-Sent Events). Used by the app and by bots as their
 * gateway. Auth is the same as every other route: a bot bearer token
 * (Authorization: Bearer <token>), a session cookie, X-Nexus-User, or the demo user.
 *
 * Frames:
 *   event: ready   data: { actor, ts }
 *   event: nexus   data: { type, ts, guildId?, channelId?, data? }
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  if (/^Bearer\s+/i.test(auth) && !isBotRequest(req)) {
    const pong = json({ error: "Invalid bot token" }, 401);
    return pong;
  }
  const actor = actorId(req);
  const encoder = new TextEncoder();
  let unsub: (() => void) | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      const send = (event: string, data: unknown) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      function cleanup() {
        closed = true;
        if (unsub) {
          unsub();
          unsub = null;
        }
        if (ping) {
          clearInterval(ping);
          ping = null;
        }
      }

      send("ready", { actor, ts: new Date().toISOString() });

      unsub = subscribe(actor, (ev) => {
        const s = getStore();
        if (ev.channelId) {
          const ch = s.channels.find((c) => c.id === ev.channelId);
          if (ch) {
            if (!canAccessChannel(s, actor, ch.id)) return;
          } else if (ev.guildId) {
            if (!isGuildMember(s, ev.guildId, actor)) return;
          } else if (ev.type.startsWith("message.") || ev.type === "typing") {
            // channel is gone and the event has no guild scope: do not leak it
            return;
          }
        } else if (ev.guildId && !isGuildMember(s, ev.guildId, actor)) {
          return;
        }
        send("nexus", ev);
      });

      ping = setInterval(() => write(": ping\n\n"), 15000);
      const abort = () => {
        cleanup();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      if (req.signal.aborted) abort();
      else req.signal.addEventListener("abort", abort, { once: true });
    },
    cancel() {
      if (unsub) unsub();
      if (ping) clearInterval(ping);
      unsub = null;
      ping = null;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
