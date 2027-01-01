import fs from "node:fs";
import path from "node:path";
import type { Channel, Member, Message } from "./types";

type Store = {
  channels: Channel[];
  members: Member[];
  messages: Message[];
  nextId: number;
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const DATA_FILE = path.join(process.cwd(), "data", "store.json");
const ME = "me";

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * HOUR).toISOString();
}

function seed(): Store {
  const channels: Channel[] = [
    { id: "general", name: "general", topic: "Say hi and hang out", unread: 3 },
    { id: "dev-log", name: "dev-log", topic: "Ship notes and build logs", unread: 0 },
    { id: "design", name: "design", topic: "Mockups, fonts, colors", unread: 1 },
    { id: "memes", name: "memes", topic: "Peak internet culture", unread: 0 },
    { id: "music", name: "music", topic: "What are you listening to", unread: 0 },
    { id: "dm-mira", name: "Mira", topic: "", unread: 1, dm: true },
    { id: "dm-kai", name: "Kai", topic: "", unread: 0, dm: true },
  ];

  const members: Member[] = [
    { id: "me", name: "You", color: "#6b8afd", online: true },
    { id: "aria", name: "Aria", color: "#a78bfa", online: true, bot: true, role: "Bot" },
    { id: "kai", name: "Kai", color: "#f59e0b", online: true, role: "Admin" },
    { id: "mira", name: "Mira", color: "#3ecf8e", online: true, role: "Mod" },
    { id: "Theo", name: "Theo", color: "#ec4899", online: false },
    { id: "juno", name: "Juno", color: "#22d3ee", online: true },
    { id: "ravi", name: "Ravi", color: "#f97316", online: false },
  ];

  const messages: Message[] = [
    // general
    { id: "m1", channelId: "general", authorId: "kai", text: "Morning everyone ☀️ new theme dropped last night, try it out", ts: hoursAgo(26), reactions: [{ emoji: "🔥", count: 3, me: false }] },
    { id: "m2", channelId: "general", authorId: "mira", text: "the nebula one is gorgeous honestly", ts: hoursAgo(25.8), reactions: [{ emoji: "💜", count: 2, me: false }] },
    { id: "m3", channelId: "general", authorId: "aria", text: "Reminder: standup in 15 minutes. Agenda in #dev-log.", ts: hoursAgo(25.5), reactions: [] },
    { id: "m4", channelId: "general", authorId: "juno", text: "Can we get custom emoji? I have a whole folder ready", ts: hoursAgo(5), reactions: [{ emoji: "😂", count: 4, me: false }, { emoji: "👍", count: 2, me: true }] },
    { id: "m5", channelId: "general", authorId: "kai", text: "On the roadmap! Right after reactions and search", ts: hoursAgo(4.7), reactions: [] },
    { id: "m6", channelId: "general", authorId: "mira", text: "welcome @You — ping us in here if anything looks broken", ts: hoursAgo(0.5), reactions: [{ emoji: "👋", count: 1, me: false }] },
    // dev-log
    { id: "m7", channelId: "dev-log", authorId: "kai", text: "Deployed the realtime sync layer. Latency is down to ~40ms p95.", ts: hoursAgo(49), reactions: [{ emoji: "🚀", count: 5, me: false }] },
    { id: "m8", channelId: "dev-log", authorId: "juno", text: "nice, the typing indicator finally feels instant", ts: hoursAgo(48.5), reactions: [] },
    { id: "m9", channelId: "dev-log", authorId: "aria", text: "Build #142 passed all checks. 0 errors, 3 warnings (cosmetic).", ts: hoursAgo(20), reactions: [{ emoji: "✅", count: 2, me: false }] },
    { id: "m10", channelId: "dev-log", authorId: "me", text: "I'll take the warnings cleanup after lunch", ts: hoursAgo(19), reactions: [{ emoji: "🙌", count: 2, me: false }] },
    // design
    { id: "m11", channelId: "design", authorId: "mira", text: "New avatar shapes: circle for people, squircle for bots. Thoughts?", ts: hoursAgo(30), reactions: [{ emoji: "🟣", count: 3, me: false }] },
    { id: "m12", channelId: "design", authorId: "Theo", text: "squircle supremacy", ts: hoursAgo(29.8), reactions: [] },
    { id: "m13", channelId: "design", authorId: "juno", text: "Also can we bump message radius by 2px? Looks tighter", ts: hoursAgo(2), reactions: [] },
    // memes
    { id: "m14", channelId: "memes", authorId: "juno", text: "my code works and I have no idea why", ts: hoursAgo(31), reactions: [{ emoji: "😭", count: 6, me: false }] },
    { id: "m15", channelId: "memes", authorId: "ravi", text: "devs when the bug disappears after restarting", ts: hoursAgo(7), reactions: [{ emoji: "💀", count: 3, me: false }] },
    // music
    { id: "m16", channelId: "music", authorId: "mira", text: "focus playlist for the afternoon — 47 tracks of synth and rain", ts: hoursAgo(12), reactions: [{ emoji: "🎧", count: 4, me: false }] },
    { id: "m17", channelId: "music", authorId: "kai", text: "drop the link, my playlist is stale", ts: hoursAgo(11.5), reactions: [] },
    // direct messages
    { id: "m18", channelId: "dm-mira", authorId: "mira", text: "hey! saw you joined the design channel — welcome", ts: hoursAgo(3), reactions: [] },
    { id: "m19", channelId: "dm-mira", authorId: "me", text: "thanks! the nebula theme is unreal", ts: hoursAgo(2.9), reactions: [{ emoji: "💜", count: 1, me: false }] },
    { id: "m20", channelId: "dm-mira", authorId: "mira", text: "right?? I fought for that palette. ping me if you want the custom emoji files", ts: hoursAgo(1), reactions: [] },
    { id: "m21", channelId: "dm-kai", authorId: "kai", text: "yo, how's the new build treating you?", ts: hoursAgo(8), reactions: [] },
    { id: "m22", channelId: "dm-kai", authorId: "me", text: "solid so far. one scroll glitch earlier, gone now", ts: hoursAgo(7.8), reactions: [] },
    { id: "m23", channelId: "dm-kai", authorId: "kai", text: "nice. shout if anything else breaks", ts: hoursAgo(7.5), reactions: [] },
  ];

  return { channels, members, messages, nextId: 100 };
}

