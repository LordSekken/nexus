import fs from "node:fs";
import path from "node:path";
import type {
  AppCommand,
  AppCommandOption,
  AppCommandView,
  Attachment,
  AutoModConfig,
  AuditEntry,
  Ban,
  Bot,
  Category,
  Channel,
  ChannelType,
  Emoji,
  Embed,
  FriendRequest,
  Guild,
  Interaction,
  PushSubscription,
  Invite,
  Member,
  Message,
  MessageComponent,
  MessageView,
  Notification,
  ScheduledEvent,
  Timeout,
  PermissionOverwrite,
  Presence,
  ReadState,
  Report,
  Role,
  SlashCommand,
  Sticker,
  Store,
  TypingEntry,
  UserSettings,
  Webhook,
  RaidSettings,
  AnnouncementFollow,
} from "./types";
import { defaultSettings, seed, hoursAgo } from "./seed";
import { PERMISSIONS } from "./permissions";
import { getPendingAutocomplete, listPendingAutocomplete, resolveAutocomplete, waitForAutocomplete } from "./autocomplete";
import { demoPasswordHash } from "./crypto";
import { publish, hasSubscriber } from "./events";
import { readUploadMeta, uploadIdFromUrl } from "./uploads";
import { sendWebPush } from "./push";
import {
  PERMISSION_KEYS,
  getChannelAncestors,
  guildMemberIds,
  guildPermission,
  hasPermission,
  isGuildMember,
  resolveOverwriteLevel,
  tracePermission,
  type PermissionTrace,
} from "./permissions";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const DATA_DIR = process.env.NEXUS_DATA_DIR || path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "store.json");
export const ME = "me";

function load(): Store | null {
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const data = JSON.parse(raw) as Partial<Store>;
    if (
      Array.isArray(data.channels) &&
      Array.isArray(data.members) &&
      Array.isArray(data.messages) &&
      typeof data.nextId === "number" &&
      Array.isArray(data.guilds) &&
      Array.isArray(data.roles)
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
    /* read-only host: keep working in memory */
  }
}

const g = globalThis as unknown as {
  __nexusStore?: Store;
  __nexusTyping?: TypingEntry[];
};

export function getStore(): Store {
  if (!g.__nexusStore) {
    const loaded = load();
    g.__nexusStore = loaded ?? seed();
    migrateAuth(g.__nexusStore);
    if (!loaded) persist(g.__nexusStore);
  }
  return g.__nexusStore;
}

/** Older store files have no accounts/sessions: add demo accounts for human members. */
function migrateAuth(s: Store): void {
  if (!Array.isArray(s.announcementFollows)) s.announcementFollows = [];
  if (!Array.isArray(s.appCommands)) s.appCommands = [];
  if (!s.memberPermissions || typeof s.memberPermissions !== "object") s.memberPermissions = {};
  if (!Array.isArray(s.accounts)) {
    s.accounts = [];
    for (const m of s.members) {
      if (m.bot) continue;
      s.accounts.push({
        userId: m.id,
        email: m.id === "me" ? (s.settings?.me?.email ?? "zac@nexus.local") : `${m.name.toLowerCase()}@nexus.local`,
        passwordHash: demoPasswordHash(),
        totpEnabled: false,
        createdAt: m.createdAt ?? new Date().toISOString(),
      });
    }
  }
  if (!Array.isArray(s.sessions)) s.sessions = [];
  if (!s.automod || typeof s.automod !== "object") s.automod = {};
  if (!Array.isArray(s.timeouts)) s.timeouts = [];
  if (!Array.isArray(s.events)) s.events = [];
  if (!Array.isArray(s.reports)) s.reports = [];
  if (!Array.isArray(s.interactions)) s.interactions = [];
  if (!Array.isArray(s.pushSubscriptions)) s.pushSubscriptions = [];
  if (!s.screeningAccepted || typeof s.screeningAccepted !== "object") s.screeningAccepted = {};
  for (const guild of s.guilds) if (!guild.screening) guild.screening = { enabled: false, rules: [] };
  for (const guild of s.guilds) {
    if (!s.automod[guild.id]) s.automod[guild.id] = defaultAutoMod();
  }
}

export function defaultAutoMod(): AutoModConfig {
  return { enabled: false, blockedWords: [], mentionLimit: 0, inviteLinks: false, spamWindowSec: 10, spamLimit: 0 };
}

export function getAutoMod(s: Store, guildId: string): AutoModConfig {
  s.automod ??= {};
  s.automod[guildId] ??= defaultAutoMod();
  return s.automod[guildId];
}

export function setAutoMod(guildId: string, patch: Partial<AutoModConfig>, actorId = ME): AutoModConfig {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_GUILD");
  const cur = getAutoMod(s, guildId);
  const next: AutoModConfig = { ...cur };
  if (typeof patch.enabled === "boolean") next.enabled = patch.enabled;
  if (typeof patch.inviteLinks === "boolean") next.inviteLinks = patch.inviteLinks;
  if (patch.blockedWords !== undefined) {
    if (!Array.isArray(patch.blockedWords)) throw new ApiError(400, "blockedWords must be a list");
    next.blockedWords = [...new Set(
      patch.blockedWords
        .filter((w): w is string => typeof w === "string")
        .map((w) => w.trim().toLowerCase().slice(0, 40))
        .filter(Boolean),
    )].slice(0, 100);
  }
  if (patch.mentionLimit !== undefined) {
    const n = Number(patch.mentionLimit);
    if (!Number.isFinite(n) || n < 0 || n > 50) throw new ApiError(400, "mentionLimit must be between 0 and 50 (0 = off)");
    next.mentionLimit = Math.floor(n);
  }
  if (patch.spamLimit !== undefined) {
    const n = Number(patch.spamLimit);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new ApiError(400, "spamLimit must be between 0 and 100 (0 = off)");
    next.spamLimit = Math.floor(n);
  }
  if (patch.spamWindowSec !== undefined) {
    const n = Number(patch.spamWindowSec);
    if (!Number.isFinite(n) || n < 1 || n > 300) throw new ApiError(400, "spamWindowSec must be between 1 and 300");
    next.spamWindowSec = Math.floor(n);
  }
  s.automod[guildId] = next;
  addAudit(s, guildId, actorId, "AUTOMOD_UPDATE", "AutoMod", next.enabled ? `On · ${next.blockedWords.length} blocked word(s)` : "Off");
  persist(s);
  publish({ type: "guild.update", guildId });
  return next;
}

/** Check a new message against the guild's AutoMod rules. Throws ApiError(403/429) when blocked. */
export function runAutoMod(s: Store, ch: Channel, authorId: string, text: string): void {
  if (!ch.guildId) return;
  const cfg = getAutoMod(s, ch.guildId);
  if (!cfg.enabled) return;
  const lower = text.toLowerCase();
  for (const word of cfg.blockedWords) {
    if (word && lower.includes(word)) throw new ApiError(403, `Message blocked by AutoMod: contains a blocked word ("${word}")`);
  }
  if (cfg.inviteLinks && /(discord\.gg\/|discord\.com\/invite\/|\/invite\/[a-z0-9_-]+)/i.test(text)) {
    throw new ApiError(403, "Message blocked by AutoMod: invite links are not allowed here");
  }
  if (cfg.mentionLimit > 0) {
    const mentions = parseMentions(s, text);
    if (mentions.length > cfg.mentionLimit) {
      throw new ApiError(403, `Message blocked by AutoMod: too many mentions (limit ${cfg.mentionLimit})`);
    }
  }
  if (cfg.spamLimit > 0) {
    const since = Date.now() - Math.max(1, cfg.spamWindowSec) * 1000;
    const recent = s.messages.filter(
      (m) => m.channelId === ch.id && m.authorId === authorId && new Date(m.ts).getTime() >= since,
    ).length;
    if (recent >= cfg.spamLimit) {
      throw new ApiError(429, "Message blocked by AutoMod: you are sending messages too fast");
    }
  }
}

export function getActiveTimeout(s: Store, guildId: string, memberId: string): Timeout | undefined {
  const now = new Date().toISOString();
  return (s.timeouts ?? []).find((t) => t.guildId === guildId && t.memberId === memberId && t.until > now);
}

export function requireNotTimedOut(s: Store, guildId: string, memberId: string): void {
  const t = getActiveTimeout(s, guildId, memberId);
  if (t) {
    throw new ApiError(
      403,
      `You are timed out until ${new Date(t.until).toLocaleString()}${t.reason ? ` (${t.reason})` : ""}`,
    );
  }
}

export function timeoutMember(
  guildId: string,
  memberId: string,
  minutes: number,
  reason = "",
  actorId = ME,
): Timeout {
  const s = getStore();
  const guild = requireGuildPerm(s, guildId, actorId, "MODERATE_MEMBERS");
  const target = getMember(s, memberId);
  if (!target) throw new ApiError(404, "Member not found");
  if (memberId === guild.ownerId) throw new ApiError(403, "You cannot time out the server owner");
  if (memberId === actorId) throw new ApiError(400, "You cannot time out yourself");
  const actorIsAdmin = guildPermission(s, guildId, actorId, "ADMINISTRATOR");
  if (guildPermission(s, guildId, memberId, "ADMINISTRATOR") && !actorIsAdmin) {
    throw new ApiError(403, "You cannot time out an administrator");
  }
  const mins = Number(minutes);
  if (!Number.isFinite(mins) || mins < 1 || mins > 40320) throw new ApiError(400, "Timeout minutes must be between 1 and 40320 (28 days)");
  const t: Timeout = {
    guildId,
    memberId,
    until: new Date(Date.now() + Math.floor(mins) * 60_000).toISOString(),
    by: actorId,
    reason: (reason ?? "").slice(0, 200),
  };
  s.timeouts = (s.timeouts ?? []).filter((x) => !(x.guildId === guildId && x.memberId === memberId));
  s.timeouts.push(t);
  addAudit(s, guildId, actorId, "TIMEOUT_MEMBER", target.name, `${Math.floor(mins)} min${t.reason ? ` · ${t.reason}` : ""}`);
  persist(s);
  publish({ type: "member.update", guildId });
  return t;
}

export function removeTimeout(guildId: string, memberId: string, actorId = ME): void {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MODERATE_MEMBERS");
  const t = s.timeouts.find((x) => x.guildId === guildId && x.memberId === memberId);
  if (!t) throw new ApiError(404, "No timeout for that member");
  s.timeouts = s.timeouts.filter((x) => x !== t);
  addAudit(s, guildId, actorId, "TIMEOUT_REMOVE", getMember(s, memberId)?.name ?? memberId);
  persist(s);
  publish({ type: "member.update", guildId });
}

export function listTimeouts(guildId: string, actorId = ME): Timeout[] {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MODERATE_MEMBERS");
  const now = new Date().toISOString();
  return (s.timeouts ?? []).filter((t) => t.guildId === guildId && t.until > now).sort((a, b) => a.until.localeCompare(b.until));
}

/** Test helper: drop the in-memory store and start from a fresh seed (memory only). */
export function resetStore(memoryOnly = true): Store {
  g.__nexusStore = seed();
  g.__nexusTyping = [];
  (globalThis as unknown as { __nexusVoice?: unknown }).__nexusVoice = undefined;
  if (!memoryOnly) persist(g.__nexusStore);
  return g.__nexusStore;
}

