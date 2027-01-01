import { demoPasswordHash } from "./crypto";
import type {
  Account,
  AuditEntry,
  Ban,
  Bot,
  Category,
  Channel,
  Emoji,
  FriendRequest,
  Guild,
  Invite,
  Member,
  Message,
  Notification,
  PermissionOverwrite,
  Role,
  SlashCommand,
  Sticker,
  Store,
  UserSettings,
  Webhook,
} from "./types";

const HOUR = 3600_000;
export function hoursAgo(h: number): string {
  return new Date(Date.now() - h * HOUR).toISOString();
}

export function defaultSettings(): UserSettings {
  return {
    theme: "dark",
    fontScale: 100,
    messageDisplay: "cozy",
    reduceMotion: false,
    highContrast: false,
    language: "en-US",
    developerMode: false,
    advancedAutoGain: false,
    showSpoilers: true,
    notifications: {
      desktop: true,
      mentionsOnly: false,
      messageSounds: true,
      dmSounds: true,
      sound: "chime",
      soundVolume: 70,
      unreadBadge: true,
    },
    voice: {
      inputDevice: "Default microphone",
      outputDevice: "Default speakers",
      inputVolume: 80,
      outputVolume: 100,
      noiseSuppress: true,
      echoCancel: true,
      inputMode: "voice",
    },
    privacy: {
      dmFromMembers: "all",
      readReceipts: true,
      typingIndicator: true,
      friendRequests: true,
    },
    devices: [
      { id: "dev-pc", name: "Big-Boy (Windows)", lastActive: hoursAgo(0), current: true },
      { id: "dev-phone", name: "Samsung Galaxy", lastActive: hoursAgo(4) },
    ],
    twoFactor: { enabled: false, method: "none" },
    email: "zac@nexus.local",
    status: "online",
    customStatus: "",
    channelOverrides: {},
    serverOverrides: {},
    blocked: [],
    hiddenDms: [],
  };
}

