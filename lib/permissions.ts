import type { PermissionOverwrite, Store } from "./types";

export type PermGroup = "General" | "Membership" | "Text" | "Voice" | "Advanced";

export type PermDef = {
  key: string;
  label: string;
  description: string;
  group: PermGroup;
  /** Permissions that imply this one. */
  implies?: string[];
};

export const PERMISSIONS: PermDef[] = [
  { key: "VIEW_CHANNEL", label: "View Channel", description: "See the channel and its messages.", group: "General" },
  { key: "MANAGE_CHANNELS", label: "Manage Channels", description: "Create, edit and delete channels and categories.", group: "General" },
  { key: "MANAGE_ROLES", label: "Manage Roles", description: "Create and edit roles and channel permissions.", group: "General" },
  { key: "MANAGE_GUILD", label: "Manage Server", description: "Edit server name, invites, integrations and settings.", group: "General" },
  { key: "VIEW_AUDIT_LOG", label: "View Audit Log", description: "Read the server audit log.", group: "General" },
  { key: "MANAGE_EMOJIS", label: "Manage Expressions", description: "Add and delete emoji and stickers.", group: "General" },
  { key: "CREATE_INVITES", label: "Create Invite", description: "Create invite links for this channel.", group: "General" },
  { key: "CHANGE_NICKNAME", label: "Change Nickname", description: "Change your own nickname.", group: "Membership" },
  { key: "MANAGE_NICKNAMES", label: "Manage Nicknames", description: "Change other members' nicknames.", group: "Membership" },
  { key: "KICK_MEMBERS", label: "Kick Members", description: "Remove members from the server.", group: "Membership" },
  { key: "BAN_MEMBERS", label: "Ban Members", description: "Ban members and manage bans.", group: "Membership" },
  { key: "MODERATE_MEMBERS", label: "Timeout Members", description: "Temporarily mute members.", group: "Membership" },
  { key: "SEND_MESSAGES", label: "Send Messages", description: "Send messages in the channel.", group: "Text" },
  { key: "READ_MESSAGE_HISTORY", label: "Read History", description: "Read messages sent before now.", group: "Text" },
  { key: "ADD_REACTIONS", label: "Add Reactions", description: "React with emoji.", group: "Text" },
  { key: "ATTACH_FILES", label: "Attach Files", description: "Upload files and images.", group: "Text" },
  { key: "EMBED_LINKS", label: "Embed Links", description: "Links from messages show a preview.", group: "Text" },
  { key: "MENTION_EVERYONE", label: "Mention @everyone", description: "Ping everyone in the server.", group: "Text" },
  { key: "MANAGE_MESSAGES", label: "Manage Messages", description: "Delete and pin messages from other members.", group: "Text" },
  { key: "PIN_MESSAGES", label: "Pin Messages", description: "Pin messages in the channel.", group: "Text" },
  { key: "CREATE_THREADS", label: "Create Threads", description: "Start threads in the channel.", group: "Text" },
  { key: "MANAGE_THREADS", label: "Manage Threads", description: "Edit and delete threads.", group: "Text" },
  { key: "MANAGE_WEBHOOKS", label: "Manage Webhooks", description: "Create and delete webhooks.", group: "Advanced" },
  { key: "MOVE_MEMBERS", label: "Move Members", description: "Move people between speakers and the audience on a stage, and invite or deny speakers. Holders can also speak on a stage.", group: "Voice" },
  { key: "ADMINISTRATOR", label: "Administrator", description: "Grants every permission and bypasses channel overrides.", group: "Advanced" },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);
export const PERM_GROUPS: PermGroup[] = ["General", "Membership", "Text", "Voice", "Advanced"];

export function permLabel(key: string): string {
  return PERMISSIONS.find((p) => p.key === key)?.label ?? key;
}

/** Legacy string role names still map to role ids through the seed data. */
function roleIdsForMember(s: Store, guildId: string, memberId: string): string[] {
  const out = new Set<string>();
  for (const r of s.roles) {
    if (r.guildId !== guildId) continue;
    if (r.memberIds.includes(memberId)) out.add(r.id);
  }
  return [...out];
}

function baseServerPermissions(s: Store, guildId: string, memberId: string): { allow: Set<string>; isAdmin: boolean } {
  const allow = new Set<string>();
  const roleIds = new Set(roleIdsForMember(s, guildId, memberId));
  let isAdmin = false;
  for (const r of s.roles) {
    if (r.guildId !== guildId) continue;
    if (r.id === guildId || roleIds.has(r.id)) {
      for (const p of r.permissions) allow.add(p);
      if (r.permissions.includes("ADMINISTRATOR")) isAdmin = true;
    }
  }
  // Member-level overrides (given or taken from one member, no role needed): deny wins over roles,
  // allow adds a permission. The server owner is always allowed everything (handled by callers).
  const override = s.memberPermissions?.[guildId]?.[memberId];
  if (override) {
    for (const p of override.deny ?? []) allow.delete(p);
    for (const p of override.allow ?? []) allow.add(p);
    isAdmin = allow.has("ADMINISTRATOR");
  }
  return { allow, isAdmin };
}

