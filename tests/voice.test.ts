import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore } from "@/lib/store";
import { channelParticipants, getUserVoice, resetVoice } from "@/lib/voice";
import { GET as eventsGET } from "@/app/api/events/route";
import { GET as voiceGET, POST as voicePOST } from "@/app/api/voice/route";
import { POST as signalPOST } from "@/app/api/voice/signal/route";
import { POST as channelsPOST } from "@/app/api/channels/route";
import { PUT as permsPUT } from "@/app/api/channels/[id]/permissions/route";

type Frame = { event: string; data: Record<string, unknown> };

class SseClient {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private buf = "";
  private decoder = new TextDecoder();
  private done = false;

  constructor(private res: Response) {
    this.reader = res.body!.getReader();
  }

  close() {
    if (this.done) return;
    this.done = true;
    void this.reader.cancel().catch(() => {});
  }

  async next(timeoutMs = 1200): Promise<Frame> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const parsed = this.take();
      if (parsed) return parsed;
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("timed out waiting for SSE frame");
      const read = await Promise.race([
        this.reader.read(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), remaining)),
      ]);
      if (read === null) throw new Error("timed out waiting for SSE frame");
      if (read.done) throw new Error("stream closed");
      this.buf += this.decoder.decode(read.value, { stream: true });
    }
  }

  async nextWhere(pred: (f: Frame) => boolean, timeoutMs = 1500): Promise<Frame> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const f = await this.next(Math.max(1, deadline - Date.now()));
      if (pred(f)) return f;
    }
  }

  private take(): Frame | null {
    const idx = this.buf.indexOf("\n\n");
    if (idx < 0) return null;
    const raw = this.buf.slice(0, idx);
    this.buf = this.buf.slice(idx + 2);
    if (raw.startsWith(":")) return this.take() ?? { event: "comment", data: {} };
    let event = "message";
    const dataLines: string[] = [];
    for (const line of raw.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    return { event, data: JSON.parse(dataLines.join("\n") || "{}") as Record<string, unknown> };
  }
}

const open = new Set<SseClient>();

async function openStream(user: string): Promise<SseClient> {
  const req = new NextRequest("http://127.0.0.1:3002/api/events", { headers: { "x-nexus-user": user } });
  const res = await eventsGET(req);
  const c = new SseClient(res);
  open.add(c);
  await c.next(); // ready
  return c;
}

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(
  handler: Handler,
  path: string,
  body: unknown,
  options: { user?: string; method?: string; params?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) });
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