export function nextId(s: Store, prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${s.nextId++}`;
}

export function save(s: Store): void {
  persist(s);
}

/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */

export function viewMessage(m: Message, viewerId = ME): MessageView {
  return {
    ...m,
    reactions: m.reactions
      .filter((r) => r.users.length > 0)
      .map((r) => ({ emoji: r.emoji, count: r.users.length, me: r.users.includes(viewerId) })),
  };
}

export function getMember(s: Store, id: string): Member | undefined {
  return s.members.find((m) => m.id === id);
}

export function getGuild(s: Store, id: string): Guild {
  const guild = s.guilds.find((x) => x.id === id);
  if (!guild) throw new ApiError(404, "Guild not found");
  return guild;
}

export function getChannel(s: Store, id: string): Channel {
  const ch = s.channels.find((c) => c.id === id);
  if (!ch) throw new ApiError(404, "Channel not found");
  return ch;
}

function touchMember(m: Member): void {
  if (m.online) m.presence = m.presence && m.presence !== "offline" ? m.presence : "online";
}

/* ------------------------------------------------------------------ */
/* Mentions, embeds, attachments                                       */
/* ------------------------------------------------------------------ */

export function parseMentions(s: Store, text: string): string[] {
  const out = new Set<string>();
  const byId = /<@!?([a-zA-Z0-9_-]+)>/g;
  let match: RegExpExecArray | null;
  while ((match = byId.exec(text))) {
    if (s.members.some((m) => m.id === match![1])) out.add(match![1]);
  }
  if (/\B@everyone\b/.test(text) || /\B@here\b/.test(text)) out.add("everyone");
  for (const m of s.members) {
    if (m.id === ME) continue;
    if (new RegExp(`(^|\\s)@${m.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-zA-Z0-9_])`, "i").test(text)) {
      out.add(m.id);
    }
  }
  return [...out];
}

function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~|>]+/g, " ")
    .replace(/<@!?[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildEmbeds(text: string): Embed[] {
  const embeds: Embed[] = [];
  const urls = text.match(/https?:\/\/[^\s<>()]+/g) ?? [];
  for (const raw of urls.slice(0, 3)) {
    const url = raw.replace(/[.,;!?]+$/, "");
    if (/\.(png|jpe?g|gif|webp)(\?.*)?$/i.test(url)) {
      embeds.push({ type: "image", url, image: url, title: url.split("/").pop() });
    } else if (/\.(mp4|webm)(\?.*)?$/i.test(url)) {
      embeds.push({ type: "video", url, title: url.split("/").pop() });
    } else {
      let host = "";
      try {
        host = new URL(url).hostname;
      } catch {
        host = url;
      }
      embeds.push({ type: "link", url, site: host, title: host + (new URL(url).pathname !== "/" ? new URL(url).pathname : "") });
    }
  }
  return embeds;
}

export function normalizeAttachments(input: unknown): Attachment[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((a): a is Record<string, unknown> => !!a && typeof a === "object")
    .slice(0, 10)
    .map((a, i) => {
      const name = String(a.name ?? "file").slice(0, 120);
      const type = String(a.type ?? "application/octet-stream").slice(0, 80);
      const size = Math.max(0, Number(a.size ?? 0) || 0);
      const url = typeof a.url === "string" ? a.url : "";
      const isUpload = /^\/api\/files\/f-[a-z0-9]{4,40}$/.test(url);
      const isRemote = /^https?:\/\//.test(url);
      if (!isUpload && !isRemote) {
        throw new ApiError(400, "Attachments must be uploaded first with POST /api/files");
      }
      const rawId = typeof a.id === "string" ? a.id : `att-${Date.now().toString(36)}-${i}`;
      const id = isUpload ? url.split("/").pop()! : rawId;
      const thumbUrl = isUpload && typeof a.thumbUrl === "string" && /^\/api\/files\/f-[a-z0-9]{4,40}\?thumb=1$/.test(a.thumbUrl)
        ? a.thumbUrl
        : undefined;
      return {
        id,
        name,
        size,
        type,
        url,
        thumbUrl,
        width: typeof a.width === "number" ? a.width : undefined,
        height: typeof a.height === "number" ? a.height : undefined,
      };
    });
}

/* ------------------------------------------------------------------ */
/* Access + bootstrap                                                  */
/* ------------------------------------------------------------------ */

export function canAccessChannel(s: Store, memberId: string, channelId: string): boolean {
  const ch = s.channels.find((c) => c.id === channelId);
  if (!ch) return false;
  if (!ch.guildId) {
    if (ch.dm || ch.type === "dm" || ch.type === "group-dm") {
      return (ch.recipientIds ?? []).includes(memberId);
    }
    return false;
  }
  if (!isGuildMember(s, ch.guildId, memberId)) return false;
  if (ch.type === "thread") {
    if (ch.members && !ch.members.includes(memberId) && !guildPermission(s, ch.guildId, memberId, "MANAGE_THREADS")) {
      // thread visibility follows parent channel; membership is a soft filter
    }
    if (ch.parentId && !hasPermission(s, memberId, ch.parentId, "VIEW_CHANNEL")) return false;
  }
  return tracePermission(s, memberId, channelId, "VIEW_CHANNEL").effective;
}

export function requireChannel(s: Store, channelId: string): Channel {
  const ch = s.channels.find((c) => c.id === channelId);
  if (!ch) throw new ApiError(404, "Channel not found");
  return ch;
}

export function requireGuild(s: Store, guildId: string): Guild {
  return getGuild(s, guildId);
}

export function requireGuildMember(s: Store, guildId: string, memberId: string): void {
  if (!isGuildMember(s, guildId, memberId)) throw new ApiError(403, "Not a member of this server");
}

export function requireChannelAccess(s: Store, channelId: string, memberId: string): Channel {
  const ch = requireChannel(s, channelId);
  if (!canAccessChannel(s, memberId, channelId)) throw new ApiError(403, "You cannot view this channel");
  return ch;
}

export function requireChannelPerm(s: Store, channelId: string, memberId: string, perm: string): Channel {
  const ch = requireChannel(s, channelId);
  if (!canAccessChannel(s, memberId, channelId)) throw new ApiError(403, "You cannot view this channel");
  if (!tracePermission(s, memberId, channelId, perm).effective) {
    throw new ApiError(403, `Missing permission: ${perm}`);
  }
  return ch;
}

export function requireGuildPerm(s: Store, guildId: string, memberId: string, perm: string): Guild {
  const guild = requireGuild(s, guildId);
  requireGuildMember(s, guildId, memberId);
  if (!guildPermission(s, guildId, memberId, perm)) throw new ApiError(403, `Missing permission: ${perm}`);
  return guild;
}

/** Unread messages per channel that mention the viewer (direct @mention or @everyone/@here). */
function notifyModeOf(s: Store, ch: Channel, userId: string): "all" | "mentions" | "none" {
  const stg = s.settings[userId];
  if (!ch.guildId) return "all";
  return stg?.channelOverrides?.[ch.id] ?? stg?.serverOverrides?.[ch.guildId] ?? "all";
}

export function getMentionMap(s: Store, memberId: string): Record<string, number> {
  const out: Record<string, number> = {};
  const states = s.readStates[memberId] ?? {};
  for (const ch of s.channels) {
    if (!canAccessChannel(s, memberId, ch.id)) continue;
    const state = states[ch.id];
    const last = state?.lastReadTs ?? "1970-01-01T00:00:00.000Z";
    let count = 0;
    if (notifyModeOf(s, ch, memberId) === "none") { out[ch.id] = 0; continue; }
    for (const m of s.messages) {
      if (m.channelId !== ch.id) continue;
      if (m.authorId === memberId || m.ephemeralTo) continue;
      if (m.ts <= last) continue;
      const mentioned = ch.guildId === null || m.mentions.includes(memberId) || m.mentions.includes("everyone");
      if (mentioned) count++;
    }
    out[ch.id] = count;
  }
  return out;
}

export function getUnreadMap(s: Store, memberId: string): Record<string, number> {
  const out: Record<string, number> = {};
  const states = s.readStates[memberId] ?? {};
  for (const ch of s.channels) {
    if (!canAccessChannel(s, memberId, ch.id)) continue;
    const state = states[ch.id];
    const last = state?.lastReadTs ?? "1970-01-01T00:00:00.000Z";
    let count = 0;
    const mode = notifyModeOf(s, ch, memberId);
    if (mode !== "none") {
      for (const m of s.messages) {
        if (m.channelId !== ch.id) continue;
        if (m.authorId === memberId || m.ephemeralTo) continue;
        if (m.ts <= last) continue;
        if (mode === "mentions") {
          const mentioned = ch.guildId === null || m.mentions.includes(memberId) || m.mentions.includes("everyone");
          if (!mentioned) continue;
        }
        count++;
      }
    }
    out[ch.id] = count;
  }
  return out;
}

export function getThreadsForChannel(s: Store, channelId: string): Channel[] {
  return s.channels.filter((c) => c.type === "thread" && c.parentId === channelId);
}

export function getBootstrap(viewerId = ME) {
  const s = getStore();
  const userId = s.members.some((m) => m.id === viewerId) ? viewerId : ME;
  const settings = getSettings(s, userId);
  const guildPermissions: Record<string, string[]> = {};
  for (const guild of s.guilds) {
    guildPermissions[guild.id] = PERMISSION_KEYS.filter((k) => guildPermission(s, guild.id, userId, k));
  }
  const channelPermissions: Record<string, string[]> = {};
  for (const ch of s.channels) {
    if (!ch.guildId) {
      const hidden = (settings.hiddenDms ?? []).includes(ch.id);
      channelPermissions[ch.id] = (ch.recipientIds ?? []).includes(userId) && !hidden ? [...PERMISSION_KEYS] : [];
    } else if (isGuildMember(s, ch.guildId, userId)) {
      channelPermissions[ch.id] = PERMISSION_KEYS.filter((k) => tracePermission(s, userId, ch.id, k).effective);
    } else {
      channelPermissions[ch.id] = [];
    }
  }
  const myRoleMembership: Record<string, string[]> = {};
  for (const r of s.roles) {
    if (r.memberIds.includes(userId)) myRoleMembership[r.id] = [...r.memberIds];
  }
  return {
    channels: s.channels,
    members: s.members,
    me: userId,
    guilds: s.guilds,
    categories: s.categories,
    roles: s.roles,
    overwrites: s.overwrites,
    invites: s.invites,
    bans: s.bans,
    auditLog: s.auditLog,
    webhooks: s.webhooks,
    bots: s.bots,
    emojis: s.emojis,
    stickers: s.stickers,
    friends: s.friends,
    readStates: s.readStates[userId] ?? {},
    notifications: s.notifications.filter((n) => n.userId === userId),
    settings,
    commands: s.commands,
    appCommands: (s.appCommands ?? []).map((c) => ({ ...c, botName: getMember(s, c.botId)?.name ?? "Bot" })),
    automod: s.automod ?? {},
    timeouts: (s.timeouts ?? []).filter((t) => t.until > new Date().toISOString()),
    unreadByChannel: getUnreadMap(s, userId),
    mentionsByChannel: getMentionMap(s, userId),
    events: s.events ?? [],
    screening: Object.fromEntries(
      s.guilds.map((g0) => [
        g0.id,
        {
          enabled: !!g0.screening?.enabled,
          rules: g0.screening?.rules ?? [],
          accepted: !g0.screening?.enabled || (s.screeningAccepted[g0.id] ?? []).includes(userId),
        },
      ]),
    ),
    myGuildIds: s.guilds.filter((g0) => isGuildMember(s, g0.id, userId)).map((g0) => g0.id),
    guildPermissions,
    channelPermissions,
    myRoleMembership,
  };
}

/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */

export function getMessages(channelId: string, viewerId = ME): MessageView[] {
  const s = getStore();
  const blocked = s.settings[viewerId]?.blocked ?? [];
  return s.messages
    .filter((m) => m.channelId === channelId && !blocked.includes(m.authorId) && (!m.ephemeralTo || m.ephemeralTo === viewerId))
    .sort((a, b) => a.ts.localeCompare(b.ts))
    .map((m) => viewMessage(m, viewerId));
}

export function getPinnedMessages(channelId: string, viewerId = ME): MessageView[] {
  return getMessages(channelId, viewerId).filter((m) => m.pinned);
}

export type AddMessageInput = {
  channelId: string;
  authorId: string;
  text: string;
  kind?: "text" | "action";
  replyToId?: string;
  attachments?: unknown;
  webhookId?: string;
  components?: unknown;
  stickerId?: string;
  forwardedFrom?: Message["forwardedFrom"];
  /** Skip permission checks (used by webhook execution after its own check). */
  trusted?: boolean;
  /** Ephemeral: only this user sees the message (no notifications, sent only to them). */
  ephemeralTo?: string;
};

export function addMessage(input: AddMessageInput): Message {
  const s = getStore();
  const ch = requireChannel(s, input.channelId);
  if (!input.trusted) {
    // Voice channels also have a text chat (shown under the call panel).
    requireChannelPerm(s, input.channelId, input.authorId, "SEND_MESSAGES");
  }
  if (ch.type === "thread" && ch.archived) throw new ApiError(403, "This thread is archived");
  const text = (input.text ?? "").trim().slice(0, 4000);
  if (!input.trusted && ch.guildId) {
    if (needsScreening(s, ch.guildId, input.authorId)) throw new ApiError(403, "Accept the server rules before posting");
    requireNotTimedOut(s, ch.guildId, input.authorId);
    runAutoMod(s, ch, input.authorId, text);
  }
  if (!input.trusted && ch.guildId === null) {
    // Direct messages: a blocked user cannot write to the person who blocked them.
    const blockedBy = (ch.recipientIds ?? []).filter(
      (uid) => uid !== input.authorId && (s.settings[uid]?.blocked ?? []).includes(input.authorId),
    );
    if (blockedBy.length > 0) throw new ApiError(403, "You cannot message this user");
  }
  const attachments = normalizeAttachments(input.attachments);
  const components = input.components !== undefined ? normalizeComponents(input.components) : undefined;
  let stickerId: string | undefined;
  if (input.stickerId) {
    const stk = s.stickers.find((x) => x.id === input.stickerId);
    if (!stk || (ch.guildId && stk.guildId !== ch.guildId)) throw new ApiError(400, "Sticker not found in this server");
    stickerId = stk.id;
  }
  if (!text && attachments.length === 0 && !stickerId && !(components && components.length > 0)) {
    throw new ApiError(400, "Message text or an attachment is required");
  }
  if (attachments.length > 0 && !input.trusted) {
    requireChannelPerm(s, input.channelId, input.authorId, "ATTACH_FILES");
  }
  if (input.replyToId) {
    const parent = s.messages.find((m) => m.id === input.replyToId && m.channelId === input.channelId);
    if (!parent) throw new ApiError(404, "Reply target not found in this channel");
  }
  // Slowmode check (moderators bypass; ephemeral bot replies are trusted)
  if (!input.trusted && !input.ephemeralTo && ch.slowmodeSec && ch.slowmodeSec > 0 && ch.guildId) {
    const canManage = guildPermission(s, ch.guildId, input.authorId, "MANAGE_MESSAGES");
    if (!canManage) {
      const last = [...s.messages]
        .filter((m) => m.channelId === ch.id && m.authorId === input.authorId)
        .sort((a, b) => b.ts.localeCompare(a.ts))[0];
      if (last && Date.now() - new Date(last.ts).getTime() < ch.slowmodeSec * 1000) {
        const wait = Math.ceil((ch.slowmodeSec * 1000 - (Date.now() - new Date(last.ts).getTime())) / 1000);
        throw new ApiError(429, `Slowmode: wait ${wait}s`);
      }
    }
  }
  const mentions = parseMentions(s, text);
  if (mentions.includes("everyone") && ch.guildId && !input.trusted) {
    if (!guildPermission(s, ch.guildId, input.authorId, "MENTION_EVERYONE")) {
      const idx = mentions.indexOf("everyone");
      mentions.splice(idx, 1);
    }
  }
  const embeds = ch.guildId === null || tracePermission(s, input.authorId, ch.id, "EMBED_LINKS").effective ? buildEmbeds(text) : [];
  const msg: Message = {
    id: `m${s.nextId++}`,
    channelId: input.channelId,
    authorId: input.authorId,
    text,
    ts: new Date().toISOString(),
    kind: input.kind,
    reactions: [],
    replyToId: input.replyToId,
    attachments,
    embeds,
    mentions,
    webhookId: input.webhookId,
    components: components && components.length ? components : undefined,
    stickerId,
    forwardedFrom: input.forwardedFrom,
    ephemeralTo: input.ephemeralTo,
  };
  s.messages.push(msg);
  // Ephemeral messages never notify anyone (the reply is already shown to its user).
  if (msg.ephemeralTo) {
    const notifBefore = s.notifications.length;
    void notifBefore;
  }
  // A new DM message reopens the DM for its recipients.
  if (ch.guildId === null) {
    for (const uid of ch.recipientIds ?? []) {
      const stg = s.settings[uid];
      if (stg?.hiddenDms?.includes(ch.id)) stg.hiddenDms = stg.hiddenDms.filter((x) => x !== ch.id);
    }
  }
  const notifStart = s.notifications.length;
  // Notifications for mentioned users, DM recipients and reply targets
  for (const uid of msg.ephemeralTo ? [] : mentions) {
    if (uid === input.authorId || uid === "everyone") continue;
    s.notifications.push({
      id: nextId(s, "n"),
      userId: uid,
      channelId: ch.id,
      messageId: msg.id,
      kind: "mention",
      text: `${getMember(s, input.authorId)?.name ?? "Someone"} mentioned you in ${ch.guildId ? `#${ch.name}` : "a DM"}`,
      ts: msg.ts,
      read: false,
    });
  }
  if (ch.guildId === null && !msg.ephemeralTo) {
    for (const uid of ch.recipientIds ?? []) {
      if (uid === input.authorId) continue;
      s.notifications.push({
        id: nextId(s, "n"),
        userId: uid,
        channelId: ch.id,
        messageId: msg.id,
        kind: "dm",
        text: `New message from ${getMember(s, input.authorId)?.name ?? "Someone"} in ${ch.dm ? `@${ch.name}` : ch.name}`,
        ts: msg.ts,
        read: false,
      });
    }
  }
  const replyTarget = input.replyToId ? s.messages.find((m) => m.id === input.replyToId) : null;
  if (replyTarget && replyTarget.authorId !== input.authorId && !msg.ephemeralTo) {
    s.notifications.push({
      id: nextId(s, "n"),
      userId: replyTarget.authorId,
      channelId: ch.id,
      messageId: msg.id,
      kind: "reply",
      text: `${getMember(s, input.authorId)?.name ?? "Someone"} replied to you in ${ch.guildId ? `#${ch.name}` : "a DM"}`,
      ts: msg.ts,
      read: false,
    });
  }
  // Respect per-channel mute: muted channels do not create notifications.
  if (ch.guildId !== null) {
    const muted = new Set(guildMemberIds(s, ch.guildId).filter((uid) => notifyModeOf(s, ch, uid) === "none"));
    if (muted.size) s.notifications = s.notifications.filter((n, idx) => idx < notifStart || n.channelId !== ch.id || !muted.has(n.userId));
  }
  for (const n of s.notifications.slice(notifStart)) {
    publish({ type: "notification", to: [n.userId], data: n });
    // Push only when the user has no open app (no live event stream) and has subscribed devices.
    if (!hasSubscriber(n.userId)) {
      const subs = (s.pushSubscriptions ?? []).filter((p) => p.userId === n.userId);
      if (subs.length > 0) void deliverPush(s, n, subs).catch(() => {});
    }
  }
  // Sender's own mention flag stays cleared for this channel when they post.
  const selfState = s.readStates[input.authorId]?.[ch.id];
  if (selfState) selfState.mentions = 0;
  s.nextId++;
  persist(s);
  publish({ type: "message.create", to: msg.ephemeralTo ? [msg.ephemeralTo] : undefined, guildId: ch.guildId, channelId: ch.id, data: { message: msg } });
  return msg;
}

export function editMessage(messageId: string, text: string, editorId: string, components?: unknown): Message {
  const s = getStore();
  const msg = s.messages.find((m) => m.id === messageId);
  if (!msg) throw new ApiError(404, "Message not found");
  const ch = requireChannel(s, msg.channelId);
  const canManage = !!ch.guildId && guildPermission(s, ch.guildId, editorId, "MANAGE_MESSAGES");
  if (msg.authorId !== editorId && !canManage) throw new ApiError(403, "You can only edit your own messages");
  const clean = (text ?? "").trim().slice(0, 4000);
  if (!clean && components === undefined) throw new ApiError(400, "Message text is required");
  if (clean) {
    msg.text = clean;
    msg.mentions = parseMentions(s, clean);
    msg.embeds = ch.guildId === null || tracePermission(s, editorId, ch.id, "EMBED_LINKS").effective ? buildEmbeds(clean) : [];
  }
  if (components !== undefined) {
    if (msg.authorId !== editorId || !getMember(s, editorId)?.bot) throw new ApiError(403, "Only the bot that sent this message can change its components");
    msg.components = normalizeComponents(components);
  }
  msg.editedAt = new Date().toISOString();
  persist(s);
  publish({ type: "message.update", guildId: ch.guildId, channelId: ch.id, data: { message: viewMessage(msg, editorId) } });
  return msg;
}

export function deleteMessage(messageId: string, editorId: string): void {
  const s = getStore();
  const msg = s.messages.find((m) => m.id === messageId);
  if (!msg) throw new ApiError(404, "Message not found");
  const ch = requireChannel(s, msg.channelId);
  const canManage = !!ch.guildId && guildPermission(s, ch.guildId, editorId, "MANAGE_MESSAGES");
  if (msg.authorId !== editorId && !canManage) throw new ApiError(403, "You can only delete your own messages");
  s.messages = s.messages.filter((m) => m.id !== messageId);
  // Also remove replies' dangling links
  for (const m of s.messages) if (m.replyToId === messageId) m.replyToId = undefined;
  s.notifications = s.notifications.filter((n) => n.messageId !== messageId);
  persist(s);
  publish({ type: "message.delete", guildId: ch.guildId, channelId: ch.id, data: { messageId, channelId: ch.id } });
}

export function toggleReaction(messageId: string, emoji: string, userId = ME): Message {
  const s = getStore();
  const msg = s.messages.find((m) => m.id === messageId);
  if (!msg) throw new ApiError(404, "Message not found");
  const ch = requireChannel(s, msg.channelId);
  if (ch.type === "thread" && ch.archived) throw new ApiError(403, "This thread is archived");
  if (ch.guildId) {
    requireChannelPerm(s, ch.id, userId, "ADD_REACTIONS");
    if (needsScreening(s, ch.guildId, userId)) throw new ApiError(403, "Accept the server rules before posting");
    requireNotTimedOut(s, ch.guildId, userId);
  } else if (!canAccessChannel(s, userId, ch.id)) throw new ApiError(403, "You cannot view this channel");
  const clean = emoji.slice(0, 32);
  const r = msg.reactions.find((x) => x.emoji === clean);
  if (!r) {
    msg.reactions.push({ emoji: clean, users: [userId] });
  } else if (r.users.includes(userId)) {
    r.users = r.users.filter((u) => u !== userId);
    if (r.users.length === 0) msg.reactions = msg.reactions.filter((x) => x !== r);
  } else {
    r.users.push(userId);
  }
  persist(s);
  publish({ type: "message.reaction", guildId: ch.guildId, channelId: ch.id, data: { message: msg } });
  return msg;
}

export function setPinned(messageId: string, pinned: boolean, actorId = ME): Message {
  const s = getStore();
  const msg = s.messages.find((m) => m.id === messageId);
  if (!msg) throw new ApiError(404, "Message not found");
  const ch = requireChannel(s, msg.channelId);
  if (ch.guildId) {
    requireChannelPerm(s, ch.id, actorId, pinned ? "PIN_MESSAGES" : "MANAGE_MESSAGES");
  } else if (!canAccessChannel(s, actorId, ch.id)) {
    throw new ApiError(403, "You cannot view this channel");
  }
  msg.pinned = pinned;
  persist(s);
  publish({ type: "message.pin", guildId: ch.guildId, channelId: ch.id, data: { messageId, pinned, channelId: ch.id } });
  return msg;
}

/* ------------------------------------------------------------------ */
/* Read state, typing, presence                                        */
/* ------------------------------------------------------------------ */

export function markRead(channelId: string, userId = ME): ReadState {
  const s = getStore();
  requireChannel(s, channelId);
  s.readStates[userId] ??= {};
  const state: ReadState = { lastReadTs: new Date().toISOString(), lastReadId: undefined, mentions: 0 };
  s.readStates[userId][channelId] = state;
  // Mark notifications for this channel read
  for (const n of s.notifications) if (n.userId === userId && n.channelId === channelId) n.read = true;
  persist(s);
  return state;
}

export function setTyping(channelId: string, userId = ME): void {
  const s = getStore();
  if (!canAccessChannel(s, userId, channelId)) return;
  const settings = getSettings(s, userId);
  if (!settings.privacy.typingIndicator) return;
  g.__nexusTyping ??= [];
  const list = g.__nexusTyping.filter((t) => !(t.channelId === channelId && t.userId === userId));
  list.push({ channelId, userId, until: Date.now() + 8000 });
  g.__nexusTyping = list;
  const ch = s.channels.find((c) => c.id === channelId);
  publish({ type: "typing", guildId: ch?.guildId ?? null, channelId, data: { channelId, userId, until: Date.now() + 8000 } });
}

export function getTyping(channelId: string, viewerId = ME): Array<{ id: string; name: string; color: string }> {
  const s = getStore();
  const now = Date.now();
  g.__nexusTyping = (g.__nexusTyping ?? []).filter((t) => t.until > now);
  return g.__nexusTyping
    .filter((t) => t.channelId === channelId && t.userId !== viewerId)
    .map((t) => getMember(s, t.userId))
    .filter((m): m is Member => !!m)
    .map((m) => ({ id: m.id, name: m.name, color: m.color }));
}

export function setPresence(userId: string, presence: Presence, customStatus?: string): Member {
  const s = getStore();
  const m = getMember(s, userId);
  if (!m) throw new ApiError(404, "Member not found");
  m.presence = presence;
  m.online = presence !== "offline";
  if (customStatus !== undefined) m.status = customStatus.slice(0, 80);
  if (userId === ME) {
    const st = getSettings(s, ME);
    st.status = presence;
    if (customStatus !== undefined) st.customStatus = customStatus.slice(0, 80);
  }
  persist(s);
  publish({ type: "presence", data: { member: m } });
  return m;
}

/* ------------------------------------------------------------------ */
/* Guilds / channels / categories                                      */
/* ------------------------------------------------------------------ */

export function listGuildsFor(memberId = ME): Guild[] {
  const s = getStore();
  return s.guilds.filter((guild) => isGuildMember(s, guild.id, memberId));
}

const GUILD_TEMPLATES: Record<string, Array<{ category: string; channels: Array<{ name: string; type: ChannelType; topic?: string }> }>> = {
  gaming: [
    { category: "Text Channels", channels: [{ name: "general", type: "text", topic: "Welcome to the server" }, { name: "clips", type: "text", topic: "Share your best moments" }, { name: "find-a-game", type: "text", topic: "Find people to play with" }] },
    { category: "Voice Channels", channels: [{ name: "Lounge", type: "voice" }, { name: "Game Night", type: "voice" }] },
  ],
  friends: [
    { category: "Text Channels", channels: [{ name: "general", type: "text", topic: "Welcome to the server" }, { name: "off-topic", type: "text" }, { name: "plans", type: "text" }] },
    { category: "Voice Channels", channels: [{ name: "Lounge", type: "voice" }] },
  ],
  study: [
    { category: "Text Channels", channels: [{ name: "general", type: "text", topic: "Welcome to the server" }, { name: "resources", type: "text" }, { name: "questions", type: "text" }] },
    { category: "Voice Channels", channels: [{ name: "Study Room", type: "voice" }] },
  ],
  community: [
    { category: "Text Channels", channels: [{ name: "general", type: "text", topic: "Welcome to the server" }, { name: "announcements", type: "announcement", topic: "Server news" }, { name: "introductions", type: "text" }] },
    { category: "Voice Channels", channels: [{ name: "Lounge", type: "voice" }, { name: "Community Call", type: "voice" }] },
  ],
};

export function createGuild(input: { name: string; ownerId?: string; icon?: string; color?: string; template?: string }): Guild {
  const s = getStore();
  const ownerId = input.ownerId ?? ME;
  const name = (input.name ?? "").trim().slice(0, 60);
  if (!name) throw new ApiError(400, "Server name is required");
  const id = nextId(s, "g");
  const guild: Guild = {
    id,
    name,
    icon: (input.icon ?? name.slice(0, 1).toUpperCase()).slice(0, 4),
    color: input.color ?? "#5865f2",
    ownerId,
    description: "",
    createdAt: new Date().toISOString(),
  };
  s.guilds.push(guild);
  s.roles.push({
    id,
    guildId: id,
    name: "@everyone",
    color: "#99aab5",
    position: 0,
    permissions: ["VIEW_CHANNEL", "SEND_MESSAGES", "READ_MESSAGE_HISTORY", "ADD_REACTIONS", "ATTACH_FILES", "EMBED_LINKS", "CHANGE_NICKNAME", "CREATE_THREADS", "CREATE_INVITES"],
    memberIds: [ownerId],
    hoist: false,
    mentionable: false,
    managed: true,
  });
  s.roles.push({
    id: nextId(s, "r"),
    guildId: id,
    name: "Owner",
    color: "#f59e0b",
    position: 1,
    permissions: ["ADMINISTRATOR"],
    memberIds: [ownerId],
    hoist: true,
    mentionable: true,
  });
  const cat: Category = { id: nextId(s, "cat"), guildId: id, name: "Text Channels", position: 0 };
  s.categories.push(cat);
  const ch: Channel = {
    id: nextId(s, "c"),
    guildId: id,
    name: "general",
    topic: "Welcome to the server",
    type: "text",
    categoryId: cat.id,
    position: 0,
    unread: 0,
  };
  s.channels.push(ch);
  const template = GUILD_TEMPLATES[input.template ?? ""];
  if (template) {
    // Replace the default single category with the template layout.
    s.categories = s.categories.filter((c0) => c0.guildId !== id);
    s.channels = s.channels.filter((c0) => c0.guildId !== id);
    let catPos = 0;
    for (const group of template) {
      const tcat: Category = { id: nextId(s, "cat"), guildId: id, name: group.category, position: catPos++ };
      s.categories.push(tcat);
      let chPos = 0;
      for (const c of group.channels) {
        s.channels.push({
          id: nextId(s, "c"),
          guildId: id,
          name: c.name,
          topic: c.topic ?? "",
          type: c.type,
          categoryId: tcat.id,
          position: chPos++,
          unread: 0,
        });
      }
    }
  }
  addAudit(s, id, ownerId, "GUILD_CREATE", name, input.template ? `template: ${input.template}` : undefined);
  persist(s);
  publish({ type: "guild.update", guildId: id });
  return guild;
}

export function updateGuild(
  guildId: string,
  patch: Partial<Pick<Guild, "name" | "icon" | "description" | "color" | "discoverable" | "tags">>,
  actorId = ME,
): Guild {
  const s = getStore();
  const guild = requireGuildPerm(s, guildId, actorId, "MANAGE_GUILD");
  if (patch.name !== undefined) {
    const name = patch.name.trim().slice(0, 60);
    if (!name) throw new ApiError(400, "Server name is required");
    guild.name = name;
  }
  if (patch.icon !== undefined) guild.icon = (patch.icon ?? "").slice(0, 4) || null;
  if (patch.description !== undefined) guild.description = patch.description.slice(0, 200);
  if (patch.color !== undefined) guild.color = patch.color.slice(0, 20);
  if (patch.discoverable !== undefined) guild.discoverable = !!patch.discoverable;
  if (patch.tags !== undefined) {
    guild.tags = Array.isArray(patch.tags)
      ? [...new Set(patch.tags.filter((t): t is string => typeof t === "string").map((t) => t.trim().toLowerCase().slice(0, 24)).filter(Boolean))].slice(0, 10)
      : [];
  }
  addAudit(s, guildId, actorId, "GUILD_UPDATE", guild.name);
  persist(s);
  publish({ type: "guild.update", guildId });
  return guild;
}

export function deleteGuild(guildId: string, actorId = ME): void {
  const s = getStore();
  const guild = requireGuild(s, guildId);
  if (guild.ownerId !== actorId) throw new ApiError(403, "Only the server owner can delete this server");
  s.guilds = s.guilds.filter((x) => x.id !== guildId);
  const channelIds = new Set(s.channels.filter((c) => c.guildId === guildId).map((c) => c.id));
  s.channels = s.channels.filter((c) => c.guildId !== guildId);
  s.categories = s.categories.filter((c) => c.guildId !== guildId);
  s.roles = s.roles.filter((r) => r.guildId !== guildId);
  s.overwrites = s.overwrites.filter((o) => o.guildId !== guildId);
  s.messages = s.messages.filter((m) => !channelIds.has(m.channelId));
  s.invites = s.invites.filter((i) => i.guildId !== guildId);
  s.bans = s.bans.filter((b) => b.guildId !== guildId);
  s.webhooks = s.webhooks.filter((w) => w.guildId !== guildId);
  s.emojis = s.emojis.filter((e) => e.guildId !== guildId);
  s.stickers = s.stickers.filter((e) => e.guildId !== guildId);
  s.auditLog = s.auditLog.filter((a) => a.guildId !== guildId);
  for (const bot of s.bots) bot.guildIds = bot.guildIds.filter((id) => id !== guildId);
  persist(s);
  publish({ type: "guild.delete", guildId });
}

export function leaveGuild(guildId: string, memberId = ME): void {
  const s = getStore();
  const guild = requireGuild(s, guildId);
  if (guild.ownerId === memberId) throw new ApiError(400, "The owner cannot leave the server");
  for (const r of s.roles) if (r.guildId === guildId) r.memberIds = r.memberIds.filter((id) => id !== memberId);
  persist(s);
  publish({ type: "guild.update", guildId });
}

export function createChannel(
  guildId: string,
  input: { name: string; type?: ChannelType; categoryId?: string | null; topic?: string; slowmodeSec?: number; actorId?: string },
): Channel {
  const s = getStore();
  const actorId = input.actorId ?? ME;
  const guild = requireGuildPerm(s, guildId, actorId, "MANAGE_CHANNELS");
  const name = (input.name ?? "").trim().toLowerCase().replace(/[^a-z0-9-_ ]/g, "").replace(/\s+/g, "-").slice(0, 40);
  if (!name) throw new ApiError(400, "Channel name is required");
  const type: ChannelType =
    input.type === "voice" || input.type === "announcement" || input.type === "forum" || input.type === "stage" ? input.type : "text";
  if (input.categoryId) {
    const cat = s.categories.find((c) => c.id === input.categoryId && c.guildId === guildId);
    if (!cat) throw new ApiError(404, "Category not found");
  }
  const position = s.channels.filter((c) => c.guildId === guildId && c.categoryId === (input.categoryId ?? null)).length;
  const ch: Channel = {
    id: nextId(s, type === "voice" ? "vc" : "c"),
    guildId,
    name,
    topic: (input.topic ?? "").slice(0, 200),
    type,
    categoryId: input.categoryId ?? null,
    position,
    slowmodeSec: Math.max(0, Math.min(21600, input.slowmodeSec ?? 0)),
    ...(type === "forum" ? { forumTags: [], forumSort: "activity" as const } : {}),
    unread: 0,
  };
  s.channels.push(ch);
  addAudit(s, guildId, actorId, "CHANNEL_CREATE", `${type === "voice" || type === "stage" ? "🔊" : "#"}${name}`);
  persist(s);
  publish({ type: "channel.update", guildId });
  return ch;
}

export function createCategory(guildId: string, name: string, actorId = ME): Category {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_CHANNELS");
  const clean = name.trim().slice(0, 60);
  if (!clean) throw new ApiError(400, "Category name is required");
  const cat: Category = { id: nextId(s, "cat"), guildId, name: clean, position: s.categories.filter((c) => c.guildId === guildId).length };
  s.categories.push(cat);
  addAudit(s, guildId, actorId, "CATEGORY_CREATE", clean);
  persist(s);
  publish({ type: "channel.update", guildId });
  return cat;
}

export function updateChannel(
  channelId: string,
  patch: {
    name?: string;
    topic?: string;
    slowmodeSec?: number;
    categoryId?: string | null;
    nsfw?: boolean;
    forumTags?: string[];
    forumSort?: "latest" | "activity";
    forumArchiveHours?: number;
    threadTags?: string[];
  },
  actorId = ME,
): Channel {
  const s = getStore();
  const ch = requireChannel(s, channelId);
  if (!ch.guildId) throw new ApiError(400, "DM channels cannot be edited");
  if (ch.type === "thread") {
    requireChannelPerm(s, channelId, actorId, "MANAGE_THREADS");
  } else {
    requireGuildPerm(s, ch.guildId, actorId, "MANAGE_CHANNELS");
  }
  if (patch.name !== undefined) {
    const name = patch.name.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40);
    if (!name) throw new ApiError(400, "Channel name is required");
    addAudit(s, ch.guildId, actorId, "CHANNEL_UPDATE", `#${ch.name} → #${name}`);
    ch.name = name;
  }
  if (patch.topic !== undefined) ch.topic = patch.topic.slice(0, 200);
  if (patch.slowmodeSec !== undefined) ch.slowmodeSec = Math.max(0, Math.min(21600, Number(patch.slowmodeSec) || 0));
  if (patch.nsfw !== undefined) ch.nsfw = !!patch.nsfw;
  if (patch.forumTags !== undefined) {
    if (ch.type !== "forum") throw new ApiError(400, "Only forum channels have tags");
    const tags = [...new Set((Array.isArray(patch.forumTags) ? patch.forumTags : []).map((t) => String(t).trim().slice(0, 20)).filter(Boolean))].slice(0, 20);
    ch.forumTags = tags;
    addAudit(s, ch.guildId, actorId, "CHANNEL_UPDATE", `#${ch.name} tags`, tags.join(", ") || "none");
  }
  if (patch.forumSort !== undefined) {
    if (patch.forumSort !== "latest" && patch.forumSort !== "activity") throw new ApiError(400, "forumSort must be latest or activity");
    ch.forumSort = patch.forumSort;
  }
  if (patch.forumArchiveHours !== undefined) {
    if (ch.type !== "forum") throw new ApiError(400, "Only forum channels have auto-archive");
    const hours = Number(patch.forumArchiveHours);
    if (!Number.isFinite(hours) || hours < 0) throw new ApiError(400, "forumArchiveHours must be 0 or more hours");
    ch.forumArchiveHours = Math.min(24 * 365, Math.round(hours));
    addAudit(s, ch.guildId, actorId, "CHANNEL_UPDATE", `#${ch.name} auto-archive`, ch.forumArchiveHours ? `${ch.forumArchiveHours} hours` : "off");
  }
  if (patch.threadTags !== undefined) {
    if (ch.type !== "text" && ch.type !== "announcement") throw new ApiError(400, "Only text and announcement channels have thread tags");
    const list = [...new Set((Array.isArray(patch.threadTags) ? patch.threadTags : []).map((t) => String(t).trim().slice(0, 24)).filter(Boolean))].slice(0, 20);
    ch.threadTags = list;
    addAudit(s, ch.guildId, actorId, "CHANNEL_UPDATE", `#${ch.name} thread tags`, list.join(", ") || "any");
  }
  if (patch.categoryId !== undefined) {
    if (patch.categoryId && !s.categories.some((c) => c.id === patch.categoryId && c.guildId === ch.guildId)) {
      throw new ApiError(404, "Category not found");
    }
    ch.categoryId = patch.categoryId;
  }
  persist(s);
  publish({ type: "channel.update", guildId: ch.guildId });
  return ch;
}