export function seed(): Store {
  const madeAt = hoursAgo(24 * 30);

  const guilds: Guild[] = [
    {
      id: "g-nexus",
      name: "Nexus",
      icon: "N",
      color: "#5865f2",
      ownerId: "me",
      description: "The Nexus home server",
      createdAt: madeAt,
    },
    {
      id: "g-drift",
      name: "Drift Lab",
      icon: "D",
      color: "#f59e0b",
      ownerId: "kai",
      description: "Setup talk and late-night tandems",
      createdAt: madeAt,
    },
  ];

  const members: Member[] = [
    { id: "me", name: "You", color: "#6b8afd", online: true, presence: "online", roleIds: [], status: "building Nexus", createdAt: madeAt },
    { id: "aria", name: "Aria", color: "#a78bfa", online: true, presence: "online", bot: true, role: "Bot", roleIds: [], createdAt: madeAt },
    { id: "kai", name: "Kai", color: "#f59e0b", online: true, presence: "online", role: "Admin", roleIds: [], createdAt: madeAt },
    { id: "mira", name: "Mira", color: "#3ecf8e", online: true, presence: "online", role: "Mod", roleIds: [], createdAt: madeAt },
    { id: "theo", name: "Theo", color: "#ec4899", online: false, presence: "offline", roleIds: [], createdAt: madeAt },
    { id: "juno", name: "Juno", color: "#22d3ee", online: true, presence: "idle", roleIds: [], createdAt: madeAt },
    { id: "ravi", name: "Ravi", color: "#f97316", online: false, presence: "offline", roleIds: [], createdAt: madeAt },
    { id: "nova", name: "Nova", color: "#f43f5e", online: true, presence: "dnd", roleIds: [], createdAt: madeAt },
  ];

  const everyoneNexus = ["me", "aria", "kai", "mira", "theo", "juno", "ravi", "nova"];

  const roles: Role[] = [
    {
      id: "g-nexus",
      guildId: "g-nexus",
      name: "@everyone",
      color: "#99aab5",
      position: 0,
      permissions: [
        "VIEW_CHANNEL",
        "SEND_MESSAGES",
        "READ_MESSAGE_HISTORY",
        "ADD_REACTIONS",
        "ATTACH_FILES",
        "EMBED_LINKS",
        "CHANGE_NICKNAME",
        "CREATE_THREADS",
        "CREATE_INVITES",
      ],
      memberIds: everyoneNexus,
      hoist: false,
      mentionable: false,
      managed: true,
    },
    {
      id: "r-admin",
      guildId: "g-nexus",
      name: "Admin",
      color: "#f59e0b",
      position: 3,
      permissions: ["ADMINISTRATOR"],
      memberIds: ["me", "kai"],
      hoist: true,
      mentionable: true,
    },
    {
      id: "r-mod",
      guildId: "g-nexus",
      name: "Mod",
      color: "#3ecf8e",
      position: 2,
      permissions: [
        "KICK_MEMBERS",
        "BAN_MEMBERS",
        "MANAGE_MESSAGES",
        "MANAGE_THREADS",
        "VIEW_AUDIT_LOG",
        "MODERATE_MEMBERS",
        "MANAGE_NICKNAMES",
      ],
      memberIds: ["mira"],
      hoist: true,
      mentionable: true,
    },
    {
      id: "r-bot",
      guildId: "g-nexus",
      name: "Bots",
      color: "#a78bfa",
      position: 1,
      permissions: ["SEND_MESSAGES", "READ_MESSAGE_HISTORY", "ADD_REACTIONS", "EMBED_LINKS", "ATTACH_FILES"],
      memberIds: ["aria"],
      hoist: true,
      mentionable: false,
      managed: true,
    },
    {
      id: "r-member",
      guildId: "g-nexus",
      name: "Member",
      color: "#6b8afd",
      position: 1,
      permissions: ["CREATE_THREADS", "ATTACH_FILES"],
      memberIds: ["juno", "theo", "ravi", "nova"],
      hoist: false,
      mentionable: true,
    },
    // Drift Lab
    {
      id: "g-drift",
      guildId: "g-drift",
      name: "@everyone",
      color: "#99aab5",
      position: 0,
      permissions: ["VIEW_CHANNEL", "SEND_MESSAGES", "READ_MESSAGE_HISTORY", "ADD_REACTIONS"],
      memberIds: ["me", "kai", "juno", "mira"],
      hoist: false,
      mentionable: false,
      managed: true,
    },
    {
      id: "r-drift-admin",
      guildId: "g-drift",
      name: "Owner",
      color: "#f59e0b",
      position: 2,
      permissions: ["ADMINISTRATOR"],
      memberIds: ["kai"],
      hoist: true,
      mentionable: true,
    },
    {
      id: "r-drift-member",
      guildId: "g-drift",
      name: "Driver",
      color: "#22d3ee",
      position: 1,
      permissions: ["ATTACH_FILES", "EMBED_LINKS", "CREATE_THREADS"],
      memberIds: ["me", "juno", "mira"],
      hoist: true,
      mentionable: true,
    },
  ];

  const categories: Category[] = [
    { id: "cat-text", guildId: "g-nexus", name: "Text Channels", position: 0 },
    { id: "cat-voice", guildId: "g-nexus", name: "Voice Channels", position: 1 },
    { id: "cat-staff", guildId: "g-nexus", name: "Staff", position: 2 },
    { id: "cat-drift-text", guildId: "g-drift", name: "Pits", position: 0 },
    { id: "cat-drift-voice", guildId: "g-drift", name: "Track", position: 1 },
  ];

  const channels: Channel[] = [
    { id: "general", guildId: "g-nexus", name: "general", topic: "Say hi and hang out", type: "text", categoryId: "cat-text", position: 0, unread: 0 },
    { id: "dev-log", guildId: "g-nexus", name: "dev-log", topic: "Ship notes and build logs", type: "text", categoryId: "cat-text", position: 1, unread: 0 },
    { id: "design", guildId: "g-nexus", name: "design", topic: "Mockups, fonts, colors", type: "text", categoryId: "cat-text", position: 2, unread: 0, slowmodeSec: 0 },
    { id: "memes", guildId: "g-nexus", name: "memes", topic: "Peak internet culture", type: "text", categoryId: "cat-text", position: 3, unread: 0 },
    { id: "music", guildId: "g-nexus", name: "music", topic: "What are you listening to", type: "text", categoryId: "cat-text", position: 4, unread: 0 },
    { id: "voice-lounge", guildId: "g-nexus", name: "Lounge", topic: "Always open", type: "voice", categoryId: "cat-voice", position: 0, unread: 0 },
    { id: "voice-game", guildId: "g-nexus", name: "Game Night", topic: "Squad up", type: "voice", categoryId: "cat-voice", position: 1, unread: 0 },
    { id: "mod-chat", guildId: "g-nexus", name: "mod-chat", topic: "Staff only", type: "text", categoryId: "cat-staff", position: 0, unread: 0 },
    { id: "thread-theme", guildId: "g-nexus", name: "theme feedback", topic: "", type: "thread", parentId: "design", categoryId: "cat-text", ownerId: "mira", members: ["me", "mira", "juno"], position: 0, unread: 0 },
    // Drift Lab
    { id: "pit-talk", guildId: "g-drift", name: "pit-talk", topic: "Car setups, clips and chaos", type: "text", categoryId: "cat-drift-text", position: 0, unread: 0 },
    { id: "setups", guildId: "g-drift", name: "setups", topic: "Post your tune", type: "text", categoryId: "cat-drift-text", position: 1, unread: 0 },
    { id: "garage", guildId: "g-drift", name: "Garage", topic: "Voice", type: "voice", categoryId: "cat-drift-voice", position: 0, unread: 0 },
    // DMs
    { id: "dm-mira", guildId: null, name: "Mira", topic: "", type: "dm", dm: true, recipientIds: ["me", "mira"], unread: 0 },
    { id: "dm-kai", guildId: null, name: "Kai", topic: "", type: "dm", dm: true, recipientIds: ["me", "kai"], unread: 0 },
    { id: "dm-juno", guildId: null, name: "Juno", topic: "", type: "dm", dm: true, recipientIds: ["me", "juno"], unread: 0 },
    { id: "group-1", guildId: null, name: "Design crew", topic: "", type: "group-dm", dm: true, recipientIds: ["me", "mira", "juno"], ownerId: "me", unread: 0 },
  ];

  const overwrites: PermissionOverwrite[] = [
    // Category-level deny that passes down to every channel in Staff.
    { id: "ow-1", guildId: "g-nexus", channelId: "cat-staff", targetType: "role", targetId: "g-nexus", allow: [], deny: ["VIEW_CHANNEL"] },
    // Channel-level allow for Mod, which inherits the category deny for @everyone and overrides it.
    { id: "ow-2", guildId: "g-nexus", channelId: "mod-chat", targetType: "role", targetId: "r-mod", allow: ["VIEW_CHANNEL"], deny: [] },
    // Member override in dev-log: Theo can read but not send.
    { id: "ow-3", guildId: "g-nexus", channelId: "dev-log", targetType: "member", targetId: "theo", allow: [], deny: ["SEND_MESSAGES"] },
    // Category-level deny on #memes... no: category allow example on cat-text for attach files for Member role.
    { id: "ow-4", guildId: "g-nexus", channelId: "cat-text", targetType: "role", targetId: "r-member", allow: ["MENTION_EVERYONE"], deny: [] },
  ];

  const messages: Message[] = [
    // general
    { id: "m1", channelId: "general", authorId: "kai", text: "Morning everyone ☀️ new theme dropped last night, try it out", ts: hoursAgo(26), reactions: [{ emoji: "🔥", users: ["mira", "juno", "aria"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m2", channelId: "general", authorId: "mira", text: "the **nebula** one is gorgeous honestly", ts: hoursAgo(25.8), reactions: [{ emoji: "💜", users: ["kai", "juno"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m3", channelId: "general", authorId: "aria", text: "Reminder: standup in 15 minutes. Agenda is in <#dev-log>.", ts: hoursAgo(25.5), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m4", channelId: "general", authorId: "juno", text: "Can we get custom emoji? I have a whole folder ready", ts: hoursAgo(5), replyToId: "m3", reactions: [{ emoji: "😂", users: ["kai", "mira", "theo", "nova"] }, { emoji: "👍", users: ["me", "mira"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m5", channelId: "general", authorId: "kai", text: "On the roadmap! Right after reactions and search", ts: hoursAgo(4.7), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m6", channelId: "general", authorId: "mira", text: "welcome <@me> — ping us in here if anything looks broken", ts: hoursAgo(0.5), reactions: [{ emoji: "👋", users: ["juno"] }], attachments: [], embeds: [], mentions: ["me"] },
    // dev-log
    { id: "m7", channelId: "dev-log", authorId: "kai", text: "Deployed the realtime sync layer. Latency is down to ~40ms p95.", ts: hoursAgo(49), pinned: true, reactions: [{ emoji: "🚀", users: ["mira", "juno", "aria", "theo", "ravi"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m8", channelId: "dev-log", authorId: "juno", text: "nice, the typing indicator finally feels instant", ts: hoursAgo(48.5), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m9", channelId: "dev-log", authorId: "aria", text: "Build #142 passed all checks. 0 errors, 3 warnings (cosmetic).", ts: hoursAgo(20), reactions: [{ emoji: "✅", users: ["kai", "mira"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m10", channelId: "dev-log", authorId: "me", text: "I'll take the warnings cleanup after lunch", ts: hoursAgo(19), reactions: [{ emoji: "🙌", users: ["kai", "mira"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m10b", channelId: "dev-log", authorId: "aria", text: "Release notes: https://nexus.example/releases/142", ts: hoursAgo(18.8), reactions: [], attachments: [{ id: "att-1", name: "build-142.log", size: 18432, type: "text/plain", url: "/api/files/att-1" }], embeds: [{ type: "link", url: "https://nexus.example/releases/142", site: "nexus.example", title: "Nexus 0.3.0 — reactions, threads, pins", description: "Everything shipped in build 142." }], mentions: [] },
    // design
    { id: "m11", channelId: "design", authorId: "mira", text: "New avatar shapes: circle for people, squircle for bots. Thoughts?", ts: hoursAgo(30), reactions: [{ emoji: "🟣", users: ["kai", "juno", "theo"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m12", channelId: "design", authorId: "theo", text: "squircle supremacy", ts: hoursAgo(29.8), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m13", channelId: "design", authorId: "juno", text: "Also can we bump message radius by 2px? Looks tighter", ts: hoursAgo(2), reactions: [], attachments: [], embeds: [], mentions: [] },
    // thread
    { id: "m13t", channelId: "thread-theme", authorId: "mira", text: "Starting a thread for nebula palette feedback. Post screenshots here.", ts: hoursAgo(1.9), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m13t2", channelId: "thread-theme", authorId: "juno", text: "The purple accent reads well on the server rail.", ts: hoursAgo(1.5), reactions: [{ emoji: "💜", users: ["mira"] }], attachments: [], embeds: [], mentions: [] },
    // memes
    { id: "m14", channelId: "memes", authorId: "juno", text: "my code works and I have no idea why", ts: hoursAgo(31), reactions: [{ emoji: "😭", users: ["kai", "mira", "theo", "ravi", "aria", "nova"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m15", channelId: "memes", authorId: "ravi", text: "devs when the bug disappears after restarting", ts: hoursAgo(7), reactions: [{ emoji: "💀", users: ["kai", "juno", "mira"] }], attachments: [], embeds: [], mentions: [] },
    // music
    { id: "m16", channelId: "music", authorId: "mira", text: "focus playlist for the afternoon — 47 tracks of synth and rain", ts: hoursAgo(12), reactions: [{ emoji: "🎧", users: ["kai", "juno", "aria", "nova"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m17", channelId: "music", authorId: "kai", text: "drop the link, my playlist is stale", ts: hoursAgo(11.5), reactions: [], attachments: [], embeds: [], mentions: [] },
    // staff
    { id: "m17s", channelId: "mod-chat", authorId: "mira", text: "Heads up: troll account tried to join. Keep an eye on #general.", ts: hoursAgo(6), reactions: [], attachments: [], embeds: [], mentions: [] },
    // drift lab
    { id: "m17d", channelId: "pit-talk", authorId: "kai", text: "Anyone up for tandems tonight on the new touge map?", ts: hoursAgo(3), reactions: [{ emoji: "🏎️", users: ["juno", "mira"] }], attachments: [], embeds: [], mentions: [] },
    // direct messages
    { id: "m18", channelId: "dm-mira", authorId: "mira", text: "hey! saw you joined the design channel — welcome", ts: hoursAgo(3), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m19", channelId: "dm-mira", authorId: "me", text: "thanks! the nebula theme is unreal", ts: hoursAgo(2.9), reactions: [{ emoji: "💜", users: ["mira"] }], attachments: [], embeds: [], mentions: [] },
    { id: "m20", channelId: "dm-mira", authorId: "mira", text: "right?? I fought for that palette. ping me if you want the custom emoji files", ts: hoursAgo(1), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m21", channelId: "dm-kai", authorId: "kai", text: "yo, how's the new build treating you?", ts: hoursAgo(8), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m22", channelId: "dm-kai", authorId: "me", text: "solid so far. one scroll glitch earlier, gone now", ts: hoursAgo(7.8), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m23", channelId: "dm-kai", authorId: "kai", text: "nice. shout if anything else breaks", ts: hoursAgo(7.5), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m24", channelId: "dm-juno", authorId: "juno", text: "sent you the emoji folder", ts: hoursAgo(9), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m25", channelId: "group-1", authorId: "mira", text: "Group chat for the theme pass — everyone say hi", ts: hoursAgo(4), reactions: [], attachments: [], embeds: [], mentions: [] },
    { id: "m26", channelId: "group-1", authorId: "juno", text: "hi!", ts: hoursAgo(3.9), reactions: [], attachments: [], embeds: [], mentions: [] },
  ];

  const invites: Invite[] = [
    { code: "nexus", guildId: "g-nexus", channelId: "general", inviterId: "me", uses: 4, maxUses: 0, createdAt: hoursAgo(24 * 7) },
    { code: "drift", guildId: "g-drift", channelId: "pit-talk", inviterId: "kai", uses: 1, maxUses: 10, createdAt: hoursAgo(24 * 3), expiresAt: hoursAgo(-24 * 30) },
    { code: "guest", guildId: "g-nexus", channelId: "general", inviterId: "kai", uses: 0, maxUses: 1, createdAt: hoursAgo(2), expiresAt: hoursAgo(-24) },
  ];

  const bans: Ban[] = [
    { guildId: "g-nexus", memberId: "troll-1", memberName: "TrollAccount", reason: "Spam links", by: "mira", ts: hoursAgo(6) },
  ];

  const auditLog: AuditEntry[] = [
    { id: "a1", guildId: "g-nexus", actorId: "mira", action: "BAN_MEMBER", target: "TrollAccount", detail: "Spam links", ts: hoursAgo(6) },
    { id: "a2", guildId: "g-nexus", actorId: "me", action: "CHANNEL_CREATE", target: "#design", ts: hoursAgo(24 * 4) },
    { id: "a3", guildId: "g-nexus", actorId: "kai", action: "ROLE_UPDATE", target: "Mod", detail: "Added MANAGE_THREADS", ts: hoursAgo(24) },
    { id: "a4", guildId: "g-drift", actorId: "kai", action: "CHANNEL_CREATE", target: "#setups", ts: hoursAgo(48) },
  ];

  const webhooks: Webhook[] = [
    { id: "wh-build", guildId: "g-nexus", channelId: "dev-log", name: "Build Bot", token: "wh-build-token", color: "#3ecf8e", createdAt: hoursAgo(24 * 5), createdBy: "me" },
  ];

  const bots: Bot[] = [
    { id: "aria", name: "Aria", token: "nexus-bot-aria-token-1", ownerId: "me", guildIds: ["g-nexus"], createdAt: hoursAgo(24 * 20) },
  ];

  const emojis: Emoji[] = [
    { id: "e1", guildId: "g-nexus", name: "nexus", emoji: "🟣" },
    { id: "e2", guildId: "g-nexus", name: "shipit", emoji: "🚀" },
    { id: "e3", guildId: "g-nexus", name: "brb", emoji: "🚶" },
    { id: "e4", guildId: "g-drift", name: "sendit", emoji: "🏎️" },
  ];

  const stickers: Sticker[] = [
    { id: "s1", guildId: "g-nexus", name: "wave", emoji: "👋", description: "Friendly hello" },
    { id: "s2", guildId: "g-nexus", name: "party", emoji: "🎉", description: "Ship day" },
  ];

  const friends: FriendRequest[] = [
    { id: "f1", fromId: "me", toId: "mira", status: "accepted", ts: hoursAgo(24 * 6) },
    { id: "f2", fromId: "me", toId: "kai", status: "accepted", ts: hoursAgo(24 * 6) },
    { id: "f3", fromId: "juno", toId: "me", status: "pending", ts: hoursAgo(5) },
    { id: "f4", fromId: "theo", toId: "me", status: "pending", ts: hoursAgo(20) },
    { id: "f5", fromId: "me", toId: "ravi", status: "pending", ts: hoursAgo(30) },
  ];

  const readStates: Store["readStates"] = {
    me: {
      general: { lastReadTs: hoursAgo(1), mentions: 1 },
      design: { lastReadTs: hoursAgo(3), mentions: 0 },
      "dm-mira": { lastReadTs: hoursAgo(1.5), mentions: 0 },
      "dev-log": { lastReadTs: hoursAgo(1), mentions: 0 },
    },
  };

  const notifications: Notification[] = [
    { id: "n1", userId: "me", channelId: "general", messageId: "m6", kind: "mention", text: "Mira mentioned you in #general", ts: hoursAgo(0.5), read: false },
    { id: "n2", userId: "me", channelId: "dm-mira", messageId: "m20", kind: "dm", text: "New message from Mira", ts: hoursAgo(1), read: false },
  ];

  const commands: SlashCommand[] = [
    { id: "c1", guildId: null, name: "shrug", description: "Append ¯\\_(ツ)_/¯", response: "{{args}} ¯\\_(ツ)_/¯", builtin: true },
    { id: "c2", guildId: null, name: "tableflip", description: "Append (╯°□°）╯︵ ┻━┻", response: "{{args}} (╯°□°）╯︵ ┻━┻", builtin: true },
    { id: "c3", guildId: null, name: "flip", description: "Flip a coin", response: "__coin__", builtin: true },
    { id: "c4", guildId: null, name: "me", description: "Send an action message in italics", response: "__action__{{args}}", builtin: true },
    { id: "c5", guildId: null, name: "spoiler", description: "Send text as a spoiler", response: "||{{args}}||", builtin: true },
    { id: "c6", guildId: "g-nexus", name: "rules", description: "Show the server rules", response: "1. Be cool. 2. No spam. 3. Ask before you ping.", createdBy: "me" },
  ];

  const automod = {
    "g-nexus": { enabled: false, blockedWords: [], mentionLimit: 0, inviteLinks: false, spamWindowSec: 10, spamLimit: 0 },
    "g-drift": { enabled: false, blockedWords: [], mentionLimit: 0, inviteLinks: false, spamWindowSec: 10, spamLimit: 0 },
  };

  const accounts: Account[] = members
    .filter((m) => !m.bot)
    .map((m) => ({
      userId: m.id,
      email: m.id === "me" ? defaultSettings().email : `${m.name.toLowerCase()}@nexus.local`,
      passwordHash: demoPasswordHash(),
      totpEnabled: false,
      createdAt: madeAt,
    }));

  return {
    guilds,
    categories,
    roles,
    overwrites,
    channels,
    members,
    messages,
    invites,
    bans,
    announcementFollows: [],
    auditLog,
    webhooks,
    bots,
    emojis,
    stickers,
    friends,
    readStates,
    notifications,
    settings: { me: defaultSettings() },
    commands,
    accounts,
    sessions: [],
    automod,
    timeouts: [],
    reports: [],
    interactions: [],
    appCommands: [],
    memberPermissions: {},
    pushSubscriptions: [],
    screeningAccepted: {},
    events: [
      {
        id: "ev-1",
        guildId: "g-nexus",
        channelId: "voice-lounge",
        title: "Friday Night Voice Hangout",
        description: "Drop in, chat and share screens. Bring snacks.",
        startsAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
        endsAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000).toISOString(),
        createdBy: "me",
        interested: ["me", "kai"],
      },
    ],
    nextId: 100,
  };
}
