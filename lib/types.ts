export type Presence = "online" | "idle" | "dnd" | "offline";

export type Member = {
  id: string;
  name: string;
  color: string; // avatar background
  online: boolean;
  presence?: Presence;
  bot?: boolean;
  role?: string; // legacy display role
  roleIds?: string[];
  status?: string;
  createdAt?: string;
};

export type MessageComponent =
  | { type: "button"; custom_id: string; label: string; style?: "primary" | "secondary" | "success" | "danger"; disabled?: boolean }
  | { type: "select"; custom_id: string; placeholder?: string; options: Array<{ label: string; value: string; description?: string }> };

export type BotModalInput = { custom_id: string; label: string; placeholder?: string; required?: boolean };
export type BotModal = { title: string; custom_id: string; inputs: BotModalInput[] };

export type Interaction = {
  id: string;
  type: "component" | "modal_submit" | "command";
  customId: string;
  messageId: string;
  /** Bot that owns a slash-command interaction. */
  botId?: string;
  /** Space-separated subcommand path for command interactions ("tag manage show"). */
  subcommand?: string;
  channelId: string;
  guildId: string | null;
  userId: string;
  values?: Record<string, string>;
  createdAt: string;
  answered?: boolean;
};

export type Report = {
  id: string;
  guildId: string;
  reporterId: string;
  targetType: "message" | "member";
  targetId: string;
  messageId?: string;
  channelId?: string;
  reason: string;
  detail: string;
  status: "open" | "resolved" | "dismissed";
  createdAt: string;
  resolvedBy?: string;
  resolution?: string;
};

export type PushSubscription = {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: string;
};

export type Reaction = {
  emoji: string;
  users: string[];
};

export type Attachment = {
  id: string;
  name: string;
  size: number;
  type: string;
  url: string;
  /** Smaller preview for images (GET /api/files/<id>?thumb=1). */
  thumbUrl?: string;
  width?: number;
  height?: number;
};

export type Embed = {
  type: "link" | "image" | "video";
  url: string;
  title?: string;
  description?: string;
  site?: string;
  image?: string;
};

export type Message = {
  id: string;
  channelId: string;
  authorId: string;
  text: string;
  ts: string;
  editedAt?: string;
  kind?: "text" | "action" | "system";
  reactions: Reaction[];
  replyToId?: string;
  pinned?: boolean;
  attachments: Attachment[];
  embeds: Embed[];
  mentions: string[];
  webhookId?: string;
  /** Bot components (buttons / select menus). */
  components?: MessageComponent[];
  /** Sticker sent with (or instead of) text. */
  stickerId?: string;
  /** Set when this message was forwarded from another channel. */
  forwardedFrom?: { channelId: string; channelName: string; authorName: string; ts: string };
  /** Ephemeral message: only this user sees it (e.g. a private bot reply). */
  ephemeralTo?: string;
  /** Announcement channel message that was published to followers. */
  crosspostedAt?: string;
  /** Copy of an announcement posted here by a follow. */
  crosspostedFrom?: { guildId: string; channelId: string; channelName: string; messageId: string };
};

export type ChannelType = "text" | "voice" | "announcement" | "stage" | "forum" | "thread" | "dm" | "group-dm";

export type Channel = {
  id: string;
  guildId: string | null;
  name: string;
  topic: string;
  type: ChannelType;
  categoryId?: string | null;
  parentId?: string | null; // for threads
  /** Forum channels: tags a post can use. */
  forumTags?: string[];
  /** Forum channels: default sort order. */
  forumSort?: "latest" | "activity";
  /** Forum posts and threads: chosen tags. */
  tags?: string[];
  /** Text/announcement channels: tags a normal thread can use (optional, empty = any tag). */
  threadTags?: string[];
  /** Forum channels: auto-archive posts with no activity after this many hours (0 = off). */
  forumArchiveHours?: number;
  /** Forum posts: marked resolved by the author or a moderator. */
  postResolved?: boolean;
  /** Threads archived by the forum auto-archive setting. */
  archivedBySystem?: boolean;
  createdAt?: string;
  position?: number;
  dm?: boolean;
  recipientIds?: string[]; // for DM / group DM
  slowmodeSec?: number;
  nsfw?: boolean;
  ownerId?: string; // thread owner / group DM owner
  members?: string[]; // legacy: unread is now tracked in readStates
  archived?: boolean;
  archivedAt?: string;
  unread?: number; // legacy field, kept for compatibility
};

export type Category = {
  id: string;
  guildId: string;
  name: string;
  position: number;
};

export type Role = {
  id: string;
  guildId: string;
  name: string;
  color: string;
  position: number;
  permissions: string[];
  memberIds: string[];
  hoist: boolean;
  mentionable: boolean;
  managed?: boolean;
};

export type OverwriteTarget = "role" | "member";

export type PermissionOverwrite = {
  id: string;
  guildId: string;
  /** Channel id or category id that this overwrite applies to. */
  channelId: string;
  targetType: OverwriteTarget;
  targetId: string;
  allow: string[];
  deny: string[];
};