export function updateCategory(categoryId: string, patch: { name?: string }, actorId = ME): Category {
  const s = getStore();
  const cat = s.categories.find((c) => c.id === categoryId);
  if (!cat) throw new ApiError(404, "Category not found");
  requireGuildPerm(s, cat.guildId, actorId, "MANAGE_CHANNELS");
  if (patch.name !== undefined) {
    const name = patch.name.trim().slice(0, 60);
    if (!name) throw new ApiError(400, "Category name is required");
    cat.name = name;
  }
  addAudit(s, cat.guildId, actorId, "CATEGORY_UPDATE", cat.name);
  persist(s);
  publish({ type: "channel.update", guildId: cat.guildId });
  return cat;
}

export function deleteChannel(channelId: string, actorId = ME): void {
  const s = getStore();
  const ch = requireChannel(s, channelId);
  if (!ch.guildId) throw new ApiError(400, "DM channels cannot be deleted here");
  if (ch.type === "thread") {
    requireChannelPerm(s, channelId, actorId, "MANAGE_THREADS");
  } else {
    requireGuildPerm(s, ch.guildId, actorId, "MANAGE_CHANNELS");
  }
  s.channels = s.channels.filter((c) => c.id !== channelId && c.parentId !== channelId);
  s.overwrites = s.overwrites.filter((o) => o.channelId !== channelId);
  s.messages = s.messages.filter((m) => m.channelId !== channelId);
  s.webhooks = s.webhooks.filter((w) => w.channelId !== channelId);
  s.invites = s.invites.filter((i) => i.channelId !== channelId);
  addAudit(s, ch.guildId, actorId, "CHANNEL_DELETE", `#${ch.name}`);
  persist(s);
  publish({ type: "channel.update", guildId: ch.guildId });
}

export function deleteCategory(categoryId: string, actorId = ME): void {
  const s = getStore();
  const cat = s.categories.find((c) => c.id === categoryId);
  if (!cat) throw new ApiError(404, "Category not found");
  requireGuildPerm(s, cat.guildId, actorId, "MANAGE_CHANNELS");
  s.categories = s.categories.filter((c) => c.id !== categoryId);
  for (const ch of s.channels) if (ch.categoryId === categoryId) ch.categoryId = null;
  s.overwrites = s.overwrites.filter((o) => o.channelId !== categoryId);
  addAudit(s, cat.guildId, actorId, "CATEGORY_DELETE", cat.name);
  persist(s);
  publish({ type: "channel.update", guildId: cat.guildId });
}

/* ------------------------------------------------------------------ */
/* Threads                                                             */
/* ------------------------------------------------------------------ */

export function createThread(channelId: string, input: { name: string; messageId?: string; actorId?: string; tags?: string[] }): Channel {
  const s = getStore();
  const actorId = input.actorId ?? ME;
  const parent = requireChannel(s, channelId);
  requireChannelPerm(s, channelId, actorId, "CREATE_THREADS");
  const name = (input.name ?? "").trim().slice(0, 80);
  if (!name) throw new ApiError(400, "Thread name is required");
  let tags: string[] | undefined;
  const seenTags = new Set<string>();
  const cleanTags: string[] = [];
  for (const raw of input.tags ?? []) {
    const t = String(raw).trim().slice(0, 24);
    if (!t || seenTags.has(t.toLowerCase())) continue;
    seenTags.add(t.toLowerCase());
    cleanTags.push(t);
  }
  cleanTags.splice(5);
  if (parent.type === "forum") {
    const allowed = parent.forumTags ?? [];
    tags = cleanTags.filter((t) => allowed.includes(t));
  } else if (cleanTags.length > 0) {
    const allowed = parent.threadTags ?? [];
    const picked = allowed.length > 0 ? cleanTags.filter((t) => allowed.includes(t)) : cleanTags;
    if (picked.length > 0) tags = picked;
  }
  const thread: Channel = {
    id: nextId(s, "t"),
    guildId: parent.guildId,
    name,
    topic: "",
    type: "thread",
    parentId: parent.id,
    categoryId: parent.categoryId ?? null,
    ownerId: actorId,
    members: [actorId],
    position: getThreadsForChannel(s, parent.id).length,
    unread: 0,
    createdAt: new Date().toISOString(),
    ...(tags ? { tags } : {}),
  };
  s.channels.push(thread);
  if (input.messageId) {
    const msg = s.messages.find((m) => m.id === input.messageId && m.channelId === parent.id);
    if (msg) {
      s.messages.push({
        id: `m${s.nextId++}`,
        channelId: thread.id,
        authorId: msg.authorId,
        text: msg.text,
        ts: msg.ts,
        kind: msg.kind,
        reactions: [],
        attachments: msg.attachments,
        embeds: msg.embeds,
        mentions: [],
        replyToId: undefined,
      });
    }
  }
  addAudit(s, parent.guildId!, actorId, "THREAD_CREATE", name);
  persist(s);
  publish({ type: "thread.create", guildId: parent.guildId, channelId: parent.id, data: { thread } });
  return thread;
}

export function joinThread(threadId: string, memberId = ME): Channel {
  const s = getStore();
  const thread = requireChannel(s, threadId);
  if (thread.type !== "thread") throw new ApiError(400, "Not a thread");
  requireChannelPerm(s, thread.parentId ?? threadId, memberId, "VIEW_CHANNEL");
  thread.members ??= [];
  if (!thread.members.includes(memberId)) thread.members.push(memberId);
  persist(s);
  publish({ type: "thread.update", guildId: thread.guildId, channelId: thread.parentId ?? thread.id, data: { thread } });
  return thread;
}

/* ------------------------------------------------------------------ */
/* Roles + permissions                                                 */
/* ------------------------------------------------------------------ */

export function listRoles(guildId: string): Role[] {
  const s = getStore();
  requireGuild(s, guildId);
  return s.roles.filter((r) => r.guildId === guildId).sort((a, b) => b.position - a.position);
}

export function createRole(guildId: string, input: { name: string; color?: string; permissions?: string[]; actorId?: string }): Role {
  const s = getStore();
  const actorId = input.actorId ?? ME;
  requireGuildPerm(s, guildId, actorId, "MANAGE_ROLES");
  const name = (input.name ?? "").trim().slice(0, 60);
  if (!name) throw new ApiError(400, "Role name is required");
  const role: Role = {
    id: nextId(s, "r"),
    guildId,
    name,
    color: (input.color ?? "#99aab5").slice(0, 20),
    position: Math.max(0, ...s.roles.filter((r) => r.guildId === guildId).map((r) => r.position)) + 1,
    permissions: Array.isArray(input.permissions) ? input.permissions.filter((p) => typeof p === "string") : [],
    memberIds: [],
    hoist: false,
    mentionable: false,
  };
  s.roles.push(role);
  addAudit(s, guildId, actorId, "ROLE_CREATE", role.name);
  persist(s);
  publish({ type: "permissions.update", guildId });
  return role;
}

export function updateRole(
  roleId: string,
  patch: { name?: string; color?: string; hoist?: boolean; mentionable?: boolean; permissions?: string[] },
  actorId = ME,
): Role {
  const s = getStore();
  const role = s.roles.find((r) => r.id === roleId);
  if (!role) throw new ApiError(404, "Role not found");
  requireGuildPerm(s, role.guildId, actorId, "MANAGE_ROLES");
  if (role.managed) throw new ApiError(403, "Managed roles cannot be edited");
  if (patch.name !== undefined) {
    const name = patch.name.trim().slice(0, 60);
    if (!name) throw new ApiError(400, "Role name is required");
    role.name = name;
  }
  if (patch.color !== undefined) role.color = patch.color.slice(0, 20);
  if (patch.hoist !== undefined) role.hoist = !!patch.hoist;
  if (patch.mentionable !== undefined) role.mentionable = !!patch.mentionable;
  if (patch.permissions !== undefined) {
    role.permissions = [...new Set(patch.permissions.filter((p) => typeof p === "string"))];
    addAudit(s, role.guildId, actorId, "ROLE_UPDATE", role.name, `Permissions: ${role.permissions.length}`);
  }
  persist(s);
  publish({ type: "permissions.update", guildId: role.guildId });
  return role;
}

export function deleteRole(roleId: string, actorId = ME): void {
  const s = getStore();
  const role = s.roles.find((r) => r.id === roleId);
  if (!role) throw new ApiError(404, "Role not found");
  if (role.id === role.guildId) throw new ApiError(400, "The @everyone role cannot be deleted");
  requireGuildPerm(s, role.guildId, actorId, "MANAGE_ROLES");
  // Members on this role are moved to @everyone so they stay in the guild.
  const everyone = s.roles.find((r) => r.id === role.guildId);
  if (everyone) everyone.memberIds = [...new Set([...everyone.memberIds, ...role.memberIds])];
  s.roles = s.roles.filter((r) => r.id !== roleId);
  s.overwrites = s.overwrites.filter((o) => !(o.targetType === "role" && o.targetId === roleId));
  addAudit(s, role.guildId, actorId, "ROLE_DELETE", role.name);
  persist(s);
  publish({ type: "permissions.update", guildId: role.guildId });
}

export function setRoleMember(roleId: string, memberId: string, add: boolean, actorId = ME): Role {
  const s = getStore();
  const role = s.roles.find((r) => r.id === roleId);
  if (!role) throw new ApiError(404, "Role not found");
  requireGuildPerm(s, role.guildId, actorId, "MANAGE_ROLES");
  if (!getMember(s, memberId)) throw new ApiError(404, "Member not found");
  const everyone = s.roles.find((r) => r.id === role.guildId);
  if (role.id !== role.guildId) {
    role.memberIds = add ? [...new Set([...role.memberIds, memberId])] : role.memberIds.filter((id) => id !== memberId);
  }
  if (everyone && memberId !== ME) {
    if (!everyone.memberIds.includes(memberId)) everyone.memberIds.push(memberId);
  }
  addAudit(s, role.guildId, actorId, add ? "ROLE_MEMBER_ADD" : "ROLE_MEMBER_REMOVE", `${role.name} · ${getMember(s, memberId)!.name}`);
  persist(s);
  publish({ type: "permissions.update", guildId: role.guildId });
  return role;
}

export type TriState = "allow" | "deny" | "inherit";

export function getPermissionTrace(channelId: string, memberId = ME): PermissionTrace[] {
  const s = getStore();
  requireChannel(s, channelId);
  return PERMISSION_KEYS.map((k) => tracePermission(s, memberId, channelId, k));
}

export function getOverwrites(targetId: string): PermissionOverwrite[] {
  const s = getStore();
  return s.overwrites.filter((o) => o.channelId === targetId);
}