describe("voice channels and signalling", () => {
  beforeEach(() => {
    resetStore();
    resetVoice();
  });
  afterEach(() => {
    for (const c of open) c.close();
    open.clear();
  });

  it("joins and leaves a voice channel and lists participants", async () => {
    const joined = await call(voicePOST, "/api/voice", { action: "join", channelId: "voice-lounge" }, { user: "me" });
    expect(joined.status).toBe(200);
    expect(joined.data.participants).toMatchObject([{ userId: "me", channelId: "voice-lounge", muted: false, screen: false }]);
    expect(channelParticipants("voice-lounge").map((p) => p.userId)).toEqual(["me"]);

    const state = await call(voiceGET, "/api/voice", undefined, { user: "juno", method: "GET" });
    expect(state.status).toBe(200);
    expect((state.data.voice as Record<string, unknown[]>)["voice-lounge"]).toHaveLength(1);
    expect(state.data.me).toBeNull();

    const joined2 = await call(voicePOST, "/api/voice", { action: "join", channelId: "voice-lounge" }, { user: "kai" });
    expect((joined2.data.participants as Array<{ userId: string }>).map((p) => p.userId)).toEqual(["me", "kai"]);

    const left = await call(voicePOST, "/api/voice", { action: "leave" }, { user: "me" });
    expect(left.status).toBe(200);
    expect(left.data.left).toBe("voice-lounge");
    expect(channelParticipants("voice-lounge").map((p) => p.userId)).toEqual(["kai"]);
    expect(getUserVoice("me")).toBeNull();
  });

  it("switches rooms when joining another voice channel", async () => {
    await call(voicePOST, "/api/voice", { action: "join", channelId: "voice-lounge" }, { user: "me" });
    await call(voicePOST, "/api/voice", { action: "join", channelId: "voice-game" }, { user: "me" });
    expect(getUserVoice("me")?.channelId).toBe("voice-game");
    expect(channelParticipants("voice-lounge")).toHaveLength(0);
    expect(channelParticipants("voice-game")).toHaveLength(1);
  });

  it("updates mute, deafen and screen state and broadcasts voice.state", async () => {
    const watcher = await openStream("juno");
    await call(voicePOST, "/api/voice", { action: "join", channelId: "voice-lounge" }, { user: "me" });
    const joinedEv = await watcher.nextWhere((f) => f.event === "nexus" && f.data.type === "voice.state");
    expect((joinedEv.data.data as { participants: Array<{ userId: string }> }).participants.map((p) => p.userId)).toEqual(["me"]);

    const st = await call(voicePOST, "/api/voice", { action: "state", muted: true, screen: true }, { user: "me" });
    expect(st.status).toBe(200);
    expect(st.data.me).toMatchObject({ muted: true, screen: true, deafened: false });
    const stateEv = await watcher.nextWhere((f) => f.event === "nexus" && f.data.type === "voice.state");
    expect((stateEv.data.data as { participants: Array<{ muted: boolean; screen: boolean }> }).participants[0]).toMatchObject({ muted: true, screen: true });

    const deaf = await call(voicePOST, "/api/voice", { action: "state", deafened: true }, { user: "me" });
    expect((deaf.data.me as { deafened: boolean }).deafened).toBe(true);

    const outsider = await call(voicePOST, "/api/voice", { action: "state", muted: true }, { user: "juno" });
    expect(outsider.status).toBe(400);
  });

  it("relays offers, answers and ICE only to the target in the same room", async () => {
    const kai = await openStream("kai");
    const mira = await openStream("mira");
    await call(voicePOST, "/api/voice", { action: "join", channelId: "voice-lounge" }, { user: "me" });
    await call(voicePOST, "/api/voice", { action: "join", channelId: "voice-lounge" }, { user: "kai" });
    // drain the state events that happened before the offer
    await kai.nextWhere((f) => f.event === "nexus" && f.data.type === "voice.state");

    const offer = await call(signalPOST, "/api/voice/signal", { channelId: "voice-lounge", to: "kai", signal: { type: "offer", sdp: "v=0\r\nfake-offer" } }, { user: "me" });
    expect(offer.status).toBe(200);
    const ev = await kai.nextWhere((f) => f.event === "nexus" && f.data.type === "voice.signal");
    expect(ev.data.data).toMatchObject({ from: "me", channelId: "voice-lounge", signal: { type: "offer", sdp: "v=0\r\nfake-offer" } });

    await call(signalPOST, "/api/voice/signal", { channelId: "voice-lounge", to: "me", signal: { type: "answer", sdp: "v=0\r\nfake-answer" } }, { user: "kai" });
    const ans = await call(signalPOST, "/api/voice/signal", { channelId: "voice-lounge", to: "me", signal: { type: "ice", candidate: { candidate: "candidate:1 1 udp 1 127.0.0.1 5000 typ host", sdpMid: "0", sdpMLineIndex: 0 } } }, { user: "kai" });
    expect(ans.status).toBe(200);

    // mira is not in the room: no signal for her, and sending to her fails
    await call(signalPOST, "/api/voice/signal", { channelId: "voice-lounge", to: "mira", signal: { type: "offer", sdp: "x" } }, { user: "me" });
    expect(await mira.nextWhere((f) => f.event === "nexus" && f.data.type === "voice.signal", 250).then(() => true).catch(() => false)).toBe(false);

    const toOutsider = await call(signalPOST, "/api/voice/signal", { channelId: "voice-lounge", to: "mira", signal: { type: "offer", sdp: "x" } }, { user: "me" });
    expect(toOutsider.status).toBe(400);

    const badType = await call(signalPOST, "/api/voice/signal", { channelId: "voice-lounge", to: "kai", signal: { type: "hack", sdp: "x" } }, { user: "me" });
    expect(badType.status).toBe(400);
    const tooBig = await call(signalPOST, "/api/voice/signal", { channelId: "voice-lounge", to: "kai", signal: { type: "offer", sdp: "x".repeat(70_000) } }, { user: "me" });
    expect(tooBig.status).toBe(413);
    const notJoined = await call(signalPOST, "/api/voice/signal", { channelId: "voice-lounge", to: "kai", signal: { type: "offer", sdp: "x" } }, { user: "juno" });
    expect(notJoined.status).toBe(403);
    const self = await call(signalPOST, "/api/voice/signal", { channelId: "voice-lounge", to: "me", signal: { type: "offer", sdp: "x" } }, { user: "me" });
    expect(self.status).toBe(400);
  });

  it("validates channels and permissions", async () => {
    const notVoice = await call(voicePOST, "/api/voice", { action: "join", channelId: "general" }, { user: "me" });
    expect(notVoice.status).toBe(400);
    const missing = await call(voicePOST, "/api/voice", { action: "join", channelId: "nope" }, { user: "me" });
    expect(missing.status).toBe(404);
    const badAction = await call(voicePOST, "/api/voice", { action: "fly" }, { user: "me" });
    expect(badAction.status).toBe(400);

    // Create a private voice channel that denies View Channel to @everyone.
    const created = await call(channelsPOST as unknown as Handler, "/api/channels", { guildId: "g-nexus", name: "Secret VC", type: "voice", categoryId: null }, { user: "me" });
    expect(created.status).toBe(201);
    const vcId = (created.data.channel as { id: string }).id;
    const ow = await call(permsPUT as unknown as Handler, `/api/channels/${vcId}/permissions`, { targetType: "role", targetId: "g-nexus", perm: "VIEW_CHANNEL", state: "deny" }, { user: "me", method: "PUT", params: { id: vcId } });
    expect(ow.status).toBe(200);

    const denied = await call(voicePOST, "/api/voice", { action: "join", channelId: vcId }, { user: "juno" });
    expect(denied.status).toBe(403);
    const allowed = await call(voicePOST, "/api/voice", { action: "join", channelId: vcId }, { user: "me" });
    expect(allowed.status).toBe(200);
    expect((allowed.data.participants as Array<{ userId: string }>).map((p) => p.userId)).toEqual(["me"]);
  });
});