/** Raid protection for new joins. All zeros / false = off. */
export type RaidSettings = {
  /** Pause all new joins while a raid is going on. */
  holdJoins: boolean;
  /** New accounts must be at least this many days old to join (0 = off). */
  minAccountAgeDays: number;
  /** Max joins through ONE invite inside the window (0 = off). */
  inviteJoinLimit: number;
  /** Window for inviteJoinLimit, in minutes. */
  inviteJoinWindowMinutes: number;
};

export type Guild = {
  id: string;
  name: string;
  icon: string | null; // short text/emoji shown on the server rail
  color: string;
  ownerId: string;
  description: string;
  createdAt: string;
  /** New-member screening: rules a new member must accept before posting. */
  screening?: { enabled: boolean; rules: string[] };
  /** Raid protection for joins. */
  raid?: RaidSettings;
  /** Listed in Server Discovery. */
  discoverable?: boolean;
  tags?: string[];
};

export type AutoModConfig = {
  enabled: boolean;
  blockedWords: string[];
  mentionLimit: number;
  inviteLinks: boolean;
  spamWindowSec: number;
  spamLimit: number;
};

export type ScheduledEvent = {
  id: string;
  guildId: string;
  channelId: string | null;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  createdBy: string;
  interested: string[];
};

export type Timeout = {
  guildId: string;
  memberId: string;
  until: string;
  by: string;
  reason: string;
};

export type Invite = {
  code: string;
  guildId: string;
  channelId: string;
  inviterId: string;
  uses: number;
  maxUses: number; // 0 = unlimited
  expiresAt?: string;
  createdAt: string;
  /** Recent join times (ISO) used by the per-invite raid rate limit. */
  joinTimes?: string[];
};

/** Another server's channel that follows an announcement channel (crossposted messages arrive there). */
export type AnnouncementFollow = {
  id: string;
  sourceChannelId: string;
  targetChannelId: string;
  addedBy: string;
  createdAt: string;
};

export type Ban = {
  guildId: string;
  memberId: string;
  memberName: string;
  reason: string;
  by: string;
  ts: string;
};

export type AuditEntry = {
  id: string;
  guildId: string;
  actorId: string;
  action: string;
  target: string;
  detail?: string;
  ts: string;
};

export type Webhook = {
  id: string;
  guildId: string;
  channelId: string;
  name: string;
  token: string;
  color: string;
  createdAt: string;
  createdBy: string;
};

export type Bot = {
  id: string; // member id of the bot
  name: string;
  token: string;
  ownerId: string;
  guildIds: string[];
  createdAt: string;
};

export type Emoji = {
  id: string;
  guildId: string;
  name: string;
  /** Unicode character, or ":name:" for an uploaded image emoji. */
  emoji: string;
  /** Uploaded image for a custom emoji (GET /api/files/<id>). */
  url?: string;
};

export type Sticker = {
  id: string;
  guildId: string;
  name: string;
  emoji: string;
  description: string;
};

export type FriendRequest = {
  id: string;
  fromId: string;
  toId: string;
  status: "pending" | "accepted" | "declined";
  ts: string;
};

export type ReadState = {
  lastReadTs: string;
  lastReadId?: string;
  mentions: number;
};

export type Notification = {
  id: string;
  userId: string;
  channelId: string;
  messageId: string;
  kind: "mention" | "dm" | "reply";
  text: string;
  ts: string;
  read: boolean;
};

export type NotificationSettings = {
  desktop: boolean;
  mentionsOnly: boolean;
  messageSounds: boolean;
  dmSounds: boolean;
  unreadBadge: boolean;
  /** Built-in notification tone: chime | pop | bell | drop | none. */
  sound?: string;
  /** Notification sound volume in percent (0-100). */
  soundVolume?: number;
};

export const SOUND_TONES: Array<{ id: string; label: string }> = [
  { id: "chime", label: "Chime" },
  { id: "pop", label: "Pop" },
  { id: "bell", label: "Bell" },
  { id: "drop", label: "Drop" },
  { id: "none", label: "Silent" },
];

export type VoiceSettings = {
  inputDevice: string;
  outputDevice: string;
  inputVolume: number;
  outputVolume: number;
  noiseSuppress: boolean;
  echoCancel: boolean;
  inputMode: "voice" | "push";
};

export type PrivacySettings = {
  dmFromMembers: "all" | "friends" | "none";
  readReceipts: boolean;
  typingIndicator: boolean;
  friendRequests: boolean;
};