export function setOverwrite(
  targetId: string,
  input: { targetType: "role" | "member"; targetId: string; perm: string; state: TriState },
  actorId = ME,
): PermissionOverwrite | null {
  const s = getStore();
  const ch = s.channels.find((c) => c.id === targetId);
  const cat = s.categories.find((c) => c.id === targetId);
  const guildId = ch?.guildId ?? cat?.guildId;
  if (!guildId) throw new ApiError(404, "Channel or category not found");
  requireGuildPerm(s, guildId, actorId, "MANAGE_ROLES");
  if (!["allow", "deny", "inherit"].includes(input.state)) throw new ApiError(400, "Invalid state");
  if (!PERMISSION_KEYS.includes(input.perm)) throw new ApiError(400, "Unknown permission");
  if (input.targetType === "member" && !getMember(s, input.targetId)) throw new ApiError(404, "Member not found");
  if (input.targetType === "role" && !s.roles.some((r) => r.id === input.targetId && r.guildId === guildId)) {
    throw new ApiError(404, "Role not found");
  }
  let ow: PermissionOverwrite | undefined = s.overwrites.find(
    (o) => o.channelId === targetId && o.targetType === input.targetType && o.targetId === input.targetId,
  );
  if (!ow) {
    ow = { id: nextId(s, "ow"), guildId, channelId: targetId, targetType: input.targetType, targetId: input.targetId, allow: [], deny: [] };
    s.overwrites.push(ow);
  }
  ow.allow = ow.allow.filter((p) => p !== input.perm);
  ow.deny = ow.deny.filter((p) => p !== input.perm);
  if (input.state === "allow") ow.allow.push(input.perm);
  if (input.state === "deny") ow.deny.push(input.perm);
  if (ow.allow.length === 0 && ow.deny.length === 0) {
    const gone = ow;
    s.overwrites = s.overwrites.filter((o) => o !== gone);
    ow = undefined;
  }
  const targetName =
    input.targetType === "role"
      ? s.roles.find((r) => r.id === input.targetId)?.name ?? input.targetId
      : getMember(s, input.targetId)?.name ?? input.targetId;
  addAudit(s, guildId, actorId, "PERMISSION_UPDATE", `${ch ? "#" + ch.name : cat ? cat.name : targetId} · ${targetName}`, `${input.perm} = ${input.state}`);
  persist(s);
  publish({ type: "permissions.update", guildId });
  return ow ?? null;
}

/** Compute a member's effective permission in a channel (used by the settings UI and tests). */
export function can(memberId: string, channelId: string, perm: string): boolean {
  const s = getStore();
  return hasPermission(s, memberId, channelId, perm);
}

export function channelOverwriteState(targetId: string, targetType: "role" | "member", target: string, perm: string): TriState {
  const s = getStore();
  const o = s.overwrites.find((x) => x.channelId === targetId && x.targetType === targetType && x.targetId === target);
  if (!o) return "inherit";
  if (o.allow.includes(perm)) return "allow";
  if (o.deny.includes(perm)) return "deny";
  return "inherit";
}

export function getAncestors(channelId: string) {
  const s = getStore();
  const ch = requireChannel(s, channelId);
  const anc = getChannelAncestors(s, channelId);
  return {
    server: ch.guildId,
    categoryId: anc.categoryId,
    parentChannelId: anc.channelId && anc.channelId !== channelId ? anc.channelId : null,
  };
}

/* ------------------------------------------------------------------ */
/* Members, kicks, bans, audit                                         */
/* ------------------------------------------------------------------ */

export function guildMembers(guildId: string): Member[] {
  const s = getStore();
  return guildMemberIds(s, guildId)
    .map((id) => getMember(s, id))
    .filter((m): m is Member => !!m);
}

export function kickMember(guildId: string, memberId: string, reason = "", actorId = ME): void {
  const s = getStore();
  const guild = requireGuildPerm(s, guildId, actorId, "KICK_MEMBERS");
  const target = getMember(s, memberId);
  if (!target) throw new ApiError(404, "Member not found");
  if (memberId === guild.ownerId) throw new ApiError(403, "You cannot kick the server owner");
  if (memberId === actorId) throw new ApiError(400, "You cannot kick yourself");
  const actorIsAdmin = guildPermission(s, guildId, actorId, "ADMINISTRATOR");
  if (guildPermission(s, guildId, memberId, "ADMINISTRATOR") && !actorIsAdmin) throw new ApiError(403, "You cannot kick an administrator");
  for (const r of s.roles) if (r.guildId === guildId) r.memberIds = r.memberIds.filter((id) => id !== memberId);
  for (const ch of s.channels) if (ch.guildId === guildId && ch.members) ch.members = ch.members.filter((id) => id !== memberId);
  addAudit(s, guildId, actorId, "KICK_MEMBER", target.name, reason);
  persist(s);
  publish({ type: "member.update", guildId });
}

export function banMember(guildId: string, memberId: string, reason = "", actorId = ME): Ban {
  const s = getStore();
  const guild = requireGuildPerm(s, guildId, actorId, "BAN_MEMBERS");
  const target = getMember(s, memberId);
  const name = target?.name ?? memberId;
  if (target && memberId === guild.ownerId) throw new ApiError(403, "You cannot ban the server owner");
  if (target) {
    for (const r of s.roles) if (r.guildId === guildId) r.memberIds = r.memberIds.filter((id) => id !== memberId);
  }
  const ban: Ban = { guildId, memberId, memberName: name, reason: reason.slice(0, 300), by: actorId, ts: new Date().toISOString() };
  s.bans = s.bans.filter((b) => !(b.guildId === guildId && b.memberId === memberId));
  s.bans.push(ban);
  addAudit(s, guildId, actorId, "BAN_MEMBER", name, reason);
  persist(s);
  publish({ type: "member.update", guildId });
  publish({ type: "ban.update", guildId });
  return ban;
}

export function unbanMember(guildId: string, memberId: string, actorId = ME): void {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "BAN_MEMBERS");
  const ban = s.bans.find((b) => b.guildId === guildId && b.memberId === memberId);
  if (!ban) throw new ApiError(404, "Ban not found");
  s.bans = s.bans.filter((b) => b !== ban);
  addAudit(s, guildId, actorId, "UNBAN_MEMBER", ban.memberName);
  persist(s);
  publish({ type: "ban.update", guildId });
}

export function addAudit(s: Store, guildId: string, actorId: string, action: string, target: string, detail?: string): AuditEntry {
  const entry: AuditEntry = {
    id: nextId(s, "a"),
    guildId,
    actorId,
    action,
    target,
    detail,
    ts: new Date().toISOString(),
  };
  s.auditLog.push(entry);
  if (s.auditLog.length > 500) s.auditLog = s.auditLog.slice(-500);
  return entry;
}

export type AuditFilters = { action?: string; actor?: string; from?: string; to?: string };

function auditRange(filters: AuditFilters): { fromMs: number | null; toMs: number | null } {
  const parse = (v: string | undefined, endOfDay: boolean): number | null => {
    const raw = (v ?? "").trim();
    if (!raw) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const ms = Date.parse(`${raw}T00:00:00`);
      if (!Number.isFinite(ms)) return null;
      return endOfDay ? ms + 24 * 3600 * 1000 - 1 : ms;
    }
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  };
  return { fromMs: parse(filters.from, false), toMs: parse(filters.to, true) };
}

function auditFiltered(guildId: string, actorId: string): Array<{ entry: AuditEntry; index: number }> {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "VIEW_AUDIT_LOG");
  return s.auditLog
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry.guildId === guildId)
    .sort((a, b) => b.entry.ts.localeCompare(a.entry.ts) || b.index - a.index);
}

/** Audit log with optional filters: action type, user (member id) and date range (yyyy-mm-dd or ISO). */
export function getAuditLog(guildId: string, actorId = ME, limit = 50, filters: AuditFilters = {}): AuditEntry[] {
  const { fromMs, toMs } = auditRange(filters);
  const action = (filters.action ?? "").trim().toUpperCase();
  const actor = (filters.actor ?? "").trim();
  return auditFiltered(guildId, actorId)
    .filter(({ entry }) => {
      if (action && entry.action !== action) return false;
      if (actor && entry.actorId !== actor) return false;
      const ts = Date.parse(entry.ts);
      if (fromMs !== null && ts < fromMs) return false;
      if (toMs !== null && ts > toMs) return false;
      return true;
    })
    .slice(0, Math.max(0, limit))
    .map(({ entry }) => entry);
}

/** Distinct action types present in a server's audit log (for the filter dropdown). */
export function getAuditActions(guildId: string, actorId = ME): string[] {
  return [...new Set(auditFiltered(guildId, actorId).map(({ entry }) => entry.action))].sort();
}