/** One overwrite level (category or channel) resolved for a member: "allow" | "deny" | "inherit". */
export function resolveOverwriteLevel(
  s: Store,
  channelId: string,
  guildId: string,
  memberId: string,
  perm: string,
): "allow" | "deny" | "inherit" {
  const relevant = s.overwrites.filter((o) => o.channelId === channelId && o.guildId === guildId);
  if (relevant.length === 0) return "inherit";
  const memberRoleIds = roleIdsForMember(s, guildId, memberId);
  const find = (targetType: "role" | "member", targetId: string): PermissionOverwrite | undefined =>
    relevant.find((o) => o.targetType === targetType && o.targetId === targetId);

  let state: "allow" | "deny" | "inherit" = "inherit";
  const apply = (o: PermissionOverwrite | undefined, keepDenyOnAllow = false) => {
    if (!o) return;
    if (o.deny.includes(perm)) state = "deny";
    if (o.allow.includes(perm)) {
      if (!(keepDenyOnAllow && state === "deny")) state = "allow";
    }
  };
  // @everyone role overwrite first, then the member's roles (allow wins over an earlier deny), then member.
  apply(find("role", guildId));
  let roleAllowed = false;
  for (const rid of memberRoleIds) {
    if (rid === guildId) continue;
    const o = find("role", rid);
    if (o && o.allow.includes(perm)) roleAllowed = true;
    if (o && o.deny.includes(perm) && (state as string) !== "allow") state = "deny";
  }
  if (roleAllowed) state = "allow";
  const memberOw = find("member", memberId);
  if (memberOw) {
    if (memberOw.allow.includes(perm)) state = "allow";
    else if (memberOw.deny.includes(perm)) state = "deny";
  }
  return state;
}

export type PermissionTrace = {
  perm: string;
  server: "allow" | "deny" | "inherit";
  category: "allow" | "deny" | "inherit";
  channel: "allow" | "deny" | "inherit";
  effective: boolean;
  source: "admin" | "server" | "category" | "channel" | "default-deny";
};

export function getChannelAncestors(s: Store, channelId: string): { categoryId: string | null; channelId: string | null } {
  const ch = s.channels.find((c) => c.id === channelId);
  if (!ch) return { categoryId: null, channelId: null };
  if (ch.type === "thread" && ch.parentId) {
    const parent = s.channels.find((c) => c.id === ch.parentId);
    return { categoryId: parent?.categoryId ?? null, channelId: parent?.id ?? null };
  }
  return { categoryId: ch.categoryId ?? null, channelId: ch.id };
}

/**
 * Resolve one permission with three states at each level:
 * server (role base) -> category overwrite -> channel overwrite -> effective.
 * Threads inherit from their parent channel, which inherits from its category.
 */
export function tracePermission(
  s: Store,
  memberId: string,
  channelId: string,
  perm: string,
): PermissionTrace {
  const ch = s.channels.find((c) => c.id === channelId);
  const guildId = ch?.guildId ?? "g-nexus";
  const base = baseServerPermissions(s, guildId, memberId);
  const server: "allow" | "deny" | "inherit" = base.allow.has(perm) ? "allow" : "inherit";
  if (base.isAdmin || base.allow.has("ADMINISTRATOR")) {
    return { perm, server, category: "inherit", channel: "inherit", effective: true, source: "admin" };
  }
  // DM / group DM: no guild permissions; anyone in the channel can talk.
  if (!ch || ch.guildId === null || ch.type === "dm" || ch.type === "group-dm") {
    return { perm, server, category: "inherit", channel: "inherit", effective: true, source: "server" };
  }
  const anc = getChannelAncestors(s, channelId);
  const categoryState = anc.categoryId
    ? resolveOverwriteLevel(s, anc.categoryId, guildId, memberId, perm)
    : "inherit";
  const channelState = resolveOverwriteLevel(s, anc.channelId ?? channelId, guildId, memberId, perm);

  let effective: boolean;
  let source: PermissionTrace["source"];
  if (channelState !== "inherit") {
    effective = channelState === "allow";
    source = "channel";
  } else if (categoryState !== "inherit") {
    effective = categoryState === "allow";
    source = "category";
  } else if (server === "allow") {
    effective = true;
    source = "server";
  } else {
    effective = false;
    source = "default-deny";
  }
  return { perm, server, category: categoryState, channel: channelState, effective, source };
}

export function hasPermission(s: Store, memberId: string, channelId: string | null, perm: string): boolean {
  if (!channelId) {
    const guildId = "g-nexus";
    const base = baseServerPermissions(s, guildId, memberId);
    return base.isAdmin || base.allow.has(perm);
  }
  return tracePermission(s, memberId, channelId, perm).effective;
}

export function guildPermission(s: Store, guildId: string, memberId: string, perm: string): boolean {
  const base = baseServerPermissions(s, guildId, memberId);
  return base.isAdmin || base.allow.has(perm);
}

export function channelPermissionTrace(s: Store, memberId: string, channelId: string): PermissionTrace[] {
  return PERMISSION_KEYS.map((k) => tracePermission(s, memberId, channelId, k));
}

export function isGuildMember(s: Store, guildId: string, memberId: string): boolean {
  const g = s.guilds.find((x) => x.id === guildId);
  if (!g) return false;
  if (g.ownerId === memberId) return true;
  return s.roles.some((r) => r.guildId === guildId && r.memberIds.includes(memberId));
}

export function guildMemberIds(s: Store, guildId: string): string[] {
  const out = new Set<string>();
  const g = s.guilds.find((x) => x.id === guildId);
  if (!g) return [];
  if (g.ownerId) out.add(g.ownerId);
  for (const r of s.roles) {
    if (r.guildId === guildId) for (const id of r.memberIds) out.add(id);
  }
  return [...out];
}

/** Highest role of a member (used for role colour and hoist). */
export function highestRole(s: Store, guildId: string, memberId: string) {
  const m = s.members.find((x) => x.id === memberId);
  const roles = s.roles
    .filter((r) => r.guildId === guildId && r.memberIds.includes(memberId))
    .sort((a, b) => b.position - a.position);
  const withColor = roles.find((r) => r.color && r.color !== "#000000");
  return { role: roles[0] ?? null, color: withColor?.color ?? m?.color ?? "#99aab5", roles };
}