function load(): Store | null {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const data = JSON.parse(raw) as Partial<Store>;
    if (
      Array.isArray(data.channels) &&
      Array.isArray(data.members) &&
      Array.isArray(data.messages) &&
      typeof data.nextId === "number"
    ) {
      return data as Store;
    }
    return null;
  } catch {
    return null;
  }
}

function persist(s: Store): void {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(s));
  } catch {
    return;
  }
}

// Module-level singleton that survives Next.js dev-server reloads
const g = globalThis as unknown as { __nexusStore?: Store };

export function getStore(): Store {
  if (!g.__nexusStore) {
    const loaded = load();
    g.__nexusStore = loaded ?? seed();
    if (!loaded) persist(g.__nexusStore);
  }
  return g.__nexusStore;
}

export function getBootstrap(): {
  channels: Channel[];
  members: Member[];
  me: string;
} {
  const s = getStore();
  return { channels: s.channels, members: s.members, me: ME };
}

export function getMessages(channelId: string): Message[] {
  return getStore()
    .messages.filter((m) => m.channelId === channelId)
    .sort((a, b) => a.ts.localeCompare(b.ts));
}

export function addMessage(input: {
  channelId: string;
  authorId: string;
  text: string;
  kind?: "text" | "action";
}): Message {
  const s = getStore();
  const msg: Message = {
    id: `m${s.nextId++}`,
    channelId: input.channelId,
    authorId: input.authorId,
    text: input.text,
    ts: new Date().toISOString(),
    kind: input.kind,
    reactions: [],
  };
  s.messages.push(msg);
  persist(s);
  return msg;
}

export function editMessage(
  messageId: string,
  text: string,
  editorId: string,
): Message {
  const s = getStore();
  const msg = s.messages.find((m) => m.id === messageId);
  if (!msg) throw new ApiError(404, "Message not found");
  if (msg.authorId !== editorId) {
    throw new ApiError(403, "You can only edit your own messages");
  }
  msg.text = text;
  msg.editedAt = new Date().toISOString();
  persist(s);
  return msg;
}

export function deleteMessage(messageId: string, editorId: string): void {
  const s = getStore();
  const msg = s.messages.find((m) => m.id === messageId);
  if (!msg) throw new ApiError(404, "Message not found");
  if (msg.authorId !== editorId) {
    throw new ApiError(403, "You can only delete your own messages");
  }
  s.messages = s.messages.filter((m) => m.id !== messageId);
  persist(s);
}

export function toggleReaction(
  messageId: string,
  emoji: string,
): Message | null {
  const s = getStore();
  const msg = s.messages.find((m) => m.id === messageId);
  if (!msg) return null;
  const r = msg.reactions.find((x) => x.emoji === emoji);
  if (!r) {
    msg.reactions.push({ emoji, count: 1, me: true });
  } else if (r.me) {
    r.me = false;
    r.count -= 1;
    if (r.count <= 0) msg.reactions = msg.reactions.filter((x) => x !== r);
  } else {
    r.me = true;
    r.count += 1;
  }
  persist(s);
  return msg;
}

export function createDm(memberId: string): Channel {
  const s = getStore();
  const member = s.members.find((m) => m.id === memberId && m.id !== ME);
  if (!member) throw new ApiError(404, "Member not found");
  const id = `dm-${member.id}`;
  const existing = s.channels.find((c) => c.id === id);
  if (existing) return existing;
  const channel: Channel = {
    id,
    name: member.name,
    topic: "",
    unread: 0,
    dm: true,
  };
  s.channels.push(channel);
  persist(s);
  return channel;
}

export function searchMessages(q: string): Array<
  Message & {
    channelName: string;
    authorName: string;
    authorColor: string;
    dm: boolean;
  }
> {
  const s = getStore();
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const chans = new Map(s.channels.map((c) => [c.id, c]));
  const author = new Map(s.members.map((m) => [m.id, m]));
  return s.messages
    .filter((m) => m.text.toLowerCase().includes(needle))
    .sort((a, b) => b.ts.localeCompare(a.ts))
    .slice(0, 20)
    .map((m) => {
      const a = author.get(m.authorId);
      const c = chans.get(m.channelId);
      return {
        ...m,
        channelName: c?.name ?? m.channelId,
        authorName: a?.name ?? "Unknown",
        authorColor: a?.color ?? "#6b8afd",
        dm: !!c?.dm,
      };
    });
}

export function clearUnread(channelId: string): void {
  const s = getStore();
  const c = s.channels.find((x) => x.id === channelId);
  if (c && c.unread !== 0) {
    c.unread = 0;
    persist(s);
  }
}

export const DAY_MS = DAY;