function csvCell(value: string): string {
  const v = value ?? "";
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** CSV export of the filtered audit log. */
export function auditLogCsv(guildId: string, actorId = ME, filters: AuditFilters = {}): { filename: string; csv: string } {
  const s = getStore();
  const entries = getAuditLog(guildId, actorId, 100000, filters);
  const guild = s.guilds.find((g) => g.id === guildId);
  const header = ["id", "timestamp", "actor_id", "actor_name", "action", "target", "detail"];
  const rows = entries.map((e) => [
    e.id,
    e.ts,
    e.actorId,
    getMember(s, e.actorId)?.name ?? e.actorId,
    e.action,
    e.target,
    e.detail ?? "",
  ]);
  const csv = [header, ...rows].map((r) => r.map((c) => csvCell(String(c))).join(",")).join("\r\n") + "\r\n";
  const slug = (guild?.name ?? "server").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "server";
  return { filename: `audit-log-${slug}-${new Date().toISOString().slice(0, 10)}.csv`, csv };
}

/* ------------------------------------------------------------------ */
/* Invites                                                             */
/* ------------------------------------------------------------------ */

export function listInvites(guildId: string, actorId = ME): Invite[] {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_GUILD");
  return s.invites.filter((i) => i.guildId === guildId);
}

export function createInvite(guildId: string, channelId: string, input: { maxUses?: number; expiresInHours?: number; actorId?: string } = {}): Invite {
  const s = getStore();
  const actorId = input.actorId ?? ME;
  const ch = requireChannel(s, channelId);
  if (ch.guildId !== guildId) throw new ApiError(400, "Channel does not belong to this server");
  requireGuildMember(s, guildId, actorId);
  if (!guildPermission(s, guildId, actorId, "CREATE_INVITES") || !hasPermission(s, actorId, channelId, "CREATE_INVITES")) {
    throw new ApiError(403, "Missing permission: CREATE_INVITES");
  }
  const code = Math.random().toString(36).slice(2, 8);
  const expiresInHours = input.expiresInHours && input.expiresInHours > 0 ? input.expiresInHours : 0;
  const invite: Invite = {
    code,
    guildId,
    channelId,
    inviterId: actorId,
    uses: 0,
    maxUses: Math.max(0, Math.floor(input.maxUses ?? 0)),
    expiresAt: expiresInHours ? new Date(Date.now() + expiresInHours * 3600_000).toISOString() : undefined,
    createdAt: new Date().toISOString(),
  };
  s.invites.push(invite);
  addAudit(s, guildId, actorId, "INVITE_CREATE", `/${code}`, `#${ch.name}`);
  persist(s);
  publish({ type: "invite.update", guildId });
  return invite;
}

export function deleteInvite(code: string, guildId: string, actorId = ME): void {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_GUILD");
  const inv = s.invites.find((i) => i.code === code && i.guildId === guildId);
  if (!inv) throw new ApiError(404, "Invite not found");
  s.invites = s.invites.filter((i) => i !== inv);
  addAudit(s, guildId, actorId, "INVITE_DELETE", `/${code}`);
  persist(s);
  publish({ type: "invite.update", guildId });
}

export function resolveInvite(code: string): { invite: Invite; guild: Guild; channel: Channel } {
  const s = getStore();
  const invite = s.invites.find((i) => i.code === code);
  if (!invite) throw new ApiError(404, "Invite not found or expired");
  if (invite.expiresAt && invite.expiresAt < new Date().toISOString()) throw new ApiError(410, "Invite expired");
  if (invite.maxUses > 0 && invite.uses >= invite.maxUses) throw new ApiError(410, "Invite has reached its use limit");
  return { invite, guild: requireGuild(s, invite.guildId), channel: requireChannel(s, invite.channelId) };
}

/** Raid protection settings for a server, with defaults filled in. */
export function getRaidSettings(s: Store, guild: Guild): RaidSettings {
  const r = guild.raid;
  return {
    holdJoins: r?.holdJoins ?? false,
    minAccountAgeDays: r?.minAccountAgeDays ?? 0,
    inviteJoinLimit: r?.inviteJoinLimit ?? 0,
    inviteJoinWindowMinutes: r?.inviteJoinWindowMinutes ?? 10,
  };
}

export function setRaidSettings(guildId: string, patch: Partial<RaidSettings>, actorId = ME): RaidSettings {
  const s = getStore();
  const guild = requireGuild(s, guildId);
  requireGuildPerm(s, guildId, actorId, "MANAGE_GUILD");
  const cur = getRaidSettings(s, guild);
  const int = (v: unknown, min: number, max: number, fallback: number) => {
    if (v === undefined) return fallback;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new ApiError(400, "Numbers only");
    return Math.max(min, Math.min(max, Math.round(n)));
  };
  const next: RaidSettings = {
    holdJoins: patch.holdJoins === undefined ? cur.holdJoins : patch.holdJoins === true,
    minAccountAgeDays: int(patch.minAccountAgeDays, 0, 365, cur.minAccountAgeDays),
    inviteJoinLimit: int(patch.inviteJoinLimit, 0, 10000, cur.inviteJoinLimit),
    inviteJoinWindowMinutes: int(patch.inviteJoinWindowMinutes, 1, 1440, cur.inviteJoinWindowMinutes),
  };
  guild.raid = next;
  addAudit(
    s,
    guildId,
    actorId,
    "RAID_UPDATE",
    guild.name,
    `hold joins ${next.holdJoins ? "on" : "off"} · min account age ${next.minAccountAgeDays} day(s) · invite limit ${next.inviteJoinLimit || "off"}${next.inviteJoinLimit ? `/${next.inviteJoinWindowMinutes} min` : ""}`,
  );
  persist(s);
  publish({ type: "guild.update", guildId });
  return next;
}

/** Audit a blocked join (raid protection) and persist it so it shows in the audit log. */
function blockJoin(s: Store, guild: Guild, memberId: string, reason: string): never {
  addAudit(s, guild.id, memberId, "JOIN_BLOCKED", getMember(s, memberId)?.name ?? memberId, reason);
  persist(s);
  throw new ApiError(reason.startsWith("hold") ? 423 : reason.startsWith("invite") ? 429 : 403, reason);
}

export function acceptInvite(code: string, memberId = ME): { guild: Guild; channel: Channel } {
  const s = getStore();
  const invite = s.invites.find((i) => i.code === code);
  if (!invite) throw new ApiError(404, "Invite not found or expired");
  const guild = requireGuild(s, invite.guildId);
  const channel = requireChannel(s, invite.channelId);
  const banned = s.bans.find((b) => b.guildId === guild.id && b.memberId === memberId);
  if (banned) throw new ApiError(403, "You are banned from this server");
  const already = isGuildMember(s, guild.id, memberId);
  if (!already) {
    if (invite.expiresAt && invite.expiresAt < new Date().toISOString()) throw new ApiError(410, "Invite expired");
    if (invite.maxUses > 0 && invite.uses >= invite.maxUses) throw new ApiError(410, "Invite has reached its use limit");
    const raid = getRaidSettings(s, guild);
    if (raid.holdJoins) {
      blockJoin(s, guild, memberId, "hold: this server paused new joins (raid protection). Try again later.");
    }
    if (raid.minAccountAgeDays > 0) {
      const member = getMember(s, memberId);
      const created = member?.createdAt ? new Date(member.createdAt).getTime() : 0;
      const ageDays = created ? (Date.now() - created) / 86400000 : raid.minAccountAgeDays;
      if (ageDays < raid.minAccountAgeDays) {
        blockJoin(s, guild, memberId, `account age: your account must be at least ${raid.minAccountAgeDays} day(s) old to join this server.`);
      }
    }
    if (raid.inviteJoinLimit > 0) {
      const now = Date.now();
      const windowMs = Math.max(1, raid.inviteJoinWindowMinutes) * 60000;
      const recent = (invite.joinTimes ?? []).filter((t) => now - new Date(t).getTime() < windowMs);
      if (recent.length >= raid.inviteJoinLimit) {
        invite.joinTimes = recent;
        blockJoin(s, guild, memberId, `invite rate limit: this invite allows ${raid.inviteJoinLimit} join(s) per ${raid.inviteJoinWindowMinutes} min. Ask for a new invite.`);
      }
      invite.joinTimes = [...recent, new Date(now).toISOString()].slice(-200);
    }
    const everyone = s.roles.find((r) => r.id === guild.id);
    if (everyone) everyone.memberIds = [...new Set([...everyone.memberIds, memberId])];
    invite.uses += 1;
    addAudit(s, guild.id, memberId, "MEMBER_JOIN", getMember(s, memberId)?.name ?? memberId, `via /${code}`);
  }
  persist(s);
  publish({ type: "guild.update", guildId: guild.id });
  return { guild, channel };
}

/* ------------------------------------------------------------------ */
/* Friends + DMs                                                       */
/* ------------------------------------------------------------------ */

export function listFriends(userId = ME): FriendRequest[] {
  const s = getStore();
  return s.friends.filter((f) => f.fromId === userId || f.toId === userId);
}

export function sendFriendRequest(input: { toId?: string; name?: string; fromId?: string }): FriendRequest {
  const s = getStore();
  const fromId = input.fromId ?? ME;
  let target: Member | undefined;
  if (input.toId) target = getMember(s, input.toId);
  else if (input.name) {
    const q = input.name.trim().replace(/^@/, "").toLowerCase();
    target = s.members.find((m) => m.name.toLowerCase() === q) ?? s.members.find((m) => m.id.toLowerCase() === q);
  }
  if (!target) throw new ApiError(404, "No member with that name");
  if (target.id === fromId) throw new ApiError(400, "You cannot add yourself");
  const existing = s.friends.find(
    (f) => (f.fromId === fromId && f.toId === target!.id) || (f.fromId === target!.id && f.toId === fromId),
  );
  if (existing && existing.status !== "declined") return existing;
  const req: FriendRequest = { id: nextId(s, "f"), fromId, toId: target.id, status: "pending", ts: new Date().toISOString() };
  s.friends.push(req);
  const notifStart = s.notifications.length;
  s.notifications.push({
    id: nextId(s, "n"),
    userId: target.id,
    channelId: "",
    messageId: "",
    kind: "dm",
    text: `${getMember(s, fromId)?.name ?? "Someone"} sent you a friend request`,
    ts: req.ts,
    read: false,
  });
  persist(s);
  for (const n of s.notifications.slice(notifStart)) publish({ type: "notification", to: [n.userId], data: n });
  publish({ type: "friend.update", to: [fromId, target.id] });
  return req;
}

export function respondFriendRequest(id: string, accept: boolean, userId = ME): FriendRequest {
  const s = getStore();
  const req = s.friends.find((f) => f.id === id);
  if (!req) throw new ApiError(404, "Friend request not found");
  if (req.toId !== userId) throw new ApiError(403, "Only the receiver can answer this request");
  if (req.status !== "pending") throw new ApiError(400, "Request already answered");
  req.status = accept ? "accepted" : "declined";
  persist(s);
  publish({ type: "friend.update", to: [req.fromId, req.toId] });
  return req;
}

export function removeFriend(userId: string, otherId: string, actorId = ME): void {
  const s = getStore();
  if (![userId, otherId].includes(actorId)) throw new ApiError(403, "Not your friend list");
  s.friends = s.friends.filter(
    (f) => !((f.fromId === userId && f.toId === otherId) || (f.fromId === otherId && f.toId === userId)),
  );
  persist(s);
  publish({ type: "friend.update", to: [userId, otherId] });
}

export function createDm(memberId: string, userId = ME): Channel {
  const s = getStore();
  const member = getMember(s, memberId);
  if (!member || memberId === userId) throw new ApiError(404, "Member not found");
  if ((s.settings[userId]?.blocked ?? []).includes(memberId) || (s.settings[memberId]?.blocked ?? []).includes(userId)) {
    throw new ApiError(403, "You cannot message this user");
  }
  const id = `dm-${member.id}`;
  const existing = s.channels.find((c) => c.id === id);
  if (existing) {
    const stg = getSettings(s, userId);
    if (stg.hiddenDms?.includes(existing.id)) {
      stg.hiddenDms = stg.hiddenDms.filter((x) => x !== existing.id);
      persist(s);
      publish({ type: "settings.update", to: [userId] });
    }
    return existing;
  }
  const channel: Channel = {
    id,
    guildId: null,
    name: member.name,
    topic: "",
    type: "dm",
    dm: true,
    recipientIds: [userId, member.id],
    unread: 0,
  };
  s.channels.push(channel);
  persist(s);
  publish({ type: "dm.update", channelId: channel.id, data: { channelId: channel.id } });
  return channel;
}

export function createGroupDm(input: { recipientIds: string[]; name?: string; ownerId?: string }): Channel {
  const s = getStore();
  const ownerId = input.ownerId ?? ME;
  const ids = [...new Set([ownerId, ...input.recipientIds.filter((id) => id !== ownerId)])];
  if (ids.length < 3) throw new ApiError(400, "A group DM needs at least 3 people");
  for (const id of ids) if (!getMember(s, id)) throw new ApiError(404, `Unknown member: ${id}`);
  const channel: Channel = {
    id: nextId(s, "gdm"),
    guildId: null,
    name: (input.name ?? "").trim().slice(0, 60) || ids.filter((i) => i !== ownerId).map((i) => getMember(s, i)!.name).slice(0, 3).join(", "),
    topic: "",
    type: "group-dm",
    dm: true,
    recipientIds: ids,
    ownerId,
    unread: 0,
  };
  s.channels.push(channel);
  persist(s);
  publish({ type: "dm.update", channelId: channel.id, data: { channelId: channel.id } });
  return channel;
}

export function updateGroupDm(channelId: string, patch: { name?: string; add?: string; remove?: string }, actorId = ME): Channel {
  const s = getStore();
  const ch = requireChannel(s, channelId);
  if (ch.type !== "group-dm") throw new ApiError(400, "Not a group DM");
  if (!(ch.recipientIds ?? []).includes(actorId)) throw new ApiError(403, "Not in this group");
  if (patch.name !== undefined && patch.name.trim()) ch.name = patch.name.trim().slice(0, 60);
  if (patch.add && getMember(s, patch.add) && !ch.recipientIds!.includes(patch.add)) ch.recipientIds!.push(patch.add);
  if (patch.remove) {
    ch.recipientIds = (ch.recipientIds ?? []).filter((id) => id !== patch.remove);
    if (ch.recipientIds.length === 0) s.channels = s.channels.filter((c) => c.id !== channelId);
  }
  persist(s);
  return ch;
}

/* ------------------------------------------------------------------ */
/* Search with filters                                                 */
/* ------------------------------------------------------------------ */

export type SearchFilters = {
  q?: string;
  from?: string; // author id or name
  inChannelId?: string;
  guildId?: string;
  has?: "link" | "image" | "file" | "embed" | "reaction";
  before?: string;
  after?: string;
  pinned?: boolean;
  mentions?: string; // member id
  limit?: number;
};

export function searchMessages(filtersOrQuery: string | SearchFilters, viewerId = ME): MessageView[] {
  const s = getStore();
  const f: SearchFilters = typeof filtersOrQuery === "string" ? { q: filtersOrQuery } : filtersOrQuery;
  const needle = (f.q ?? "").trim().toLowerCase();
  const fromAuthor = f.from ? getMember(s, f.from) ?? s.members.find((m) => m.name.toLowerCase() === f.from!.toLowerCase()) : undefined;
  return s.messages
    .filter((m) => canAccessChannel(s, viewerId, m.channelId))
    .filter((m) => (needle ? stripMarkdown(m.text).toLowerCase().includes(needle) || m.text.toLowerCase().includes(needle) : true))
    .filter((m) => (fromAuthor ? m.authorId === fromAuthor.id : true))
    .filter((m) => (f.inChannelId ? m.channelId === f.inChannelId : true))
    .filter((m) => {
      if (!f.guildId) return true;
      const ch = s.channels.find((c) => c.id === m.channelId);
      return ch?.guildId === f.guildId;
    })
    .filter((m) => {
      if (!f.has) return true;
      if (f.has === "link") return m.embeds.some((e) => e.type === "link") || /https?:\/\//.test(m.text);
      if (f.has === "image") return m.embeds.some((e) => e.type === "image") || m.attachments.some((a) => a.type.startsWith("image/"));
      if (f.has === "file") return m.attachments.length > 0;
      if (f.has === "embed") return m.embeds.length > 0;
      if (f.has === "reaction") return m.reactions.length > 0;
      return true;
    })
    .filter((m) => (f.before ? m.ts < f.before : true))
    .filter((m) => (f.after ? m.ts > f.after : true))
    .filter((m) => (f.pinned !== undefined ? !!m.pinned === f.pinned : true))
    .filter((m) => (f.mentions ? m.mentions.includes(f.mentions) : true))
    .filter((m) => !(s.settings[viewerId]?.blocked ?? []).includes(m.authorId))
    .sort((a, b) => b.ts.localeCompare(a.ts))
    .slice(0, Math.min(100, f.limit ?? 25))
    .map((m) => {
      const author = getMember(s, m.authorId);
      const ch = s.channels.find((c) => c.id === m.channelId);
      const wh = m.webhookId ? s.webhooks.find((w) => w.id === m.webhookId) : undefined;
      return {
        ...viewMessage(m, viewerId),
        authorName: wh ? wh.name : author?.name ?? "Unknown",
        authorColor: wh ? wh.color : author?.color ?? "#6b8afd",
        channelName: ch?.name ?? m.channelId,
      };
    });
}

/* ------------------------------------------------------------------ */
/* Emoji / stickers                                                    */
/* ------------------------------------------------------------------ */

export function createEmoji(guildId: string, input: { name: string; emoji?: string; url?: string }, actorId = ME): Emoji {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_EMOJIS");
  const name = (input.name ?? "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 32);
  if (name.length < 2) throw new ApiError(400, "Emoji name must be 2-32 letters, numbers or _");
  if (s.emojis.some((e) => e.guildId === guildId && e.name === name)) throw new ApiError(409, `Emoji :${name}: already exists`);
  const url = typeof input.url === "string" ? input.url.trim() : "";
  if (url) {
    const id = uploadIdFromUrl(url);
    const meta = id ? readUploadMeta(id) : null;
    if (!meta || !String(meta.type).startsWith("image/")) throw new ApiError(400, "Upload an image first (PNG, JPG, GIF or WEBP)");
    const maxBytes = 512 * 1024;
    if (meta.size > maxBytes) throw new ApiError(400, "Emoji images must be 512 KB or smaller");
    const e: Emoji = { id: nextId(s, "e"), guildId, name, emoji: `:${name}:`, url: `/api/files/${id}` };
    s.emojis.push(e);
    addAudit(s, guildId, actorId, "EMOJI_CREATE", `:${name}:`, "uploaded image");
    persist(s);
    publish({ type: "emoji.update", guildId });
    return e;
  }
  const emoji = (input.emoji ?? "").trim().slice(0, 16);
  if (!emoji) throw new ApiError(400, "Emoji needs a character or an uploaded image");
  const e: Emoji = { id: nextId(s, "e"), guildId, name, emoji };
  s.emojis.push(e);
  addAudit(s, guildId, actorId, "EMOJI_CREATE", `:${name}:`);
  persist(s);
  publish({ type: "emoji.update", guildId });
  return e;
}

export function deleteEmoji(emojiId: string, guildId: string, actorId = ME): void {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_EMOJIS");
  const gone = s.emojis.find((e) => e.id === emojiId && e.guildId === guildId);
  s.emojis = s.emojis.filter((e) => !(e.id === emojiId && e.guildId === guildId));
  if (gone) addAudit(s, guildId, actorId, "EMOJI_DELETE", `:${gone.name}:`);
  persist(s);
  publish({ type: "emoji.update", guildId });
}

export function createSticker(guildId: string, input: { name: string; emoji: string; description?: string }, actorId = ME): Sticker {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_EMOJIS");
  const name = (input.name ?? "").trim().slice(0, 40);
  const emoji = (input.emoji ?? "").trim().slice(0, 16);
  if (!name || !emoji) throw new ApiError(400, "Sticker name and emoji are required");
  const st: Sticker = { id: nextId(s, "s"), guildId, name, emoji, description: (input.description ?? "").slice(0, 120) };
  s.stickers.push(st);
  persist(s);
  return st;
}

export function deleteSticker(stickerId: string, guildId: string, actorId = ME): void {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_EMOJIS");
  s.stickers = s.stickers.filter((e) => !(e.id === stickerId && e.guildId === guildId));
  persist(s);
}

/* ------------------------------------------------------------------ */
/* Webhooks + bots                                                     */
/* ------------------------------------------------------------------ */

export function createWebhook(guildId: string, channelId: string, name: string, actorId = ME): Webhook {
  const s = getStore();
  requireChannelPerm(s, channelId, actorId, "MANAGE_WEBHOOKS");
  const ch = requireChannel(s, channelId);
  if (ch.guildId !== guildId) throw new ApiError(400, "Channel does not belong to this server");
  const clean = (name ?? "").trim().slice(0, 60);
  if (!clean) throw new ApiError(400, "Webhook name is required");
  const wh: Webhook = {
    id: nextId(s, "wh"),
    guildId,
    channelId,
    name: clean,
    token: Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2),
    color: "#5865f2",
    createdAt: new Date().toISOString(),
    createdBy: actorId,
  };
  s.webhooks.push(wh);
  addAudit(s, guildId, actorId, "WEBHOOK_CREATE", clean, `#${ch.name}`);
  persist(s);
  publish({ type: "webhook.update", guildId });
  return wh;
}

export function deleteWebhook(webhookId: string, actorId = ME): void {
  const s = getStore();
  const wh = s.webhooks.find((w) => w.id === webhookId);
  if (!wh) throw new ApiError(404, "Webhook not found");
  requireChannelPerm(s, wh.channelId, actorId, "MANAGE_WEBHOOKS");
  s.webhooks = s.webhooks.filter((w) => w.id !== webhookId);
  addAudit(s, wh.guildId, actorId, "WEBHOOK_DELETE", wh.name);
  persist(s);
  publish({ type: "webhook.update", guildId: wh.guildId });
}

export function executeWebhook(webhookId: string, token: string, body: { content?: string; text?: string; username?: string; embeds?: Embed[] }): Message {
  const s = getStore();
  const wh = s.webhooks.find((w) => w.id === webhookId && w.token === token);
  if (!wh) throw new ApiError(401, "Invalid webhook token");
  const text = (body.content ?? body.text ?? "").trim();
  const msg = addMessage({
    channelId: wh.channelId,
    authorId: wh.createdBy,
    text,
    webhookId: wh.id,
    trusted: true,
    attachments: [],
  });
  if (Array.isArray(body.embeds)) {
    msg.embeds = body.embeds
      .filter((e) => e && typeof e === "object")
      .slice(0, 3)
      .map((e) => ({
        type: e.type === "image" ? "image" : "link",
        url: String(e.url ?? "").slice(0, 500),
        title: e.title ? String(e.title).slice(0, 200) : undefined,
        description: e.description ? String(e.description).slice(0, 500) : undefined,
        site: e.site ? String(e.site).slice(0, 100) : undefined,
        image: e.image ? String(e.image).slice(0, 500) : undefined,
      }));
    persist(s);
  }
  return msg;
}

export function createBot(input: { name: string; ownerId?: string; guildId?: string }): Bot {
  const s = getStore();
  const name = (input.name ?? "").trim().slice(0, 40);
  if (!name) throw new ApiError(400, "Bot name is required");
  const id = nextId(s, "bot");
  s.members.push({
    id,
    name,
    color: "#a78bfa",
    online: true,
    presence: "online",
    bot: true,
    role: "Bot",
    roleIds: [],
    createdAt: new Date().toISOString(),
  });
  const guildId = input.guildId ?? s.guilds[0]?.id;
  const bot: Bot = {
    id,
    name,
    token: `nexus-bot-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`,
    ownerId: input.ownerId ?? ME,
    guildIds: guildId ? [guildId] : [],
    createdAt: new Date().toISOString(),
  };
  s.bots.push(bot);
  if (guildId) {
    const everyone = s.roles.find((r) => r.id === guildId);
    if (everyone) everyone.memberIds.push(id);
    const botRole = s.roles.find((r) => r.guildId === guildId && r.name === "Bots");
    if (botRole) botRole.memberIds.push(id);
  }
  persist(s);
  publish({ type: "bot.update", guildId });
  return bot;
}

export function deleteBot(botId: string, actorId = ME): void {
  const s = getStore();
  const bot = s.bots.find((b) => b.id === botId);
  if (!bot) throw new ApiError(404, "Bot not found");
  if (bot.ownerId !== actorId) throw new ApiError(403, "Only the owner can delete this bot");
  s.bots = s.bots.filter((b) => b.id !== botId);
  s.members = s.members.filter((m) => m.id !== botId);
  for (const r of s.roles) r.memberIds = r.memberIds.filter((id) => id !== botId);
  persist(s);
}

export function rotateBotToken(botId: string, actorId = ME): Bot {
  const s = getStore();
  const bot = s.bots.find((b) => b.id === botId);
  if (!bot) throw new ApiError(404, "Bot not found");
  if (bot.ownerId !== actorId) throw new ApiError(403, "Only the owner can rotate this token");
  bot.token = `nexus-bot-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  persist(s);
  return bot;
}

/* ------------------------------------------------------------------ */
/* Slash commands                                                      */
/* ------------------------------------------------------------------ */

export function listCommands(guildId?: string | null): SlashCommand[] {
  const s = getStore();
  return s.commands.filter((c) => c.guildId === null || c.guildId === guildId);
}

export function createCommand(guildId: string, input: { name: string; description: string; response: string }, actorId = ME): SlashCommand {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_GUILD");
  const name = (input.name ?? "").trim().replace(/^\//, "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
  const response = (input.response ?? "").trim().slice(0, 500);
  if (!name || !response) throw new ApiError(400, "Command name and response are required");
  if (s.commands.some((c) => c.name === name && (c.guildId === guildId || c.guildId === null))) {
    throw new ApiError(409, "A command with that name already exists");
  }
  const cmd: SlashCommand = {
    id: nextId(s, "cmd"),
    guildId,
    name,
    description: (input.description ?? "").trim().slice(0, 120),
    response,
    createdBy: actorId,
  };
  s.commands.push(cmd);
  addAudit(s, guildId, actorId, "COMMAND_CREATE", `/${name}`);
  persist(s);
  publish({ type: "command.update", guildId });
  return cmd;
}

export function deleteCommand(commandId: string, actorId = ME): void {
  const s = getStore();
  const cmd = s.commands.find((c) => c.id === commandId);
  if (!cmd) throw new ApiError(404, "Command not found");
  if (cmd.builtin) throw new ApiError(400, "Built-in commands cannot be deleted");
  if (cmd.guildId) requireGuildPerm(s, cmd.guildId, actorId, "MANAGE_GUILD");
  s.commands = s.commands.filter((c) => c.id !== commandId);
  persist(s);
}

export type CommandResult = { text: string; kind?: "action" | "text"; ephemeral?: boolean; response?: string };

export function runCommand(name: string, args: string, channelId: string, actorId = ME): CommandResult {
  const s = getStore();
  const ch = requireChannel(s, channelId);
  const cmd = s.commands.find((c) => c.name === name && (c.guildId === null || c.guildId === ch.guildId));
  if (!cmd) throw new ApiError(404, `Unknown command: /${name}`);
  if (cmd.response === "__coin__") {
    return { text: Math.random() < 0.5 ? "Heads" : "Tails", response: "flip" };
  }
  if (cmd.response.startsWith("__action__")) {
    return { text: cmd.response.replace("__action__", "").replace(/\{\{args\}\}/g, args.trim()), kind: "action", response: "action" };
  }
  const actor = getMember(s, actorId);
  return {
    text: cmd.response.replace(/\{\{args\}\}/g, args.trim()).replace(/\{\{user\}\}/g, `<@${actorId}>`).replace(/\{\{name\}\}/g, actor?.name ?? "User"),
    response: "text",
  };
}

/* ------------------------------------------------------------------ */
/* Notifications + settings                                            */
/* ------------------------------------------------------------------ */

export function listNotifications(userId = ME): Notification[] {
  const s = getStore();
  return s.notifications.filter((n) => n.userId === userId).sort((a, b) => b.ts.localeCompare(a.ts));
}

export function markNotificationRead(id: string, userId = ME): Notification {
  const s = getStore();
  const n = s.notifications.find((x) => x.id === id && x.userId === userId);
  if (!n) throw new ApiError(404, "Notification not found");
  n.read = true;
  persist(s);
  return n;
}

export function markAllNotificationsRead(userId = ME): void {
  const s = getStore();
  for (const n of s.notifications) if (n.userId === userId) n.read = true;
  persist(s);
}

export function getSettings(s: Store, userId = ME): UserSettings {
  s.settings[userId] ??= defaultSettings();
  return s.settings[userId];
}

export function updateSettings(userId: string, patch: Partial<UserSettings>): UserSettings {
  const s = getStore();
  const cur = getSettings(s, userId);
  const next: UserSettings = {
    ...cur,
    ...patch,
    notifications: { ...cur.notifications, ...(patch.notifications ?? {}) },
    voice: { ...cur.voice, ...(patch.voice ?? {}) },
    privacy: { ...cur.privacy, ...(patch.privacy ?? {}) },
    devices: patch.devices ?? cur.devices,
    twoFactor: { ...cur.twoFactor, ...(patch.twoFactor ?? {}) },
  };
  if (!Number.isFinite(Number(next.fontScale))) next.fontScale = 100;
  next.fontScale = Number(next.fontScale);
  if (next.fontScale < 70) next.fontScale = 70;
  if (next.fontScale > 150) next.fontScale = 150;
  next.reduceMotion = next.reduceMotion === true;
  next.highContrast = next.highContrast === true;
  if (next.messageDisplay !== "compact") next.messageDisplay = "cozy";
  if (!["dark", "midnight", "day", "nebula"].includes(next.theme)) next.theme = "midnight";
  s.settings[userId] = next;
  if (patch.status) {
    const m = getMember(s, userId);
    if (m) {
      m.presence = patch.status;
      m.online = patch.status !== "offline";
    }
  }
  persist(s);
  publish({ type: "settings.update", to: [userId] });
  if (patch.status) {
    const m = getMember(s, userId);
    if (m) publish({ type: "presence", data: { member: m } });
  }
  return next;
}

/* ------------------------------------------------------------------ */
/* Channel order + Scheduled events                                    */
/* ------------------------------------------------------------------ */

export function reorderChannels(guildId: string, categoryId: string | null, ids: string[], actorId = ME): Channel[] {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_CHANNELS");
  if (!Array.isArray(ids) || ids.length === 0) throw new ApiError(400, "ids required");
  const targets = ids.map((id) => {
    const ch = s.channels.find((c) => c.id === id);
    if (!ch || ch.guildId !== guildId || (ch.categoryId ?? null) !== (categoryId ?? null)) {
      throw new ApiError(400, "Channel does not belong to that category");
    }
    return ch;
  });
  if (new Set(ids).size !== ids.length) throw new ApiError(400, "Duplicate channel id");
  targets.forEach((ch, idx) => {
    ch.position = idx;
  });
  addAudit(s, guildId, actorId, "CHANNELS_REORDER", categoryId ? s.categories.find((c) => c.id === categoryId)?.name ?? categoryId : "(no category)", `${ids.length} channels`);
  persist(s);
  publish({ type: "channel.update", guildId });
  return targets;
}

export function listEvents(guildId: string, viewerId = ME): ScheduledEvent[] {
  const s = getStore();
  requireGuildMember(s, guildId, viewerId);
  return (s.events ?? [])
    .filter((ev) => ev.guildId === guildId)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export function createEvent(
  guildId: string,
  input: { title: string; description?: string; startsAt: string; endsAt?: string | null; channelId?: string | null },
  actorId = ME,
): ScheduledEvent {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MANAGE_GUILD");
  const title = (input.title ?? "").trim().slice(0, 80);
  if (!title) throw new ApiError(400, "Event title is required");
  const starts = new Date(input.startsAt);
  if (!input.startsAt || Number.isNaN(starts.getTime())) throw new ApiError(400, "A valid start time is required");
  let endsAt: string | null = null;
  if (input.endsAt) {
    const ends = new Date(input.endsAt);
    if (Number.isNaN(ends.getTime()) || ends.getTime() <= starts.getTime()) throw new ApiError(400, "End time must be after the start time");
    endsAt = ends.toISOString();
  }
  let channelId: string | null = null;
  if (input.channelId) {
    const ch = s.channels.find((c) => c.id === input.channelId && c.guildId === guildId && (c.type === "voice" || c.type === "text" || c.type === "announcement"));
    if (!ch) throw new ApiError(400, "Event channel must be a text or voice channel in this server");
    channelId = ch.id;
  }
  const ev: ScheduledEvent = {
    id: nextId(s, "ev"),
    guildId,
    channelId,
    title,
    description: (input.description ?? "").trim().slice(0, 500),
    startsAt: starts.toISOString(),
    endsAt,
    createdBy: actorId,
    interested: [actorId],
  };
  s.events.push(ev);
  addAudit(s, guildId, actorId, "EVENT_CREATE", title, starts.toISOString());
  persist(s);
  publish({ type: "event.update", guildId });
  return ev;
}

export function toggleEventInterest(eventId: string, userId = ME): ScheduledEvent {
  const s = getStore();
  const ev = (s.events ?? []).find((e) => e.id === eventId);
  if (!ev) throw new ApiError(404, "Event not found");
  requireGuildMember(s, ev.guildId, userId);
  if (ev.interested.includes(userId)) ev.interested = ev.interested.filter((id) => id !== userId);
  else ev.interested.push(userId);
  persist(s);
  publish({ type: "event.update", guildId: ev.guildId });
  return ev;
}

export function deleteEvent(eventId: string, actorId = ME): void {
  const s = getStore();
  const ev = (s.events ?? []).find((e) => e.id === eventId);
  if (!ev) throw new ApiError(404, "Event not found");
  if (ev.createdBy !== actorId) requireGuildPerm(s, ev.guildId, actorId, "MANAGE_GUILD");
  s.events = s.events.filter((e) => e.id !== eventId);
  addAudit(s, ev.guildId, actorId, "EVENT_DELETE", ev.title);
  persist(s);
  publish({ type: "event.update", guildId: ev.guildId });
}

/* ------------------------------------------------------------------ */
/* Server Discovery                                                    */
/* ------------------------------------------------------------------ */

export type DiscoveryGuild = {
  id: string;
  name: string;
  icon: string | null;
  color: string;
  description: string;
  tags: string[];
  memberCount: number;
  joined: boolean;
};

export function listDiscoverable(viewerId = ME, q = "", tag = ""): DiscoveryGuild[] {
  const s = getStore();
  const needle = q.trim().toLowerCase();
  const tagNeedle = tag.trim().toLowerCase();
  return s.guilds
    .filter((g) => g.discoverable)
    .map((g) => ({
      id: g.id,
      name: g.name,
      icon: g.icon,
      color: g.color,
      description: g.description,
      tags: g.tags ?? [],
      memberCount: s.roles.find((r) => r.id === g.id)?.memberIds.length ?? 0,
      joined: isGuildMember(s, g.id, viewerId),
    }))
    .filter((g) => (needle ? `${g.name} ${g.description} ${g.tags.join(" ")}`.toLowerCase().includes(needle) : true))
    .filter((g) => (tagNeedle ? g.tags.includes(tagNeedle) : true))
    .sort((a, b) => b.memberCount - a.memberCount || a.name.localeCompare(b.name));
}

export function joinDiscoverable(guildId: string, memberId = ME): { guild: Guild; channel: Channel | null } {
  const s = getStore();
  const guild = requireGuild(s, guildId);
  if (!guild.discoverable) throw new ApiError(403, "This server is not listed in Server Discovery");
  if (!getMember(s, memberId)) throw new ApiError(404, "Member not found");
  if (s.bans.some((b) => b.guildId === guildId && b.memberId === memberId)) {
    throw new ApiError(403, "You are banned from this server");
  }
  if (!isGuildMember(s, guildId, memberId)) {
    const everyone = s.roles.find((r) => r.id === guildId);
    if (everyone) everyone.memberIds = [...new Set([...everyone.memberIds, memberId])];
    addAudit(s, guildId, memberId, "MEMBER_JOIN", getMember(s, memberId)?.name ?? memberId, "via Server Discovery");
    persist(s);
    publish({ type: "guild.update", guildId });
  }
  const first =
    s.channels.find((c) => c.guildId === guildId && c.type === "text" && !c.categoryId && canAccessChannel(s, memberId, c.id)) ??
    s.channels.find((c) => c.guildId === guildId && c.type === "text" && canAccessChannel(s, memberId, c.id)) ??
    null;
  return { guild, channel: first };
}

/* ------------------------------------------------------------------ */
/* Misc exports kept from the first version                            */
/* ------------------------------------------------------------------ */

export { isGuildMember, hoursAgo, guildPermission, hasPermission };
export function clearUnread(channelId: string): void {
  markRead(channelId, ME);
}


/* ------------------------------------------------------------------ */
/* Reports, member screening, bot interactions, misc                   */
/* ------------------------------------------------------------------ */

export function needsScreening(s: Store, guildId: string, userId: string): boolean {
  const guild = s.guilds.find((x) => x.id === guildId);
  if (!guild?.screening?.enabled) return false;
  if (!isGuildMember(s, guildId, userId)) return false;
  return !(s.screeningAccepted[guildId] ?? []).includes(userId);
}

export function setScreening(guildId: string, patch: { enabled?: boolean; rules?: unknown }, actorId = ME) {
  const s = getStore();
  const guild = requireGuildPerm(s, guildId, actorId, "MANAGE_GUILD");
  const cur = guild.screening ?? { enabled: false, rules: [] };
  const rules = Array.isArray(patch.rules)
    ? patch.rules.map((r) => String(r).trim().slice(0, 200)).filter(Boolean).slice(0, 20)
    : cur.rules;
  const enabled = patch.enabled !== undefined ? !!patch.enabled : cur.enabled;
  if (enabled && rules.length === 0) throw new ApiError(400, "Add at least one rule before turning screening on");
  guild.screening = { enabled, rules };
  if (enabled) {
    // Existing members are grandfathered in. Only new members must accept.
    s.screeningAccepted[guildId] = [...new Set([...(s.screeningAccepted[guildId] ?? []), ...guildMemberIds(s, guildId)])];
  }
  addAudit(s, guildId, actorId, "SCREENING_UPDATE", "Member Screening", enabled ? `On · ${rules.length} rule(s)` : "Off");
  persist(s);
  publish({ type: "guild.update", guildId });
  return guild.screening;
}

export function acceptScreening(guildId: string, userId = ME) {
  const s = getStore();
  const guild = requireGuild(s, guildId);
  if (!isGuildMember(s, guildId, userId)) throw new ApiError(403, "You are not a member of this server");
  if (!guild.screening?.enabled) throw new ApiError(400, "This server has no screening rules");
  s.screeningAccepted[guildId] = [...new Set([...(s.screeningAccepted[guildId] ?? []), userId])];
  persist(s);
  publish({ type: "guild.update", guildId });
  return { accepted: true };
}

const REPORT_REASONS = ["spam", "harassment", "inappropriate", "impersonation", "other"];

export function createReport(
  input: { guildId?: string; targetType?: string; targetId?: string; messageId?: string; reason?: string; detail?: string },
  actorId = ME,
): Report {
  const s = getStore();
  const targetType = input.targetType === "member" ? "member" : input.targetType === "message" ? "message" : null;
  if (!targetType || !input.targetId) throw new ApiError(400, "targetType and targetId are required");
  let guildId = input.guildId ?? "";
  let messageId: string | undefined;
  let channelId: string | undefined;
  let targetId = input.targetId;
  if (targetType === "message") {
    const msg = s.messages.find((m) => m.id === targetId);
    if (!msg) throw new ApiError(404, "Message not found");
    const ch = requireChannel(s, msg.channelId);
    if (!ch.guildId) throw new ApiError(400, "Only server messages can be reported");
    if (!canAccessChannel(s, actorId, ch.id)) throw new ApiError(403, "You cannot view this channel");
    guildId = ch.guildId;
    messageId = msg.id;
    channelId = ch.id;
    targetId = msg.authorId;
  } else {
    if (!guildId) throw new ApiError(400, "guildId is required to report a member");
    const guild = requireGuild(s, guildId);
    if (!isGuildMember(s, guildId, actorId)) throw new ApiError(403, "You are not a member of this server");
    if (!isGuildMember(s, guildId, targetId)) throw new ApiError(404, "Member not found in this server");
  }
  if (targetId === actorId) throw new ApiError(400, "You cannot report yourself");
  const open = s.reports.find((r) => r.guildId === guildId && r.reporterId === actorId && r.targetId === targetId && r.messageId === messageId && r.status === "open");
  if (open) return open;
  const report: Report = {
    id: nextId(s, "rep"),
    guildId,
    reporterId: actorId,
    targetType,
    targetId,
    messageId,
    channelId,
    reason: REPORT_REASONS.includes(input.reason ?? "") ? input.reason! : "other",
    detail: (input.detail ?? "").trim().slice(0, 500),
    status: "open",
    createdAt: new Date().toISOString(),
  };
  s.reports.push(report);
  addAudit(s, guildId, actorId, "REPORT_CREATE", getMember(s, targetId)?.name ?? targetId, `${report.reason}${report.detail ? ` · ${report.detail}` : ""}`);
  persist(s);
  publish({ type: "report.update", guildId });
  return report;
}

export function listReports(guildId: string, actorId = ME): Report[] {
  const s = getStore();
  requireGuildPerm(s, guildId, actorId, "MODERATE_MEMBERS");
  return s.reports
    .filter((r) => r.guildId === guildId)
    .sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || b.createdAt.localeCompare(a.createdAt));
}

export function resolveReport(
  reportId: string,
  action: string,
  opts: { minutes?: number; note?: string } = {},
  actorId = ME,
): Report {
  const s = getStore();
  const report = s.reports.find((r) => r.id === reportId);
  if (!report) throw new ApiError(404, "Report not found");
  requireGuildPerm(s, report.guildId, actorId, "MODERATE_MEMBERS");
  if (report.status !== "open") throw new ApiError(400, "This report is already closed");
  const note = (opts.note ?? "").trim().slice(0, 300);
  const guild = requireGuild(s, report.guildId);
  const targetName = getMember(s, report.targetId)?.name ?? report.targetId;
  if (!["dismiss", "warn", "timeout", "kick", "ban"].includes(action)) throw new ApiError(400, "action must be dismiss, warn, timeout, kick or ban");
  const mins = Math.max(1, Math.min(10080, Math.round(opts.minutes ?? 10)));
  if (action === "dismiss") {
    report.status = "dismissed";
    report.resolution = "dismiss";
    addAudit(s, report.guildId, actorId, "REPORT_DISMISS", targetName, note || undefined);
  } else if (action === "warn") {
    addAudit(s, report.guildId, actorId, "REPORT_WARN", targetName, note || undefined);
    const n: Notification = {
      id: nextId(s, "n"),
      userId: report.targetId,
      channelId: "",
      messageId: "",
      kind: "dm",
      text: `A moderator warned you in ${guild.name}${note ? `: ${note}` : ""}`,
      ts: new Date().toISOString(),
      read: false,
    };
    s.notifications.push(n);
    publish({ type: "notification", to: [n.userId], data: n });
    report.status = "resolved";
    report.resolution = "warn";
  } else if (action === "timeout") {
    timeoutMember(report.guildId, report.targetId, mins, note || "Report action", actorId);
    report.status = "resolved";
    report.resolution = `timeout ${mins}m`;
  } else if (action === "kick") {
    kickMember(report.guildId, report.targetId, note || "Report action", actorId);
    report.status = "resolved";
    report.resolution = "kick";
  } else {
    banMember(report.guildId, report.targetId, note || "Report action", actorId);
    report.status = "resolved";
    report.resolution = "ban";
  }
  report.resolvedBy = actorId;
  persist(s);
  publish({ type: "report.update", guildId: report.guildId });
  return report;
}

export function normalizeComponents(input: unknown): MessageComponent[] {
  if (!Array.isArray(input)) throw new ApiError(400, "components must be a list");
  if (input.length > 5) throw new ApiError(400, "A message can have at most 5 components");
  const out: MessageComponent[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") throw new ApiError(400, "Invalid component");
    const c = raw as Record<string, unknown>;
    const id = typeof c.custom_id === "string" ? c.custom_id.trim().slice(0, 100) : "";
    if (!id) throw new ApiError(400, "Each component needs a custom_id");
    if (c.type === "button") {
      const label = typeof c.label === "string" ? c.label.trim().slice(0, 80) : "";
      if (!label) throw new ApiError(400, "Button needs a label");
      const style = ["primary", "secondary", "success", "danger"].includes(String(c.style)) ? (c.style as "primary" | "secondary" | "success" | "danger") : "secondary";
      out.push({ type: "button", custom_id: id, label, style, disabled: c.disabled === true });
    } else if (c.type === "select") {
      if (!Array.isArray(c.options) || c.options.length === 0 || c.options.length > 25) throw new ApiError(400, "Select needs 1 to 25 options");
      const options = c.options.map((o: unknown) => {
        const oo = (o ?? {}) as Record<string, unknown>;
        const label = typeof oo.label === "string" ? oo.label.trim().slice(0, 80) : "";
        const value = typeof oo.value === "string" ? oo.value.trim().slice(0, 80) : "";
        if (!label || !value) throw new ApiError(400, "Each select option needs a label and a value");
        return { label, value, description: typeof oo.description === "string" ? oo.description.slice(0, 100) : undefined };
      });
      out.push({ type: "select", custom_id: id, placeholder: typeof c.placeholder === "string" ? c.placeholder.slice(0, 100) : undefined, options });
    } else {
      throw new ApiError(400, "Component type must be button or select");
    }
  }
  return out;
}

export function createInteraction(
  input: { messageId?: string; customId?: string; values?: Record<string, string>; modal?: boolean },
  userId = ME,
): Interaction {
  const s = getStore();
  if (!input.messageId || !input.customId) throw new ApiError(400, "messageId and customId are required");
  const msg = s.messages.find((m) => m.id === input.messageId);
  if (!msg) throw new ApiError(404, "Message not found");
  const ch = requireChannel(s, msg.channelId);
  requireChannelAccess(s, ch.id, userId);
  const author = getMember(s, msg.authorId);
  if (!author?.bot) throw new ApiError(400, "This message has no bot to receive interactions");
  const type = input.modal ? "modal_submit" : "component";
  if (type === "component" && !(msg.components ?? []).some((c) => c.custom_id === input.customId)) {
    throw new ApiError(404, "Component not found on this message");
  }
  const values = input.values && typeof input.values === "object" ? input.values : undefined;
  const interaction: Interaction = {
    id: nextId(s, "int"),
    type,
    customId: input.customId,
    messageId: msg.id,
    channelId: ch.id,
    guildId: ch.guildId,
    userId,
    values,
    createdAt: new Date().toISOString(),
  };
  s.interactions.push(interaction);
  if (s.interactions.length > 200) s.interactions = s.interactions.slice(-200);
  persist(s);
  publish({
    type: "interaction.create",
    to: [msg.authorId],
    guildId: ch.guildId,
    channelId: ch.id,
    data: {
      id: interaction.id,
      type: interaction.type,
      custom_id: interaction.customId,
      message_id: interaction.messageId,
      channel_id: interaction.channelId,
      guild_id: interaction.guildId,
      user_id: interaction.userId,
      values: interaction.values,
      created_at: interaction.createdAt,
    },
  });
  return interaction;
}

export function interactionCallback(interactionId: string, actorId: string, body: Record<string, unknown>) {
  const s = getStore();
  const it = s.interactions.find((x) => x.id === interactionId);
  if (!it) throw new ApiError(404, "Interaction not found");
  const isCommand = it.type === "command";
  const msg = isCommand ? undefined : s.messages.find((m) => m.id === it.messageId);
  if (isCommand) {
    if (it.botId !== actorId) throw new ApiError(403, "Only the bot that owns this interaction can answer it");
  } else if (!msg || msg.authorId !== actorId) {
    throw new ApiError(403, "Only the bot that owns this interaction can answer it");
  }
  const type = typeof body.type === "string" ? body.type : "";
  if (type === "reply") {
    const text = typeof body.text === "string" ? body.text : "";
    if (!text.trim()) throw new ApiError(400, "text required");
    const ephemeral = body.ephemeral === true;
    const out = addMessage({ channelId: it.channelId, authorId: actorId, text, trusted: true, ephemeralTo: ephemeral ? it.userId : undefined });
    it.answered = true;
    persist(s);
    return { ok: true, message: viewMessage(out, actorId), ephemeral };
  }
  if (type === "update") {
    if (!msg) throw new ApiError(400, "A command interaction has no message to update; use reply");
    const text = typeof body.text === "string" ? body.text : msg.text;
    const components = body.components !== undefined ? normalizeComponents(body.components) : undefined;
    editMessage(msg.id, text, actorId, components);
    it.answered = true;
    persist(s);
    return { ok: true, message: viewMessage(msg, actorId) };
  }
  if (type === "modal") {
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "";
    const customId = typeof body.custom_id === "string" ? body.custom_id.trim().slice(0, 100) : "";
    const rawInputs = Array.isArray(body.inputs) ? body.inputs : [];
    if (!title || !customId || rawInputs.length === 0 || rawInputs.length > 5) {
      throw new ApiError(400, "modal needs title, custom_id and 1 to 5 inputs");
    }
    const inputs = rawInputs.map((r: unknown) => {
      const o = (r ?? {}) as Record<string, unknown>;
      const cid = typeof o.custom_id === "string" ? o.custom_id.trim().slice(0, 100) : "";
      const label = typeof o.label === "string" ? o.label.trim().slice(0, 80) : "";
      if (!cid || !label) throw new ApiError(400, "Each modal input needs a custom_id and a label");
      return {
        custom_id: cid,
        label,
        placeholder: typeof o.placeholder === "string" ? o.placeholder.slice(0, 100) : undefined,
        required: o.required !== false,
      };
    });
    const modal = { title, custom_id: customId, inputs };
    it.answered = true;
    persist(s);
    publish({ type: "interaction.response", to: [it.userId], guildId: it.guildId, data: { interactionId: it.id, messageId: it.messageId, modal } });
    return { ok: true, modal };
  }
  throw new ApiError(400, "type must be reply, update or modal");
}

export function setThreadArchived(threadId: string, archived = true, actorId = ME): Channel {
  const s = getStore();
  const ch = requireChannel(s, threadId);
  if (ch.type !== "thread") throw new ApiError(400, "Only threads can be archived");
  requireChannelPerm(s, threadId, actorId, "MANAGE_THREADS");
  ch.archived = !!archived;
  ch.archivedAt = archived ? new Date().toISOString() : undefined;
  if (ch.guildId) addAudit(s, ch.guildId, actorId, archived ? "THREAD_ARCHIVE" : "THREAD_UNARCHIVE", `#${ch.name}`);
  persist(s);
  publish({ type: "channel.update", guildId: ch.guildId, channelId: ch.id, data: { channel: ch } });
  return ch;
}

export function updateChannelOverride(channelId: string, mode: string | null, userId = ME): UserSettings {
  const s = getStore();
  const ch = requireChannel(s, channelId);
  if (!canAccessChannel(s, userId, ch.id)) throw new ApiError(403, "You cannot view this channel");
  const stg = getSettings(s, userId);
  const map = { ...(stg.channelOverrides ?? {}) };
  if (mode === "all" || mode === null) delete map[channelId];
  else if (mode === "mentions" || mode === "none") map[channelId] = mode;
  else throw new ApiError(400, "mode must be all, mentions or none");
  stg.channelOverrides = map;
  persist(s);
  publish({ type: "settings.update", to: [userId] });
  return stg;
}

export function blockUser(targetId: string, actorId = ME): UserSettings {
  const s = getStore();
  if (targetId === actorId) throw new ApiError(400, "You cannot block yourself");
  if (!getMember(s, targetId)) throw new ApiError(404, "Member not found");
  const stg = getSettings(s, actorId);
  stg.blocked = [...new Set([...(stg.blocked ?? []), targetId])];
  s.friends = s.friends.filter(
    (f) => !((f.fromId === actorId && f.toId === targetId) || (f.fromId === targetId && f.toId === actorId)),
  );
  persist(s);
  publish({ type: "friend.update", to: [actorId, targetId] });
  publish({ type: "settings.update", to: [actorId] });
  return stg;
}

export function unblockUser(targetId: string, actorId = ME): UserSettings {
  const s = getStore();
  const stg = getSettings(s, actorId);
  stg.blocked = (stg.blocked ?? []).filter((x) => x !== targetId);
  persist(s);
  publish({ type: "settings.update", to: [actorId] });
  return stg;
}

export function closeDm(channelId: string, userId = ME): { ok: true } {
  const s = getStore();
  const ch = requireChannel(s, channelId);
  if (ch.guildId !== null || !(ch.recipientIds ?? []).includes(userId)) throw new ApiError(403, "Not your DM");
  const stg = getSettings(s, userId);
  stg.hiddenDms = [...new Set([...(stg.hiddenDms ?? []), channelId])];
  persist(s);
  publish({ type: "settings.update", to: [userId] });
  return { ok: true };
}

export function forwardMessage(messageId: string, targetChannelId: string, actorId = ME): Message {
  const s = getStore();
  const msg = s.messages.find((m) => m.id === messageId);
  if (!msg) throw new ApiError(404, "Message not found");
  const src = requireChannel(s, msg.channelId);
  if (!canAccessChannel(s, actorId, src.id)) throw new ApiError(403, "You cannot view this channel");
  const target = requireChannel(s, targetChannelId);
  if (target.type === "thread" && target.archived) throw new ApiError(403, "This thread is archived");
  const author = getMember(s, msg.authorId);
  const authorName = author?.name ?? "Webhook";
  return addMessage({
    channelId: targetChannelId,
    authorId: actorId,
    text: msg.text,
    attachments: msg.attachments.map((a) => ({ ...a })),
    stickerId: msg.stickerId,
    forwardedFrom: { channelId: src.id, channelName: src.name, authorName, ts: msg.ts },
  });
}


/* ------------------------------------------------------------------ */
/* Web push                                                            */
/* ------------------------------------------------------------------ */

async function deliverPush(s: Store, n: Notification, subs: PushSubscription[]): Promise<void> {
  const ch = s.channels.find((c) => c.id === n.channelId);
  const guild = ch?.guildId ? s.guilds.find((g) => g.id === ch.guildId) : undefined;
  const msg = s.messages.find((m) => m.id === n.messageId);
  const body = msg && (n.kind === "dm" || n.kind === "mention" || n.kind === "reply") ? `${n.text}: ${msg.text.slice(0, 140)}` : n.text;
  const payload = JSON.stringify({
    title: guild ? `${guild.name} · ${ch?.type === "dm" || ch?.type === "group-dm" ? "Direct message" : `#${ch?.name ?? ""}`}` : "Nexus",
    body,
    url: n.channelId ? `/#${n.channelId}` : "/",
    tag: n.id,
  });
  let changed = false;
  for (const sub of subs) {
    try {
      const res = await sendWebPush(sub, payload, { ttl: 600, urgent: n.kind === "dm" });
      if (res.gone) {
        s.pushSubscriptions = s.pushSubscriptions.filter((p) => p.id !== sub.id);
        changed = true;
      }
    } catch {
      /* endpoint unreachable: keep the subscription and try again next time */
    }
  }
  if (changed) persist(s);
}

export function addPushSubscription(
  userId: string,
  input: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } },
): { subscriptions: number } {
  const s = getStore();
  const endpoint = typeof input.endpoint === "string" ? input.endpoint.trim() : "";
  const p256dh = typeof input.keys?.p256dh === "string" ? input.keys.p256dh.trim() : "";
  const auth = typeof input.keys?.auth === "string" ? input.keys.auth.trim() : "";
  if (!endpoint || !p256dh || !auth) throw new ApiError(400, "endpoint and keys.p256dh and keys.auth are required");
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new ApiError(400, "endpoint must be a URL");
  }
  if (url.protocol !== "https:" && url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw new ApiError(400, "Push endpoints must use https");
  }
  try {
    const pub = Buffer.from(p256dh, "base64url");
    const sec = Buffer.from(auth, "base64url");
    if (pub.length !== 65 || sec.length !== 16) throw new Error("bad keys");
  } catch {
    throw new ApiError(400, "Invalid subscription keys");
  }
  s.pushSubscriptions = s.pushSubscriptions.filter((p) => !(p.userId === userId && p.endpoint === endpoint));
  const mine = s.pushSubscriptions.filter((p) => p.userId === userId);
  if (mine.length >= 10) s.pushSubscriptions = s.pushSubscriptions.filter((p) => p.id !== mine[0].id);
  s.pushSubscriptions.push({ id: nextId(s, "ps"), userId, endpoint, p256dh, auth, createdAt: new Date().toISOString() });
  persist(s);
  return { subscriptions: s.pushSubscriptions.filter((p) => p.userId === userId).length };
}

