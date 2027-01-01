import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";
import { subscriberCount } from "@/lib/events";
import { GET as eventsGET } from "@/app/api/events/route";
import { POST as messagesPOST } from "@/app/api/messages/route";
import { PATCH as messagePATCH, DELETE as messageDELETE } from "@/app/api/messages/[id]/route";
import { POST as reactPOST } from "@/app/api/messages/react/route";
import { POST as typingPOST } from "@/app/api/channels/[id]/typing/route";
import { POST as presencePOST } from "@/app/api/presence/route";
import { POST as channelPOST } from "@/app/api/channels/route";
import { POST as rolesPOST } from "@/app/api/guilds/[id]/roles/route";
import { POST as dmMessagePOST } from "@/app/api/messages/route";

type Frame = { event: string; data: Record<string, unknown> };

class SseClient {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private buf = "";
  private ac = new AbortController();
  private decoder = new TextDecoder();
  closed = false;

  constructor(private res: Response) {
    this.reader = res.body!.getReader();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.ac.abort();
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

  /** Like next(), but skips keep-alive comments and anything not matching. */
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

async function openStream(options: { user?: string; token?: string } = {}): Promise<SseClient> {
  const headers: Record<string, string> = {};
  if (options.user) headers["x-nexus-user"] = options.user;
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const req = new NextRequest("http://127.0.0.1:3002/api/events", { headers });
  const res = await eventsGET(req);
  const client = new SseClient(res);
  open.add(client);
  return client;
}

async function post(path: string, body: unknown, options: { handler: (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>; params?: Record<string, string>; user?: string; method?: string }) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, { method: options.method ?? "POST", headers, body: JSON.stringify(body) });
  const res = await options.handler(req, { params: Promise.resolve(options.params ?? {}) });
  return { status: res.status, data: (await res.json()) as Record<string, unknown> };
}

describe("live events (SSE / bot gateway)", () => {
  beforeEach(() => {
    resetStore();
  });
  afterEach(() => {
    for (const c of open) c.close();
    open.clear();
  });

  it("sends a ready frame with the actor id", async () => {
    const c = await openStream();
    const ready = await c.next();
    expect(ready.event).toBe("ready");
    expect(ready.data.actor).toBe("me");
  });

  it("rejects an unknown bot token with 401", async () => {
    const req = new NextRequest("http://127.0.0.1:3002/api/events", { headers: { authorization: "Bearer not-a-token" } });
    const res = await eventsGET(req);
    expect(res.status).toBe(401);
    expect(subscriberCount()).toBe(0);
  });

  it("pushes message create, edit, reaction, pin and delete", async () => {
    const c = await openStream();
    await c.next(); // ready

    const sent = await post("/api/messages", { channelId: "general", text: "live hello" }, { handler: messagesPOST as never });
    expect(sent.status).toBe(201);
    const id = (sent.data.message as { id: string }).id;

    const created = await c.nextWhere((f) => f.event === "nexus" && f.data.type === "message.create");
    const msg = (created.data.data as { message: { id: string; text: string; authorId: string } }).message;
    expect(msg.id).toBe(id);
    expect(msg.text).toBe("live hello");
    expect(msg.authorId).toBe("me");

    await post(`/api/messages/${id}`, { text: "live edited" }, { handler: messagePATCH as never, params: { id }, method: "PATCH" });
    const edited = await c.nextWhere((f) => f.event === "nexus" && f.data.type === "message.update");
    expect((edited.data.data as { message: { text: string; editedAt?: string } }).message.text).toBe("live edited");
    expect((edited.data.data as { message: { editedAt?: string } }).message.editedAt).toBeTruthy();

    await post("/api/messages/react", { id, emoji: "🔥" }, { handler: reactPOST as never });
    const reacted = await c.nextWhere((f) => f.event === "nexus" && f.data.type === "message.reaction");
    const reactions = (reacted.data.data as { message: { reactions: Array<{ emoji: string; users: string[] }> } }).message.reactions;
    expect(reactions[0]).toMatchObject({ emoji: "🔥", users: ["me"] });

    const pinReq = new NextRequest(`http://127.0.0.1:3002/api/messages/${id}/pin`, { method: "POST" });
    const { POST: pinPOST } = await import("@/app/api/messages/[id]/pin/route");
    await pinPOST(pinReq, { params: Promise.resolve({ id }) });
    const pinned = await c.nextWhere((f) => f.event === "nexus" && f.data.type === "message.pin");
    expect(pinned.data.data).toMatchObject({ messageId: id, pinned: true, channelId: "general" });

    await post(`/api/messages/${id}`, {}, { handler: messageDELETE as never, params: { id }, method: "DELETE" });
    const deleted = await c.nextWhere((f) => f.event === "nexus" && f.data.type === "message.delete");
    expect(deleted.data.data).toMatchObject({ messageId: id, channelId: "general" });
  });

  it("pushes typing, presence, channel and permission changes", async () => {
    const c = await openStream();
    await c.next();

    await post("/api/channels/general/typing", {}, { handler: typingPOST as never, params: { id: "general" }, user: "mira" });
    const typing = await c.nextWhere((f) => f.event === "nexus" && f.data.type === "typing");
    expect(typing.data.channelId).toBe("general");
    expect(typing.data.data).toMatchObject({ userId: "mira", channelId: "general" });

    await post("/api/presence", { presence: "dnd", customStatus: "busy" }, { handler: presencePOST as never, user: "juno" });
    const presence = await c.nextWhere((f) => f.event === "nexus" && f.data.type === "presence");
    expect((presence.data.data as { member: { id: string; presence: string } }).member).toMatchObject({ id: "juno", presence: "dnd" });

    await post("/api/channels", { guildId: "g-nexus", name: "live-test" }, { handler: channelPOST as never });
    const chan = await c.nextWhere((f) => f.event === "nexus" && f.data.type === "channel.update");
    expect(chan.data.guildId).toBe("g-nexus");

    await post("/api/guilds/g-nexus/roles", { name: "LiveRole" }, { handler: rolesPOST as never, params: { id: "g-nexus" } });
    const role = await c.nextWhere((f) => f.event === "nexus" && f.data.type === "permissions.update");
    expect(role.data.guildId).toBe("g-nexus");
  });

  it("delivers DM events only to the people in the DM", async () => {
    const kai = await openStream({ user: "kai" });
    const mira = await openStream({ user: "mira" });
    await kai.next();
    await mira.next();

    const dm = await post("/api/messages", { channelId: "dm-mira", text: "secret dm" }, { handler: dmMessagePOST as never, user: "me" });
    expect(dm.status).toBe(201);

    const miraEv = await mira.nextWhere((f) => f.event === "nexus" && f.data.type === "message.create");
    expect((miraEv.data.data as { message: { text: string } }).message.text).toBe("secret dm");

    // kai must not get the DM; the next event kai sees is the public message.
    await post("/api/messages", { channelId: "general", text: "public hello" }, { handler: messagesPOST as never, user: "me" });
    const kaiEv = await kai.nextWhere((f) => f.event === "nexus" && f.data.type === "message.create");
    expect((kaiEv.data.data as { message: { text: string } }).message.text).toBe("public hello");
  });

  it("delivers notifications to the mentioned user only", async () => {
    const kai = await openStream({ user: "kai" });
    const mira = await openStream({ user: "mira" });
    await kai.next();
    await mira.next();

    await post("/api/messages", { channelId: "general", text: "hey @Kai check this" }, { handler: messagesPOST as never, user: "me" });
    const note = await kai.nextWhere((f) => f.event === "nexus" && f.data.type === "notification");
    expect(note.data.data).toMatchObject({ userId: "kai", kind: "mention", channelId: "general" });

    await post("/api/messages", { channelId: "general", text: "plain message for mira" }, { handler: messagesPOST as never, user: "me" });
    const nextForMira = await mira.nextWhere((f) => f.event === "nexus" && (f.data.type === "message.create" || f.data.type === "notification"));
    expect(nextForMira.data.type).toBe("message.create");
  });

  it("works as a bot gateway with the bearer token", async () => {
    const bot = await openStream({ token: "nexus-bot-aria-token-1" });
    const ready = await bot.next();
    expect(ready.event).toBe("ready");
    expect(ready.data.actor).toBe("aria");

    await post("/api/messages", { channelId: "general", text: "bot can hear this" }, { handler: messagesPOST as never, user: "kai" });
    const ev = await bot.nextWhere((f) => f.event === "nexus" && f.data.type === "message.create");
    expect((ev.data.data as { message: { authorId: string; text: string } }).message).toMatchObject({ authorId: "kai", text: "bot can hear this" });
    expect(getStore().bots.find((b) => b.id === "aria")?.guildIds).toContain("g-nexus");
  });
});