export type UserSettings = {
  theme: "dark" | "midnight" | "day" | "nebula";
  fontScale: number;
  messageDisplay: "cozy" | "compact";
  /** Accessibility: turn off animations and transitions. */
  reduceMotion?: boolean;
  /** Accessibility: stronger contrast for text, dividers and focus rings. */
  highContrast?: boolean;
  language: string;
  developerMode: boolean;
  advancedAutoGain: boolean;
  showSpoilers: boolean;
  notifications: NotificationSettings;
  voice: VoiceSettings;
  privacy: PrivacySettings;
  devices: Array<{ id: string; name: string; lastActive: string; current?: boolean }>;
  twoFactor: { enabled: boolean; method: "totp" | "sms" | "none" };
  email: string;
  status: Presence;
  customStatus: string;
  /** Per-user server rail order (guild ids). */
  guildOrder?: string[];
  /** Per-channel notification mode: all (default) / mentions / none (muted). */
  channelOverrides?: Record<string, "all" | "mentions" | "none">;
  /** Per-server notification mode; channel overrides sit on top. */
  serverOverrides?: Record<string, "all" | "mentions" | "none">;
  /** Member ids this user blocked. */
  blocked?: string[];
  /** DM channel ids this user closed. */
  hiddenDms?: string[];
};

export type SlashCommand = {
  id: string;
  guildId: string | null;
  name: string;
  description: string;
  response: string; // supports {{user}}, {{args}}
  builtin?: boolean;
  createdBy?: string;
};

/** App (slash) command options a bot registers with its command. */
export type AppCommandOption = {
  name: string;
  description?: string;
  type: "string" | "integer" | "number" | "boolean" | "user" | "role" | "channel" | "subcommand" | "subcommand_group";
  required?: boolean;
  /** Fixed choices. Values are strings; integer/number parse them. Not allowed with autocomplete. */
  choices?: string[];
  /** The bot answers autocomplete requests (POST /api/autocomplete/<id>/callback with choices). */
  autocomplete?: boolean;
  /** For subcommand and subcommand_group: the subcommands (group) or arguments (subcommand). */
  options?: AppCommandOption[];
};

/** Slash command registered by a bot. guildId null = global (all servers). */
export type AppCommand = {
  id: string;
  botId: string;
  guildId: string | null;
  name: string;
  description: string;
  options: AppCommandOption[];
  createdAt: string;
};

export type AppCommandView = AppCommand & { botName: string };

export type TypingEntry = {
  channelId: string;
  userId: string;
  until: number;
};

export type Account = {
  userId: string;
  email: string;
  passwordHash: string;
  totpSecret?: string;
  totpEnabled: boolean;
  createdAt: string;
  lastLoginAt?: string;
};

export type Session = {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
};

export type Store = {
  guilds: Guild[];
  categories: Category[];
  roles: Role[];
  overwrites: PermissionOverwrite[];
  channels: Channel[];
  members: Member[];
  messages: Message[];
  invites: Invite[];
  bans: Ban[];
  announcementFollows: AnnouncementFollow[];
  auditLog: AuditEntry[];
  webhooks: Webhook[];
  bots: Bot[];
  emojis: Emoji[];
  stickers: Sticker[];
  friends: FriendRequest[];
  readStates: Record<string, Record<string, ReadState>>; // userId -> channelId -> state
  notifications: Notification[];
  settings: Record<string, UserSettings>;
  commands: SlashCommand[];
  appCommands: AppCommand[];
  /** Server-level permission allow/deny per member: guildId -> memberId -> { allow, deny }. */
  memberPermissions: Record<string, Record<string, { allow: string[]; deny: string[] }>>;
  accounts: Account[];
  sessions: Session[];
  automod: Record<string, AutoModConfig>;
  timeouts: Timeout[];
  events: ScheduledEvent[];
  reports: Report[];
  interactions: Interaction[];
  pushSubscriptions: PushSubscription[];
  /** guildId -> member ids that accepted the server rules. */
  screeningAccepted: Record<string, string[]>;
  nextId: number;
};

export type Bootstrap = {
  channels: Channel[];
  members: Member[];
  me: string;
  guilds: Guild[];
  categories: Category[];
  roles: Role[];
  overwrites: PermissionOverwrite[];
  invites: Invite[];
  bans: Ban[];
  auditLog: AuditEntry[];
  webhooks: Webhook[];
  bots: Bot[];
  emojis: Emoji[];
  stickers: Sticker[];
  friends: FriendRequest[];
  readStates: Record<string, ReadState>;
  notifications: Notification[];
  settings: UserSettings;
  commands: SlashCommand[];
  appCommands: AppCommandView[];
  automod: Record<string, AutoModConfig>;
  timeouts: Timeout[];
  events: ScheduledEvent[];
  screening: Record<string, { enabled: boolean; rules: string[]; accepted: boolean }>;
  mentionsByChannel: Record<string, number>;
  unreadByChannel: Record<string, number>;
  myGuildIds: string[];
  /** Effective guild-level permissions for the viewer, by guild id. */
  guildPermissions: Record<string, string[]>;
  /** Effective channel permissions for the viewer, by channel id. */
  channelPermissions: Record<string, string[]>;
  /** Bans visible to the viewer (only for guilds where they can ban). */
  myRoleMembership: Record<string, string[]>;
};

/** Public message shape used by the API: adds the legacy count/me fields. */
export type MessageView = Omit<Message, "reactions"> & {
  reactions: Array<{ emoji: string; count: number; me: boolean }>;
  authorName?: string;
  authorColor?: string;
  channelName?: string;
};