export function removePushSubscription(userId: string, endpoint: unknown): { subscriptions: number } {
  const s = getStore();
  if (typeof endpoint !== "string" || !endpoint) throw new ApiError(400, "endpoint required");
  s.pushSubscriptions = s.pushSubscriptions.filter((p) => !(p.userId === userId && p.endpoint === endpoint));
  persist(s);
  return { subscriptions: s.pushSubscriptions.filter((p) => p.userId === userId).length };
}


export function updateServerOverride(guildId: string, mode: string | null, userId = ME): UserSettings {
  const s = getStore();
  requireGuild(s, guildId);
  if (!isGuildMember(s, guildId, userId)) throw new ApiError(403, "Not a member of this server");
  const stg = getSettings(s, userId);
  const map = { ...(stg.serverOverrides ?? {}) };
  if (mode === "all" || mode === null) delete map[guildId];
  else if (mode === "mentions" || mode === "none") map[guildId] = mode;
  else throw new ApiError(400, "mode must be all, mentions or none");
  stg.serverOverrides = map;
  persist(s);
  publish({ type: "settings.update", to: [userId] });
  return stg;
}


/* ------------------------------------------------------------------ */
/* Forum channels                                                      */
/* ------------------------------------------------------------------ */

export type ForumPostView = {
  id: string;
  name: string;
  authorId: string;
  authorName: string;
  snippet: string;
  tags: string[];
  replyCount: number;
  messageCount: number;
  createdAt: string;
  lastActivityAt: string;
  resolved: boolean;
};

/** Auto-archive forum posts with no activity for forum.forumArchiveHours. Returns how many were archived. */
export function autoArchiveForumPosts(channelId: string, nowMs = Date.now()): number {
  const s = getStore();
  const forum = s.channels.find((c) => c.id === channelId);
  if (!forum || forum.type !== "forum" || !forum.forumArchiveHours || forum.forumArchiveHours <= 0) return 0;
  const cutoff = nowMs - forum.forumArchiveHours * 3600 * 1000;
  let count = 0;
  for (const t of s.channels) {
    if (t.type !== "thread" || t.parentId !== forum.id || t.archived) continue;
    const msgs = s.messages.filter((m) => m.channelId === t.id);
    const last = msgs.reduce((a, m) => (m.ts > a ? m.ts : a), t.createdAt ?? "");
    if (new Date(last).getTime() < cutoff) {
      t.archived = true;
      t.archivedAt = new Date(nowMs).toISOString();
      t.archivedBySystem = true;
      count++;
    }
  }
  if (count > 0) {
    addAudit(s, forum.guildId!, ME, "THREAD_ARCHIVE", `#${forum.name}: ${count} inactive post${count === 1 ? "" : "s"}`);
    persist(s);
    publish({ type: "channel.update", guildId: forum.guildId, channelId: forum.id });
  }
  return count;
}

/** Mark a forum post resolved or open again (author or Manage Threads). */
export function setForumPostResolved(threadId: string, resolved: boolean, actorId = ME): Channel {
  const s = getStore();
  const thread = requireChannel(s, threadId);
  if (thread.type !== "thread") throw new ApiError(400, "Only threads and forum posts can be resolved");
  const parent = thread.parentId ? s.channels.find((c) => c.id === thread.parentId) : undefined;
  if (!parent || parent.type !== "forum") throw new ApiError(400, "Only forum posts can be marked resolved");
  if (thread.ownerId !== actorId) requireChannelPerm(s, parent.id, actorId, "MANAGE_THREADS");
  thread.postResolved = !!resolved;
  addAudit(s, parent.guildId!, actorId, resolved ? "POST_RESOLVED" : "POST_REOPENED", `${thread.name} (#${parent.name})`);
  persist(s);
  publish({ type: "channel.update", guildId: parent.guildId, channelId: parent.id, data: { thread } });
  return thread;
}

/** Posts of a forum channel (threads with their first message) sorted by newest or latest activity. */
export function getForumPosts(channelId: string, opts: { sort?: string; tag?: string } = {}, viewerId = ME): ForumPostView[] {
  const s = getStore();
  const forum = requireChannel(s, channelId);
  if (forum.type !== "forum") throw new ApiError(400, "Not a forum channel");
  requireChannelAccess(s, channelId, viewerId);
  // Archive posts that have had no activity for the forum's archive-after setting.
  autoArchiveForumPosts(channelId);
  const sort = opts.sort === "latest" ? "latest" : opts.sort === "activity" ? "activity" : forum.forumSort === "latest" ? "latest" : "activity";
  const tag = (opts.tag ?? "").trim();
  const posts: ForumPostView[] = [];
  for (const t of s.channels) {
    if (t.type !== "thread" || t.parentId !== forum.id || t.archived) continue;
    if (tag && !(t.tags ?? []).includes(tag)) continue;
    const msgs = s.messages.filter((m) => m.channelId === t.id).sort((a, b) => a.ts.localeCompare(b.ts));
    const first = msgs[0];
    const last = msgs[msgs.length - 1];
    const author = getMember(s, t.ownerId ?? first?.authorId ?? "");
    posts.push({
      id: t.id,
      name: t.name,
      authorId: t.ownerId ?? first?.authorId ?? "",
      authorName: author?.name ?? "Unknown",
      snippet: first?.text ?? "",
      tags: t.tags ?? [],
      replyCount: Math.max(0, msgs.length - 1),
      messageCount: msgs.length,
      createdAt: t.createdAt ?? first?.ts ?? new Date(0).toISOString(),
      lastActivityAt: last?.ts ?? t.createdAt ?? new Date(0).toISOString(),
      resolved: !!t.postResolved,
    });
  }
  posts.sort((a, b) => (sort === "latest" ? b.createdAt.localeCompare(a.createdAt) : b.lastActivityAt.localeCompare(a.lastActivityAt)) || b.id.localeCompare(a.id));
  return posts;
}

/** Create a forum post: a thread in the forum plus its first message. */
export function createForumPost(channelId: string, input: { title: string; content: string; tags?: string[] }, actorId = ME): { thread: Channel; post: ForumPostView } {
  const s = getStore();
  const forum = requireChannel(s, channelId);
  if (forum.type !== "forum") throw new ApiError(400, "Not a forum channel");
  const title = (input.title ?? "").trim().slice(0, 80);
  const content = (input.content ?? "").trim().slice(0, 2000);
  if (!title) throw new ApiError(400, "Post title is required");
  if (!content) throw new ApiError(400, "Post message is required");
  const thread = createThread(channelId, { name: title, actorId, tags: input.tags });
  addMessage({ channelId: thread.id, authorId: actorId, text: content });
  const post = getForumPosts(channelId, {}, actorId).find((p) => p.id === thread.id)!;
  return { thread, post };
}


/* ------------------------------------------------------------------ */
/* Announcement channels: follow + crosspost                           */
/* ------------------------------------------------------------------ */

export type FollowView = {
  id: string;
  sourceChannelId: string;
  sourceChannelName: string;
  sourceGuildId: string;
  sourceGuildName: string;
  targetChannelId: string;
  targetChannelName: string;
  targetGuildId: string;
  targetGuildName: string;
  addedBy: string;
  createdAt: string;
};

function followView(s: Store, f: AnnouncementFollow): FollowView {
  const src = s.channels.find((c) => c.id === f.sourceChannelId);
  const tgt = s.channels.find((c) => c.id === f.targetChannelId);
  return {
    id: f.id,
    sourceChannelId: f.sourceChannelId,
    sourceChannelName: src?.name ?? "deleted",
    sourceGuildId: src?.guildId ?? "",
    sourceGuildName: s.guilds.find((g) => g.id === src?.guildId)?.name ?? "Unknown server",
    targetChannelId: f.targetChannelId,
    targetChannelName: tgt?.name ?? "deleted",
    targetGuildId: tgt?.guildId ?? "",
    targetGuildName: s.guilds.find((g) => g.id === tgt?.guildId)?.name ?? "Unknown server",
    addedBy: f.addedBy,
    createdAt: f.createdAt,
  };
}

/** Follow an announcement channel from another server into a channel of my server. */
export function followAnnouncement(sourceChannelId: string, targetChannelId: string, actorId = ME): AnnouncementFollow {
  const s = getStore();
  const source = requireChannel(s, sourceChannelId);
  const target = requireChannel(s, targetChannelId);
  if (source.type !== "announcement") throw new ApiError(400, "Only announcement channels can be followed");
  if (!source.guildId || !target.guildId) throw new ApiError(400, "Follow only works between servers");
  if (source.guildId === target.guildId) throw new ApiError(400, "Pick an announcement channel from another server");
  if (target.type !== "text" && target.type !== "announcement") throw new ApiError(400, "Follow into a text or announcement channel");
  requireChannelAccess(s, sourceChannelId, actorId);
  requireGuildPerm(s, target.guildId, actorId, "MANAGE_WEBHOOKS");
  if (s.announcementFollows.some((f) => f.sourceChannelId === sourceChannelId && f.targetChannelId === targetChannelId)) {
    throw new ApiError(409, "This channel already follows that announcement channel");
  }
  const follow: AnnouncementFollow = {
    id: nextId(s, "af"),
    sourceChannelId,
    targetChannelId,
    addedBy: actorId,
    createdAt: new Date().toISOString(),
  };
  s.announcementFollows.push(follow);
  addAudit(s, target.guildId, actorId, "ANNOUNCEMENT_FOLLOW", `#${target.name} follows #${source.name}`, `${s.guilds.find((g) => g.id === source.guildId)?.name ?? "server"}/#${source.name}`);
  persist(s);
  publish({ type: "channel.update", guildId: target.guildId });
  publish({ type: "channel.update", guildId: source.guildId });
  return follow;
}

export function unfollowAnnouncement(targetChannelId: string, sourceChannelId: string, actorId = ME): void {
  const s = getStore();
  const target = requireChannel(s, targetChannelId);
  if (!target.guildId) throw new ApiError(400, "Not a server channel");
  requireGuildPerm(s, target.guildId, actorId, "MANAGE_WEBHOOKS");
  const f = s.announcementFollows.find((x) => x.sourceChannelId === sourceChannelId && x.targetChannelId === targetChannelId);
  if (!f) throw new ApiError(404, "This channel does not follow that announcement channel");
  s.announcementFollows = s.announcementFollows.filter((x) => x !== f);
  const src = s.channels.find((c) => c.id === sourceChannelId);
  addAudit(s, target.guildId, actorId, "ANNOUNCEMENT_UNFOLLOW", `#${target.name} ← #${src?.name ?? "deleted"}`);
  persist(s);
  publish({ type: "channel.update", guildId: target.guildId });
  if (src?.guildId) publish({ type: "channel.update", guildId: src.guildId });
}

/** What one channel follows (incoming follows) and announcement channels from other servers it can follow. */
export function getChannelFollows(targetChannelId: string, actorId = ME): { followers: FollowView[]; available: Array<{ id: string; name: string; guildId: string; guildName: string }> } {
  const s = getStore();
  const target = requireChannel(s, targetChannelId);
  if (!target.guildId) return { followers: [], available: [] };
  requireChannelAccess(s, targetChannelId, actorId);
  const followers = s.announcementFollows.filter((f) => f.targetChannelId === targetChannelId).map((f) => followView(s, f));
  const canManage = guildPermission(s, target.guildId, actorId, "MANAGE_WEBHOOKS");
  const available: Array<{ id: string; name: string; guildId: string; guildName: string }> = [];
  if (canManage) {
    for (const ch of s.channels) {
      if (ch.type !== "announcement" || !ch.guildId || ch.guildId === target.guildId) continue;
      if (!canAccessChannel(s, actorId, ch.id)) continue;
      if (s.announcementFollows.some((f) => f.sourceChannelId === ch.id && f.targetChannelId === targetChannelId)) continue;
      available.push({ id: ch.id, name: ch.name, guildId: ch.guildId, guildName: s.guilds.find((g) => g.id === ch.guildId)?.name ?? "Server" });
    }
  }
  return { followers, available };
}

/** All follows that start from this announcement channel (shown on the announcement channel). */
export function getAnnouncementFollowers(sourceChannelId: string, actorId = ME): FollowView[] {
  const s = getStore();
  const source = requireChannel(s, sourceChannelId);
  if (source.type !== "announcement") return [];
  requireChannelAccess(s, sourceChannelId, actorId);
  return s.announcementFollows.filter((f) => f.sourceChannelId === sourceChannelId).map((f) => followView(s, f));
}

/** Publish (crosspost) an announcement message to every channel that follows it. */
export function crosspostMessage(messageId: string, actorId = ME): { message: Message; delivered: number } {
  const s = getStore();
  const msg = s.messages.find((m) => m.id === messageId);
  if (!msg) throw new ApiError(404, "Message not found");
  const ch = requireChannel(s, msg.channelId);
  if (ch.type !== "announcement") throw new ApiError(400, "Only messages in an announcement channel can be published to followers");
  if (msg.crosspostedAt) throw new ApiError(409, "This message is already published to followers");
  if (actorId !== msg.authorId) requireChannelPerm(s, ch.id, actorId, "MANAGE_MESSAGES");
  msg.crosspostedAt = new Date().toISOString();
  const follows = s.announcementFollows.filter((f) => f.sourceChannelId === ch.id);
  const sentTo: string[] = [];
  for (const f of follows) {
    const target = s.channels.find((c) => c.id === f.targetChannelId);
    if (!target || !target.guildId) continue;
    const copy = addMessage({
      channelId: target.id,
      authorId: msg.authorId,
      text: msg.text,
      kind: msg.kind === "action" ? "action" : "text",
      attachments: msg.attachments,
      trusted: true,
    });
    copy.crosspostedFrom = { guildId: ch.guildId!, channelId: ch.id, channelName: ch.name, messageId: msg.id };
    sentTo.push(`#${target.name}`);
  }
  if (ch.guildId) {
    addAudit(s, ch.guildId, actorId, "MESSAGE_CROSSPOST", `${getMember(s, msg.authorId)?.name ?? msg.authorId}: ${msg.text.slice(0, 40) || "(attachment)"}`, sentTo.length ? `to ${sentTo.join(", ")}` : "no followers yet");
    persist(s);
    publish({ type: "message.update", guildId: ch.guildId, channelId: ch.id, data: { message: viewMessage(msg, actorId) } });
  }
  return { message: msg, delivered: sentTo.length };
}


/* ------------------------------------------------------------------ */
/* App (slash) commands for bots                                       */
/* ------------------------------------------------------------------ */

export const APP_COMMAND_OPTION_TYPES = ["string", "integer", "number", "boolean"] as const;

function viewAppCommand(s: Store, c: AppCommand): AppCommandView {
  return { ...c, botName: getMember(s, c.botId)?.name ?? "Bot" };
}

/** Slash commands available in a server (its own commands plus global ones). */
export function listAppCommands(guildId?: string | null): AppCommandView[] {
  const s = getStore();
  return (s.appCommands ?? [])
    .filter((c) => c.guildId === null || (!!guildId && c.guildId === guildId))
    .map((c) => viewAppCommand(s, c));
}

const APP_ARG_TYPES = ["string", "integer", "number", "boolean", "user", "role", "channel"];
const APP_SUB_TYPES = ["subcommand", "subcommand_group"];
const APP_ARG_NAME = /^[a-z0-9_-]{1,32}$/;

function appOptionName(raw: unknown, index: number): string {
  const name = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!APP_ARG_NAME.test(name)) throw new ApiError(400, `Option ${index + 1}: name must be 1-32 lowercase letters, digits, - or _`);
  return name;
}

function cleanAppArg(raw: unknown, index: number): AppCommandOption {
  const o = (raw ?? {}) as Record<string, unknown>;
  const name = appOptionName(o.name, index);
  const type = String(o.type ?? "string");
  if (!APP_ARG_TYPES.includes(type)) {
    throw new ApiError(400, `Option ${name}: type must be one of string, integer, number, boolean, user, role, channel`);
  }
  const out: AppCommandOption = {
    name,
    type: type as AppCommandOption["type"],
    description: typeof o.description === "string" ? o.description.trim().slice(0, 100) : undefined,
    required: o.required === true,
  };
  if (Array.isArray(o.choices) && o.choices.length > 0) {
    if (!["string", "integer", "number"].includes(type)) {
      throw new ApiError(400, `Option ${name}: choices are only allowed for string, integer and number`);
    }
    if (o.choices.length > 25) throw new ApiError(400, `Option ${name}: at most 25 choices`);
    out.choices = o.choices.map((v) => String(v).trim().slice(0, 100)).filter(Boolean);
    if (out.choices.length === 0) throw new ApiError(400, `Option ${name}: choices cannot be empty`);
  }
  if (o.autocomplete === true) {
    if (!["string", "integer", "number"].includes(type)) {
      throw new ApiError(400, `Option ${name}: autocomplete is only allowed for string, integer and number`);
    }
    if (out.choices) throw new ApiError(400, `Option ${name}: use either choices or autocomplete, not both`);
    out.autocomplete = true;
  }
  return out;
}

function cleanSubcommand(raw: unknown, index: number): AppCommandOption {
  const o = (raw ?? {}) as Record<string, unknown>;
  const name = appOptionName(o.name, index);
  const rawOpts = o.options === undefined ? [] : o.options;
  if (!Array.isArray(rawOpts) || rawOpts.length > 10) throw new ApiError(400, `Subcommand ${name}: options must be an array of 0 to 10 items`);
  const options = rawOpts.map((x, i) => {
    const t = String(((x ?? {}) as Record<string, unknown>).type ?? "string");
    if (APP_SUB_TYPES.includes(t)) throw new ApiError(400, `Subcommand ${name}: subcommands cannot be nested`);
    return cleanAppArg(x, i);
  });
  if (new Set(options.map((x) => x.name)).size !== options.length) throw new ApiError(400, `Subcommand ${name}: option names must be unique`);
  return {
    name,
    type: "subcommand",
    description: typeof o.description === "string" ? o.description.trim().slice(0, 100) : undefined,
    options,
  };
}

function cleanAppOption(raw: unknown, index: number): AppCommandOption {
  const o = (raw ?? {}) as Record<string, unknown>;
  const type = String(o.type ?? "string");
  if (type === "subcommand") return cleanSubcommand(raw, index);
  if (type === "subcommand_group") {
    const name = appOptionName(o.name, index);
    const rawSubs = o.options;
    if (!Array.isArray(rawSubs) || rawSubs.length < 1 || rawSubs.length > 25) {
      throw new ApiError(400, `Subcommand group ${name}: needs 1 to 25 subcommands`);
    }
    const subs = rawSubs.map((x, i) => {
      const t = String(((x ?? {}) as Record<string, unknown>).type ?? "");
      if (t !== "subcommand") throw new ApiError(400, `Subcommand group ${name}: each item must be a subcommand`);
      return cleanSubcommand(x, i);
    });
    if (new Set(subs.map((x) => x.name)).size !== subs.length) throw new ApiError(400, `Subcommand group ${name}: subcommand names must be unique`);
    return {
      name,
      type: "subcommand_group",
      description: typeof o.description === "string" ? o.description.trim().slice(0, 100) : undefined,
      options: subs,
    };
  }
  return cleanAppArg(raw, index);
}

function isSubOption(o: AppCommandOption): boolean {
  return o.type === "subcommand" || o.type === "subcommand_group";
}

/** A bot registers (or replaces) a slash command. POST /api/app-commands with the bot token. */
export function registerAppCommand(
  input: { name?: unknown; description?: unknown; guildId?: unknown; options?: unknown },
  botId: string = "",
): AppCommandView {
  const s = getStore();
  const bot = s.bots.find((b) => b.id === botId);
  if (!bot) throw new ApiError(401, "Bot token required");
  const name = typeof input.name === "string" ? input.name.trim().replace(/^\//, "").toLowerCase() : "";
  if (!APP_ARG_NAME.test(name)) throw new ApiError(400, "name must be 1-32 lowercase letters, digits, - or _");
  const description = typeof input.description === "string" ? input.description.trim().slice(0, 100) : "";
  if (!description) throw new ApiError(400, "description is required");
  let guildId: string | null = null;
  if (typeof input.guildId === "string" && input.guildId) {
    requireGuildMember(s, input.guildId, bot.id);
    guildId = input.guildId;
  }
  const rawOptions = input.options === undefined ? [] : input.options;
  if (!Array.isArray(rawOptions) || rawOptions.length > 25) throw new ApiError(400, "options must be an array of 0 to 25 items");
  const options = rawOptions.map((o, i) => cleanAppOption(o, i));
  if (options.length > 0) {
    const subs = options.filter(isSubOption);
    if (subs.length > 0 && subs.length !== options.length) throw new ApiError(400, "Cannot mix subcommands with arguments at the top level");
    if (subs.length === 0 && options.length > 10) throw new ApiError(400, "A command can have 0 to 10 arguments, or subcommands");
  }
  if (new Set(options.map((o) => o.name)).size !== options.length) throw new ApiError(400, "Option names must be unique");
  const existing = (s.appCommands ?? []).find((c) => c.botId === bot.id && c.guildId === guildId && c.name === name);
  if (existing) {
    existing.description = description;
    existing.options = options;
  } else {
    s.appCommands = s.appCommands ?? [];
    s.appCommands.push({ id: nextId(s, "ac"), botId: bot.id, guildId, name, description, options, createdAt: new Date().toISOString() });
  }
  persist(s);
  return viewAppCommand(s, existing ?? s.appCommands[s.appCommands.length - 1]);
}

/** Remove one of the bot's commands. */
export function deleteAppCommand(name: string, guildId: string | null, botId: string): void {
  const s = getStore();
  const clean = (name ?? "").trim().replace(/^\//, "").toLowerCase();
  const idx = (s.appCommands ?? []).findIndex((c) => c.botId === botId && c.guildId === guildId && c.name === clean);
  if (idx < 0) throw new ApiError(404, "Command not found");
  s.appCommands.splice(idx, 1);
  persist(s);
}

function parseCommandTokens(raw: string): string[] {
  // Tokens: plain words, "quoted words", name:"quoted value", name:value.
  const out: string[] = [];
  const re = /([a-z0-9_-]+):"([^"]*)"|([a-z0-9_-]+):'([^']*)'|"([^"]*)"|'([^']*)'|(\S+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    if (m[1] !== undefined) out.push(`${m[1].toLowerCase()}:${m[2]}`);
    else if (m[3] !== undefined) out.push(`${m[3].toLowerCase()}:${m[4]}`);
    else out.push(m[5] ?? m[6] ?? m[7] ?? "");
  }
  return out;
}

/** Human-readable usage line for a command or subcommand, for error messages. */
function commandUsage(cmdName: string, defs: AppCommandOption[], prefix: string[] = []): string {
  const sub = defs.filter(isSubOption);
  if (sub.length === 0) {
    const hint = defs.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`)).join(" ");
    return `/${[cmdName, ...prefix].join(" ")}${hint ? " " + hint : ""}`;
  }
  const parts: string[] = [];
  for (const o of sub) {
    if (o.type === "subcommand_group") {
      for (const sc of o.options ?? []) parts.push(commandUsage(cmdName, sc.options ?? [], [...prefix, o.name, sc.name]));
    } else {
      parts.push(commandUsage(cmdName, o.options ?? [], [...prefix, o.name]));
    }
  }
  return parts.join(" | ");
}

function resolveMemberArg(s: Store, ch: Channel, raw: string): Member {
  const clean = raw.replace(/^<@!?/, "").replace(/>$/, "").replace(/^@/, "").trim();
  const m = s.members.find((x) => x.id === clean) ?? s.members.find((x) => x.name.toLowerCase() === clean.toLowerCase());
  if (!m) return undefined as unknown as Member;
  return ch.guildId && !isGuildMember(s, ch.guildId, m.id) ? (undefined as unknown as Member) : m;
}

function resolveRoleArg(s: Store, guildId: string | null, raw: string): Role | undefined {
  if (!guildId) return undefined;
  const clean = raw.replace(/^@/, "").trim().toLowerCase();
  return s.roles.find((r) => r.guildId === guildId && (r.id === raw || r.name.replace(/^@/, "").toLowerCase() === clean));
}

function resolveChannelArg(s: Store, guildId: string | null, raw: string): Channel | undefined {
  const clean = raw.replace(/^#/, "").trim().toLowerCase();
  return s.channels.find((c) => (!guildId || c.guildId === guildId) && c.type !== "dm" && c.type !== "group-dm" && (c.id === raw || c.name.toLowerCase() === clean));
}

/** Run a bot slash command: resolve subcommand, validate typed arguments, create a command interaction and send it to the bot. */
export function runAppCommand(
  channelId: string,
  name: string,
  args: { raw?: string; options?: Record<string, unknown>; subcommand?: string },
  userId = ME,
): { interaction: Record<string, unknown>; command: { name: string; description: string; options: AppCommandOption[] } } {
  const s = getStore();
  const ch = requireChannel(s, channelId);
  requireChannelAccess(s, ch.id, userId);
  requireChannelPerm(s, ch.id, userId, "SEND_MESSAGES");
  const clean = (name ?? "").trim().replace(/^\//, "").toLowerCase();
  const guildId = ch.guildId;
  const cmd = (s.appCommands ?? []).find((c) => c.name === clean && c.guildId === guildId) ?? (s.appCommands ?? []).find((c) => c.name === clean && c.guildId === null);
  if (!cmd) throw new ApiError(404, `Unknown command: /${clean}`);
  const tokens = parseCommandTokens(typeof args.raw === "string" ? args.raw : "");
  const provided = args.options && typeof args.options === "object" ? args.options : {};

  // Subcommands: "/tag manage show name". A caller can also pass "subcommand": "manage show".
  let defs = cmd.options;
  const subPath: string[] = [];
  if (cmd.options.length > 0 && cmd.options.every(isSubOption)) {
    const pathTokens = typeof args.subcommand === "string" && args.subcommand.trim() ? args.subcommand.trim().toLowerCase().split(/\s+/) : tokens.slice();
    const isFromTokens = !(typeof args.subcommand === "string" && args.subcommand.trim());
    const top = cmd.options.find((o) => o.name === pathTokens[0]);
    if (!top) {
      throw new ApiError(400, pathTokens[0] ? `Unknown subcommand: ${pathTokens[0]}. Use: ${commandUsage(cmd.name, cmd.options)}` : `Missing subcommand. Use: ${commandUsage(cmd.name, cmd.options)}`);
    }
    subPath.push(top.name);
    let consumed = 1;
    if (top.type === "subcommand_group") {
      const second = (top.options ?? []).find((o) => o.name === pathTokens[1]);
      if (!second) {
        throw new ApiError(400, pathTokens[1] ? `Unknown subcommand: ${top.name} ${pathTokens[1]}. Use: ${commandUsage(cmd.name, cmd.options)}` : `Missing subcommand for ${top.name}. Use: ${commandUsage(cmd.name, cmd.options)}`);
      }
      subPath.push(second.name);
      consumed = 2;
      defs = second.options ?? [];
    } else {
      defs = top.options ?? [];
    }
    if (isFromTokens) tokens.splice(0, consumed);
  }

  const argNames = new Set(defs.map((o) => o.name));
  const named: Record<string, string> = {};
  const positional: string[] = [];
  for (const t of tokens) {
    const m = /^([a-z0-9_-]+):([\s\S]*)$/.exec(t);
    const key = m ? m[1].toLowerCase() : "";
    if (m && argNames.has(key) && named[key] === undefined && provided[key] === undefined) named[key] = m[2];
    else positional.push(t);
  }
  const values: Record<string, string> = {};
  const prefix = [cmd.name, ...subPath].join(" ");
  let posIdx = 0;
  for (const opt of defs) {
    const rawVal = provided[opt.name] !== undefined ? provided[opt.name] : named[opt.name] !== undefined ? named[opt.name] : positional[posIdx++];
    if (rawVal === undefined || rawVal === null || String(rawVal) === "") {
      if (opt.required) throw new ApiError(400, `Missing argument: ${opt.name}. Use: /${prefix} ${defs.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`)).join(" ")}`);
      continue;
    }
    const str = String(rawVal);
    if (opt.type === "integer") {
      const n = Number(str);
      if (!Number.isInteger(n)) throw new ApiError(400, `Argument ${opt.name} must be a whole number`);
      if (opt.choices && !opt.choices.includes(str)) throw new ApiError(400, `Argument ${opt.name}: ${str} is not one of: ${opt.choices.join(", ")}`);
      values[opt.name] = String(n);
    } else if (opt.type === "number") {
      const n = Number(str);
      if (!Number.isFinite(n)) throw new ApiError(400, `Argument ${opt.name} must be a number`);
      if (opt.choices && !opt.choices.includes(str)) throw new ApiError(400, `Argument ${opt.name}: ${str} is not one of: ${opt.choices.join(", ")}`);
      values[opt.name] = String(n);
    } else if (opt.type === "boolean") {
      const t = str.toLowerCase();
      if (["true", "1", "yes", "on"].includes(t)) values[opt.name] = "true";
      else if (["false", "0", "no", "off"].includes(t)) values[opt.name] = "false";
      else throw new ApiError(400, `Argument ${opt.name} must be true or false`);
    } else if (opt.type === "user") {
      const m = resolveMemberArg(s, ch, str);
      if (!m) throw new ApiError(400, `Argument ${opt.name}: user "${str}" was not found in this server`);
      values[opt.name] = m.id;
    } else if (opt.type === "role") {
      const r = resolveRoleArg(s, guildId, str);
      if (!r) throw new ApiError(400, `Argument ${opt.name}: role "${str}" was not found in this server`);
      values[opt.name] = r.id;
    } else if (opt.type === "channel") {
      const c = resolveChannelArg(s, guildId, str);
      if (!c) throw new ApiError(400, `Argument ${opt.name}: channel "${str}" was not found in this server`);
      values[opt.name] = c.id;
    } else {
      if (opt.choices && !opt.choices.includes(str)) throw new ApiError(400, `Argument ${opt.name}: ${str} is not one of: ${opt.choices.join(", ")}`);
      values[opt.name] = str.slice(0, 500);
    }
  }
  const subcommand = subPath.join(" ");
  const interaction: Interaction = {
    id: nextId(s, "int"),
    type: "command",
    customId: subcommand ? `command:${cmd.name}:${subPath.join(":")}` : `command:${cmd.name}`,
    messageId: "",
    botId: cmd.botId,
    subcommand: subcommand || undefined,
    channelId: ch.id,
    guildId: ch.guildId,
    userId,
    values,
    createdAt: new Date().toISOString(),
  };
  s.interactions.push(interaction);
  if (s.interactions.length > 200) s.interactions = s.interactions.slice(-200);
  persist(s);
  publish({
    type: "interaction.create",
    to: [cmd.botId],
    guildId: ch.guildId,
    channelId: ch.id,
    data: {
      id: interaction.id,
      type: "command",
      custom_id: interaction.customId,
      command_name: cmd.name,
      subcommand: subcommand || undefined,
      options: values,
      channel_id: ch.id,
      guild_id: ch.guildId,
      user_id: userId,
      created_at: interaction.createdAt,
    },
  });
  return {
    interaction: {
      id: interaction.id,
      type: "command",
      customId: interaction.customId,
      commandName: cmd.name,
      subcommand: subcommand || undefined,
      args: values,
      channelId: ch.id,
      guildId: ch.guildId,
      botId: cmd.botId,
      userId,
      createdAt: interaction.createdAt,
    },
    command: { name: cmd.name, description: cmd.description, options: cmd.options },
  };
}

/** Autocomplete choices for one argument of a bot command (subcommand path optional). */
export async function autocompleteAppCommand(
  guildId: string | null,
  name: string,
  option: string,
  query: string,
  subcommand = "",
  actorId = ME,
  channelId?: string | null,
): Promise<string[]> {
  const s = getStore();
  const clean = (name ?? "").trim().replace(/^\//, "").toLowerCase();
  const cmd = (s.appCommands ?? []).find((c) => c.name === clean && !!guildId && c.guildId === guildId) ?? (s.appCommands ?? []).find((c) => c.name === clean && c.guildId === null);
  if (!cmd) return [];
  let defs = cmd.options;
  if (defs.length > 0 && defs.every(isSubOption)) {
    const path = (subcommand ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    const top = defs.find((o) => o.name === path[0]);
    if (!top) return [];
    if (top.type === "subcommand_group") {
      const second = (top.options ?? []).find((o) => o.name === path[1]);
      if (!second) return [];
      defs = second.options ?? [];
    } else {
      defs = top.options ?? [];
    }
  }
  const opt = defs.find((o) => o.name === option);
  if (!opt) return [];
  const q = (query ?? "").toLowerCase();
  if (opt.choices) return opt.choices.filter((v) => v.toLowerCase().includes(q)).slice(0, 25);
  if (opt.autocomplete) {
    const timeout = Number(process.env.NEXUS_AUTOCOMPLETE_TIMEOUT_MS ?? 900);
    const choices = await waitForAutocomplete(
      cmd.botId,
      {
        command_name: cmd.name,
        subcommand: subcommand || undefined,
        option: opt.name,
        query: query ?? "",
        guild_id: guildId,
        channel_id: channelId ?? undefined,
        user_id: actorId,
      },
      Number.isFinite(timeout) && timeout > 0 ? timeout : 900,
    );
    return choices.map((c) => c.value).filter(Boolean).slice(0, 25);
  }
  return [];
}

/** A bot answers an autocomplete request with its own choices (strings or { name, value }). */
export function answerAutocomplete(id: string, actorId: string, body: Record<string, unknown>): { ok: true; count: number } {
  const entry = getPendingAutocomplete(id);
  if (!entry) throw new ApiError(404, "Autocomplete request not found or expired");
  if (entry.botId !== actorId) throw new ApiError(403, "Only the bot that owns this command can answer autocomplete");
  const raw = Array.isArray(body.choices) ? body.choices : [];
  const choices = raw
    .slice(0, 25)
    .map((c: unknown) => {
      if (typeof c === "string") return { name: c.slice(0, 100), value: c.slice(0, 100) };
      const o = (c ?? {}) as Record<string, unknown>;
      const value = typeof o.value === "string" ? o.value.slice(0, 100) : "";
      const name = typeof o.name === "string" && o.name.trim() ? o.name.slice(0, 100) : value;
      return { name, value };
    })
    .filter((c) => c.value);
  resolveAutocomplete(id, choices);
  return { ok: true, count: choices.length };
}

export { listPendingAutocomplete };


/* ------------------------------------------------------------------ */
/* Member-level permission editing (no role needed)                    */
/* ------------------------------------------------------------------ */

export type MemberPermissionRow = {
  key: string;
  label: string;
  description: string;
  group: string;
  /** The member gets this permission from a role. */
  roleInherited: boolean;
  /** Member-level allow override. */
  allow: boolean;
  /** Member-level deny override. */
  deny: boolean;
  /** Effective server permission after roles + member overrides. */
  effective: boolean;
};

/** Every permission for one member with role-inherited, allow, deny and effective states. */
export function getMemberPermissions(guildId: string, memberId: string, actorId = ME) {
  const s = getStore();
  const guild = requireGuild(s, guildId);
  requireGuildMember(s, guildId, actorId);
  requireGuildMember(s, guildId, memberId);
  const target = getMember(s, memberId);
  if (!target) throw new ApiError(404, "Member not found");
  const canEdit = guildPermission(s, guildId, actorId, "MANAGE_ROLES");
  const roleSet = new Set<string>();
  let roleAdmin = false;
  for (const r of s.roles) {
    if (r.guildId !== guildId) continue;
    if (r.id === guildId || r.memberIds.includes(memberId)) {
      for (const p of r.permissions) roleSet.add(p);
      if (r.permissions.includes("ADMINISTRATOR")) roleAdmin = true;
    }
  }
  const ov = s.memberPermissions?.[guildId]?.[memberId] ?? { allow: [], deny: [] };
  const isOwner = guild.ownerId === memberId;
  const permissions: MemberPermissionRow[] = PERMISSIONS.map((p) => {
    const roleInherited = roleSet.has(p.key);
    const deny = ov.deny.includes(p.key);
    const allow = ov.allow.includes(p.key);
    const base = deny ? false : allow ? true : roleInherited;
    return {
      key: p.key,
      label: p.label,
      description: p.description,
      group: p.group,
      roleInherited,
      allow,
      deny,
      effective: isOwner || roleAdmin ? true : base,
    };
  });
  return {
    guildId,
    memberId,
    memberName: target.name,
    isAdmin: roleAdmin || isOwner,
    isOwner,
    canEdit,
    permissions,
  };
}

/** Allow, deny or inherit (clear) one permission for one member. Needs Manage Roles. */
export function setMemberPermission(
  guildId: string,
  memberId: string,
  perm: string,
  state: "allow" | "deny" | "inherit",
  actorId = ME,
) {
  const s = getStore();
  const guild = requireGuildPerm(s, guildId, actorId, "MANAGE_ROLES");
  if (guild.ownerId === memberId) throw new ApiError(400, "The server owner always has every permission");
  requireGuildMember(s, guildId, memberId);
  if (!PERMISSIONS.some((p) => p.key === perm)) throw new ApiError(400, "Unknown permission");
  if (state === "allow" && !guildPermission(s, guildId, actorId, perm)) {
    throw new ApiError(403, `You cannot grant ${perm}: you do not have it yourself`);
  }
  s.memberPermissions ??= {};
  const gm = (s.memberPermissions[guildId] ??= {});
  const cur = gm[memberId] ?? { allow: [], deny: [] };
  if (state === "allow") {
    cur.allow = [...new Set([...cur.allow, perm])];
    cur.deny = cur.deny.filter((p) => p !== perm);
  } else if (state === "deny") {
    cur.deny = [...new Set([...cur.deny, perm])];
    cur.allow = cur.allow.filter((p) => p !== perm);
  } else {
    cur.allow = cur.allow.filter((p) => p !== perm);
    cur.deny = cur.deny.filter((p) => p !== perm);
  }
  if (cur.allow.length === 0 && cur.deny.length === 0) delete gm[memberId];
  else gm[memberId] = cur;
  const action = state === "allow" ? "MEMBER_PERMISSION_ALLOW" : state === "deny" ? "MEMBER_PERMISSION_DENY" : "MEMBER_PERMISSION_INHERIT";
  addAudit(s, guildId, actorId, action, `${getMember(s, memberId)?.name ?? memberId}: ${perm}`);
  persist(s);
  publish({ type: "channel.update", guildId });
  return getMemberPermissions(guildId, memberId, actorId);
}
