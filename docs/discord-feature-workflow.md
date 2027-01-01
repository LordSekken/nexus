# Nexus — Discord feature checklist

This is the working checklist for the Nexus Discord clone. Each area lists the Discord
features and marks them **done**, **partial** or **missing**. It is updated after every batch.

Legend: **done** = works in the UI and is enforced on the server. **partial** = some of it works,
or only the API exists. **missing** = not built yet.

Last updated: batch 10 (Discord parity audit + gap list, drag reorder, mention badges, voice text chat and per-person volume, profile popout extras, search date filters/operators, templates, scheduled events, shortcuts, virtualised message list, load test, real e2e test, one-command check).

---

## 1. Guilds and channels

| Feature | Status | Notes |
| --- | --- | --- |
| Server rail with server icons | **done** | `ServerRail` on the left, grey unread badges and red mention badges per server, home button for DMs, add-server and Explore buttons. Servers can be drag-reordered (saved per user in `settings.guildOrder`). |
| Create a server | **done** | Modal → `POST /api/guilds`. Owner gets `@everyone` + `Owner` role and `#general`. |
| Text channels with categories | **done** | Collapsible categories, click header menu, create/edit/delete, move channel to category. |
| Voice channels (list) | **partial** | Listed and selectable, but there is no call connection (see voice). |
| Announcement channels | **partial** | Can be created; show as read-only in the chat pane, no follower/publish flow. |
| Drag to reorder channels | **done** | With Manage Channels, drag a channel row onto another channel in the same category; saved with PUT `/api/guilds/<id>/channel-order`. Phones use the existing channel settings instead (no drag on touch). |
| Channel topic, slowmode | **done** | Shown in the header; slowmode enforced on send for members without Manage Messages. |
| Channel sidebar (Discord dark colours, spacing) | **done** | Discord palette `#1e1f22 / #2b2d31 / #313338`, selected rows, unread pills. |
| Threads shown under their channel | **done** | Indented rows with thread icon. |
| Server discovery / explore public servers | **done** | `GET /api/discover` lists servers whose owner turned on "List in Server Discovery" (Server Profile) with search and tags; Explore Servers button in the server rail and the phone server drawer; `POST /api/discover/<id>/join` joins and respects bans. |
| Server templates | **done** | Create a Server offers Blank, Gaming, Friends, Study group and Community templates; each adds categories, text channels and voice channels (POST `/api/guilds` with `template`). |

## 2. DMs and group DMs

| Feature | Status | Notes |
| --- | --- | --- |
| Direct messages | **done** | Home button → DM list; start from a member's profile or Friends list. |
| Group DMs | **done** | Create with 2+ people, owner, rename/add/remove via `PATCH /api/dm/group`. |
| DM unread badges | **done** | Counted from read state per channel. |
| DM calls / video | **missing** | See voice and video. |
| Close / hide DM | **missing** | DMs stay in the list. |

## 3. Messages

| Feature | Status | Notes |
| --- | --- | --- |
| Send messages | **done** | Optimistic send, failure rollback, 4000-char cap. |
| Edit own messages | **done** | Inline editor, `(edited)` marker, `PATCH /api/messages/<id>`. |
| Delete messages | **done** | Own messages, plus Manage Messages for moderators. |
| Replies with reply line | **done** | Reply preview above input, reply line in chat, jump to original. |
| Pinned messages | **done** | Pin/unpin with Pin Messages permission, pins side panel with jump. |
| Attachments | **done** | `POST /api/files` saves files to disk under `data/uploads/` (25 MB per file, 6 per message, 10 per upload request) and messages link them as `/api/files/<id>`. |
| Link and image embeds | **partial** | Auto link card and image embed for URLs; no oEmbed/site scraping, no video player. |
| Message grouping | **done** | Same author within 5 minutes groups compact; day dividers; compact rows show the time on hover and every row has a full date tooltip. |
| Slack-style markdown | **done** | Bold, italic, underline, strike, inline code, code blocks, quotes, spoilers. |
| Mentions | **done** | `@Name`, `<@id>`, `@everyone`/`@here` (needs Mention Everyone), `#channel` links. |
| Message context menu | **done** | Right-click on desktop, long-press / ⋯ opens bottom sheet on phone. |
| Message forwarding / crosspost | **missing** | — |
| Keyboard message navigation | **missing** | No arrow-key message selection. |

## 4. Reactions

| Feature | Status | Notes |
| --- | --- | --- |
| Add / remove reactions | **done** | Toggle per user, multiple users, counts. |
| Emoji picker | **done** | Built-in set plus server custom emoji; picker on messages and input bar. |
| Custom server emoji | **done** | Server Settings → Emoji, used as `:name:` in markdown. |
| Reaction tooltips / who reacted | **partial** | Count and "me" state shown; no hover list yet. |
| Super reactions | **missing** | — |

## 5. Threads

| Feature | Status | Notes |
| --- | --- | --- |
| Create thread from a message | **done** | Copies starter message, opens side panel (full overlay on phone). |
| Replies inside thread | **done** | Uses the same chat pane; messages are scoped to the thread. |
| Join thread | **done** | `POST /api/threads/<id>/join`; members list kept on the channel. |
| Thread list in header and sidebar | **done** | Header threads popover, indented sidebar rows, and thread chips under the channel messages. |
| Archived / locked threads, auto-archive | **missing** | Threads never archive. |
| Threads inherit parent permissions | **done** | Read from parent channel, then that channel's category. |

## 6. Roles and permissions

| Feature | Status | Notes |
| --- | --- | --- |
| Role list, create/delete roles | **done** | Server Settings → Roles. `@everyone` is protected. |
| Role colour, hoist, mentionable | **done** | Edit in Role → Colour & Display. |
| Member list grouped by hoisted role | **done** | Role colour names, presence dots, BOT tag. |
| Server-level role permissions | **done** | Toggle per permission, Administrator bypass. |
| Channel overwrites (allow / deny / inherit) | **done** | Tri-state matrix for roles and members. |
| Category overwrites → pass down to channels | **done** | Server → category → channel resolution. |
| Server-side enforcement | **done** | Every API route checks the effective permission; 403 on failure. |
| Role hierarchy / reordering | **partial** | No drag reorder; only managers with Manage Roles; owner protected from kick/ban. |
| Per-channel permission sync / copy | **missing** | — |

## 7. Invites

| Feature | Status | Notes |
| --- | --- | --- |
| Create invites with max uses and expiry | **done** | Invite modal and Server Settings → Invites. |
| Invite list, copy code, delete | **done** | Server Settings → Invites; per-channel invite list. |
| Use an invite to join | **done** | `POST /api/invites/<code>` adds the member, respects bans and limits. |
| Public invite landing page (`/invite/<code>`) | **done** | `app/invite/[code]/page.tsx` shows the server, the channel and a Join button; invalid or expired invites show an error state. Invite modal now copies the full `/invite/<code>` link. |
| Vanity URL | **missing** | — |

## 8. Friends

| Feature | Status | Notes |
| --- | --- | --- |
| Add friend by member name/id | **done** | Friends dialog → Add Friend. |
| Incoming / outgoing pending requests | **done** | Accept, decline, cancel. |
| Remove friend | **done** | All / Online tabs. |
| Friend suggestions / mutual servers | **missing** | — |
| Blocked users | **missing** | — |

## 9. Presence

| Feature | Status | Notes |
| --- | --- | --- |
| Online / idle / DND / offline states | **done** | Coloured dots in member list, DMs and user panel. |
| Custom status | **done** | Set in My Account; shown in member list and user panel. |
| Change own status from user panel | **done** | Click the avatar in the bottom-left panel. |
| Presence updates live | **done** | Pushed over the SSE stream (`/api/events`); the client refreshes when a presence event arrives. |
| Activity (playing / watching) | **missing** | — |

## 10. Voice and video calls

| Feature | Status | Notes |
| --- | --- | --- |
| Voice channels in the sidebar | **done** | Voice channels show who is in them under the channel (avatar, mute icon, LIVE tag for screen share). |
| Voice channel text chat | **done** | Opening a voice channel shows the call panel and, below it, a text chat for that channel. Voice channels now accept messages (same Send Messages permission) and keep history. |
| Per-person volume | **done** | The joined call panel lists every other member with a 0–100% volume slider (WebRTC audio element volume, on top of the output volume setting). |
| Join / leave voice | **done** | Join Voice button on the channel screen, Leave button, members see each other join and leave live. |
| Mute and deafen | **done** | Real microphone mute and remote audio mute, synced to every member in the room. |
| Push to talk | **done** | Voice & Video → Input Mode = Push to Talk; hold Space or the Hold to talk button while connected. |
| WebRTC voice connection | **done** | Peer-to-peer audio mesh over the SSE signalling stream. **No TURN server is configured**, so it works on this machine and the same LAN; calls across the internet need a TURN server (see `docs/voice.md`). |
| Video call / camera | **missing** | Calls are voice plus screen share video; no camera toggle yet. |
| Screen share | **done** | Desktop Chrome/Edge only (`getDisplayMedia`): the screen shows as a live video tile to everyone in the voice channel. Phone screen share is not available in the browser. |
| Nexus Screen APK integration | **missing** | The Android app still streams separately; it is not wired into this signalling yet. |

## 11. Screenshots / screen share

| Feature | Status | Notes |
| --- | --- | --- |
| Screen share inside a call | **done** | Desktop browser screen share shown as a live tile in the voice room (no audio from the shared screen). |
| Screenshot capture button / annotate | **missing** | — |
| Nexus Screen APK integration | **missing** | Separate Android app; no signalling server in Nexus yet. |

## 12. Notifications

| Feature | Status | Notes |
| --- | --- | --- |
| Notification inbox (mentions, DMs, replies) | **done** | Bell in the header, unread count, click to jump, mark all read. |
| Unread badges and read state | **done** | Per channel and per server; read state saved per user. |
| Unread badge in the tab title | **done** | When Unread badge is on, the tab title shows the total unread count, e.g. "(3) Nexus". |
| Notification settings | **done** | Desktop, mentions only, message sounds, DM sounds, unread badge toggles. |
| Desktop / browser push notifications | **done** | When the Desktop notifications switch is on and the browser permission is granted (Enable button in Notifications settings), each mention, reply or DM event on the SSE stream shows a browser Notification; clicking it focuses Nexus and jumps to the message. Web Push while the app is closed is not included. |
| Notification sounds | **done** | WebAudio chime on the same events: Message sounds for mentions/replies, Direct message sounds for DMs, with a Play test sound button. Browsers block audio until the first click on the page. |
| Per-channel mute / notification overrides | **missing** | — |

## 13. Search

| Feature | Status | Notes |
| --- | --- | --- |
| Search messages (Ctrl/Cmd+K) | **done** | Debounced search modal with jump-to-message highlight. |
| Search filter syntax (from, in, has, before, after) | **done** | Both typed operators in the box and the picker/date controls map to the same `/api/search` parameters. |
| Filter by author | **done** | `from` parameter and picker. |
| Filter by channel | **done** | `in` parameter and picker. |
| Filter by content (file, image, link, embed, reaction) | **done** | `has` parameter and picker. |
| Pinned-only, before/after date, mentions | **done** | API supports all; the search modal has from/in/has pickers, a Pinned only toggle, Before and After date fields, and typed operators in the search box (`from:kai in:#general has:image before:2026-12-31 after:2026-01-01`). |
| Permission-aware results | **done** | Results only include channels the caller can view. |
| Pagination / infinite scroll | **missing** | Capped at 25 results (100 max via API). |

## 14. Files and embeds

| Feature | Status | Notes |
| --- | --- | --- |
| Attach images and files | **partial** | Up to 2 MB each, 6 per message, inline data URL; larger files are rejected. |
| Image previews | **done** | Small JPEG thumbnail made in the browser and stored beside the file (`?thumb=1`), shown in the composer and in the message; click opens the full image. |
| Link preview cards | **done** | Site, URL, title for plain links; image links render as images. |
| Server-side upload storage | **done** | Files served by `GET /api/files/<id>` with `nosniff` and a sandbox CSP; channel access is checked when the file belongs to a channel. |
| Virtualised long message lists | **done** | Above 120 messages only the visible window (plus 600 px overscan) is in the DOM, with measured row heights and top/bottom spacers. A 5000-message channel keeps about 35–45 message nodes in the DOM. |
| Lazy-loaded images | **done** | Attachment images, embed images and composer thumbnails use `loading="lazy" decoding="async"`. Avatars are initials, so they need no image loading. |
| Video / audio embeds | **partial** | Uploaded audio and video attachments play inline; URL embeds still have no player. |
| Upload progress and failures | **done** | Per-file progress bar in the composer, server error text on the chip and in a toast, send is blocked while an upload runs. |
| Content type checks and size limit | **done** | Extension allow-list, blocked types (html, svg, exe, scripts…), declared MIME must match the extension, image/video/audio/PDF/ZIP magic-byte check, 25 MB cap. |

## 15. Bots and webhooks

| Feature | Status | Notes |
| --- | --- | --- |
| Bot accounts and tokens | **done** | Create, rotate token, delete; bot appears as a member with BOT tag. |
| Bot login with bearer token | **done** | `Authorization: Bearer <token>` on all endpoints; handshake at `GET /api/bot/me`. |
| Bot can send, react, edit, delete, type, read, search | **done** | Same endpoints as users; permissions enforced by the Bots role. |
| Incoming webhooks | **done** | Create per channel, `POST /api/webhooks/<id>/<token>` with content and embeds. |
| Slash commands (built-in + custom) | **done** | Autocomplete in composer, `/shrug`, `/tableflip`, `/flip`, `/me`, `/spoiler`, plus custom commands. |
| Bot gateway (live events) | **done** | `GET /api/events` with the bot bearer token is a Server-Sent Events gateway: message create/update/delete/reaction/pin, typing, presence, channel, role, member, invite, voice frames. No polling. |
| Interactions / buttons / modals | **missing** | — |
| Webhook username/avatar override | **missing** | Webhook always posts as its own name. |

See `docs/bot-workflow.md` for how the existing bot connects.

## 16. Moderation

| Feature | Status | Notes |
| --- | --- | --- |
| Kick members | **done** | Member menu, profile, Server Settings → Members; needs Kick Members. |
| Ban / unban | **done** | Server Settings → Bans, profile menu; bans block invite joins. |
| Delete and pin other people's messages | **done** | Manage Messages / Pin Messages. |
| Slowmode | **done** | Per channel, seconds; bypassed by Manage Messages. |
| Audit log | **done** | Guild changes, roles, channels, permissions, invites, kicks, bans, webhooks, commands. |
| Timeout (mute) members | **done** | Member menu → Timeout… (1–40320 minutes, optional reason) needs Moderate Members; timed-out members are blocked from sending messages and reacting with a clear error until it expires or a mod removes it (Server Settings → Moderation → Timeouts). Owner and admins are protected; audit log records TIMEOUT_MEMBER / TIMEOUT_REMOVE. |
| Auto-mod (blocked words, spam, mention limits) | **done** | Server Settings → Moderation → AutoMod (needs Manage Server): on/off, blocked words (one per line), block invite links, max mentions, max messages per time window. Blocked sends get 403/429 with the reason; audit log records AUTOMOD_UPDATE. |
| Reports / member screening | **missing** | — |

## 17. Server discovery

| Feature | Status | Notes |
| --- | --- | --- |
| Public server directory | **done** | `GET /api/discover` (search `q`, filter `tag`), Explore Servers modal in the app; shows member count, tags and Join/Joined. |
| Discovery filters / categories | **partial** | Free-text search and tag filter work; fixed Discord-style categories are not included. |

## 18. Profile settings

| Feature | Status | Notes |
| --- | --- | --- |
| Nested user settings screens | **done** | My Account, Appearance, Notifications, Voice & Video, Privacy & Safety, Devices, Language, Advanced, Developer. |
| Nested server settings screens | **done** | Overview, Roles → role → Permissions/Colour/Members, Emoji, Stickers, Invites, Moderation, Events, Audit Log, Integrations, Members, Bans, Server Profile, Delete Server. |
| Member profile popout | **done** | Profile modal shows the member since date, roles (with add/remove for Manage Roles), a private per-member note saved in this browser, and ban history for moderators (fetched from `/api/guilds/<id>/bans`). Kick and Ban buttons stay. |
| Server templates | **done** | See Guilds and channels: five built-in templates in Create a Server. |
| Scheduled events | **done** | Server Settings → Events (Manage Server) creates and deletes events with title, description, start time and channel. Upcoming events show in the sidebar with an Interested/Going RSVP toggle and going count; API: GET/POST `/api/scheduled-events`, POST (RSVP) and DELETE `/api/scheduled-events/<id>`. |
| Keyboard shortcuts | **done** | Ctrl/Cmd+K search, Ctrl/Cmd+/ shortcut list (a dialog), Ctrl+Shift+M mute, Ctrl+Shift+D deafen, Alt+↑/↓ previous/next channel, Esc closes menus/dialogs/panels, Space push to talk in voice. |
| Nested channel and category settings | **done** | Overview, Permissions, Invites, Webhooks, Delete; category overrides. |
| Breadcrumbs + back stack | **done** | Keeps your place on desktop and phone. |
| Real password change / 2FA enforcement | **done** | Passwords use scrypt with per-password salt. Login at `/login`; password change needs the current password. Optional TOTP 2FA (RFC 6238, 30 s, ±1 step window) is set up in My Account with any authenticator app and enforced at login. |
| Sign-in, sign-up with invite code, sessions | **done** | `POST /api/auth/login`, `POST /api/auth/signup` (invite code required), `POST /api/auth/logout`, `GET /api/auth/me`; httpOnly session cookie for 30 days. Seeded demo accounts keep working without signing in (password `nexus-demo`). Cookie is not marked Secure because the app is served over LAN http. |
| Language translations | **partial** | Language preference is saved; UI text stays English. |
| Device session management | **partial** | Device list is shown; sign-out is not enforced. |
| Profile avatar upload, banners | **missing** | Initials avatars with per-member colour. |

## 19. Phone app / PWA

| Feature | Status | Notes |
| --- | --- | --- |
| Installable PWA (manifest, icons, service worker) | **done** | `public/manifest.webmanifest`, maskable icons, offline app-shell cache. Add to Home Screen on Samsung. |
| Phone layout at 390×844 | **done** | Bottom nav (Servers, Channels, Chat, Members), full-screen channel and member views, server drawer. |
| Swipe between channels | **done** | Swipe left/right on the chat pane. |
| Bottom sheet menus | **done** | Context menus become bottom sheets on screens under 768px. |
| Safe-area padding | **done** | `viewport-fit=cover` plus safe-area padding on header, bottom nav, sheets and dialogs. |
| True native Android app | **missing** | The PWA covers the home-screen use case; no Play Store wrapper yet. |


## 20. Discord parity audit (batch 10)

Went through Discord as a user on desktop and phone and compared it with Nexus. Status key: **done** = usable end to end, **partial** = works but smaller than Discord, **missing** = not built.

### Items requested in this batch

| Feature | Status | Notes |
| --- | --- | --- |
| Drag to reorder servers | **done** | Desktop server rail, saved per user (`settings.guildOrder`). |
| Drag to reorder channels | **done** | Desktop channel sidebar within one category (Manage Channels); mobile has no drag (needs a long-press move UI). |
| Unread and mention badges per server | **done** | Grey unread count, red mention count on the server rail, channel rows and DM button. Mentions come from `/api/bootstrap` → `mentionsByChannel` and clear on read. |
| Voice channel text chat | **done** | Text chat below the call panel; voice channels accept messages. |
| Call panel with per-person volume | **done** | Participant volume sliders in the joined call panel (`useVoice.setVolume`). |
| Member profile popout: roles, joined date, notes, ban history | **done** | Roles chips (add/remove with Manage Roles), joined date, private browser-local note, ban history for moderators. Notes do not sync between devices. |
| Stickers and emoji management | **done** | Server Settings → Emoji / Stickers already had create, list and delete through `/api/guilds/<id>/emojis`. Stickers are display-only in Settings (not yet selectable in the composer). |
| Code blocks and spoilers | **done** | Markdown renders fenced code blocks with an optional language line and click-to-reveal spoilers (`||text||`). No copy-code button. |
| Slash command autocomplete | **done** | Composer suggests built-in and custom `/commands` while typing. |
| Thread list view | **done** | Header threads popover, sidebar rows under the parent channel, and thread chips under the messages. |
| Pinned messages panel | **done** | Header pin button opens the panel with jump-to-message. |
| Search filters (from, in, has, before, after) | **done** | Typed syntax in the search box plus pickers and date fields. |
| Server templates | **done** | Five templates in Create a Server. |
| Scheduled events | **done** | Server Settings → Events plus sidebar upcoming events with RSVP. |
| Keyboard shortcuts | **done** | Shortcut dialog (Ctrl+/), search, mute/deafen, channel switching. No arrow-key message selection yet. |
| Message grouping with timestamps on hover | **done** | Compact rows show the time on hover; full rows show a full-date tooltip. |

### Other big gaps still open (worked on next)

| Feature | Status | Notes |
| --- | --- | --- |
| Reports / member screening | **missing** | No report button or review queue. |
| Bot interactions (buttons, select menus, modals) | **missing** | Bots receive events and can send messages, but cannot send interactive components. |
| Camera video in calls | **missing** | Voice, screen share video and screen share audio-less tiles only. |
| TURN server for internet calls | **missing** | Needs a paid server/service; see `docs/voice.md`. |
| Threads archive / lock / auto-archive | **missing** | Threads never archive. |
| Per-channel notification overrides / mute | **missing** | Settings are global per user. |
| Web Push while the app is closed | **missing** | Browser notifications only fire while a tab is open. |
| Message forwarding / crosspost | **missing** | — |
| DM close / hide, friend suggestions, blocked users | **missing** | — |
| Super reactions, reaction hover list | **missing** / **partial** | Counts and "me" state only. |
| Vanity invite URLs | **missing** | `/invite/<code>` works with random codes. |
| Native Android app (and phone screen share) | **missing** | PWA only; mobile Chrome does not allow screen share. |
| Avatar upload / profile banners | **missing** | Initials avatars. |
| Sticker picker in the composer | **done** (batch 11) | Tag button in the composer opens the server sticker grid; sending creates a sticker message shown as a big card. |
| Language translations | **partial** | Preference saved; UI stays English. |
| Device session management (remote sign-out) | **partial** | Device list is shown, sign-out not enforced. |
| Discovery categories | **partial** | Free-text search + tag filter only. |
| Screen share with system audio | **missing** | Video only; no shared audio track. |

### Performance and load (batch 10)

- Message list virtualisation: channels over 120 messages render only the visible rows plus 600 px overscan. Row heights are measured in the browser and cached; spacers hold the scroll height. Small channels and threads render as before.
- Images: attachment/embed/composer images are lazy-loaded with async decoding. Avatars are text initials.
- `npm run test:load` fills a temporary server with 5000 messages, opens it in headless Edge and reports first paint and scroll frame times. Latest run: **first paint 250 ms**, **90 scroll frames**, **average frame 34.4 ms**, **p95 50 ms**, **max 66.7 ms**, **11 frames over 34 ms**, **41 message nodes in the DOM** (35 after scrolling). That run used the local dev server on the same PC (headless Edge, 1280×800); a real GPU browser should be smoother.
- `npm run test:e2e` starts (or reuses) the server on 3002, signs in two real accounts through invite-code sign-up, checks that they can post in `#general` but get 403 in `mod-chat` and on role creation, then runs a bot with its bearer token through the SSE gateway (ready frame, message.create push, bot send, denied channel, invalid token 401). Latest run: **23/23 checks passed**.
- `npm run check` runs typecheck, vitest, production build, e2e and the phone layout check in one command. It stops whatever listens on 3002 before the build (next build rewrites `.next`) and starts `next start` on 3002 for the browser checks.

---

## Batch 11: reports, screening, bot parts and small gaps

Done in this batch:

- **Reports**: report a message (message menu) or a member (profile button); Server Settings -> Moderation -> Reports queue shows the reporter, target, reason and detail text. Actions: Warn, Timeout 10m, Kick, Ban, Dismiss, with an optional moderator note. Each action writes an audit entry (`REPORT_WARN`, `MEMBER_KICK`, `BAN_MEMBER`, ...) and Warn sends the member a notification.
- **Member screening**: Server Settings -> Member Screening has the on/off switch and rules box (one rule per line). Turning it on keeps current members accepted. New members get a full-screen rules dialog on load and cannot post until they press Accept (API: `POST/GET/PUT /api/guilds/[id]/screening`).
- **Bot parts**: bots attach buttons, select menus; the app renders them; clicks go to the bot as `interaction.create` over the gateway; the bot answers with reply, update or modal (`POST /api/interactions`, `POST /api/interactions/[id]/callback`). See `docs/bot-workflow.md` section 5 and `tools/example-bot.mjs`.
- **Small gaps**: sticker picker in the composer; thread archive (Unarchive in the thread banner and in the Threads popover archived list; archived threads reject posts and reactions); per-channel notification menu (All messages / Only @mentions / Mute channel) on channels and DMs; Close DM in the DM menu (reopens on a new message); Forward Message in the message menu; Block/Unblock in profiles (hides their messages in channels, search and DMs, and blocks new DMs both ways); Move Up/Move Down and long-press menus for channels (touch).
- **Tests**: `tests/batch11.test.ts` (9 tests) covers reports and all actions, screening gate, bot buttons/selects/modal/callbacks, blocked users, DM close, forwarding, thread archive, channel override, stickers.
- **Camera video**: camera button in voice controls, local camera tile, remote camera tile per member (screen share takes the tile first when both are on). `tests/phone.mjs` now runs 60/60 layout checks, including three camera checks with fake camera devices in two browser windows. Internet camera calls need the same TURN relay as voice.
- **Web push** (batch 12): service worker `push` and `notificationclick` handlers, User Settings -> Notifications -> "Push on this device (app closed)" permission and subscribe flow, subscriptions stored per user, server generates and saves a VAPID key pair in `data/push-keys.json` and sends encrypted push (aes128gcm) for mentions, replies and DMs when the user has no open event stream. See `docs/push.md`.
- **Notifications (batch 12)**: per-server mode All messages / Only @mentions / Mute server (none) in the server menu (`PUT /api/guilds/[id]/notify`, stored in `settings.serverOverrides`); a channel override sits on top of the server mode. Members get a Report button on each member row and a "Report Member" menu item (POST /api/reports targetType member with the guild id). Close DM also works for group DMs: the group DM disappears for that user and reopens when a new message arrives.
- **Phone app (batch 12)**: installable PWA (manifest with display override, service worker with push handlers, install prompt capture + "Phone app (install Nexus)" card in User Settings -> Notifications). Exact Samsung install steps and hosting/TURN needs are in `docs/phone-app.md`. No native Android wrapper; the PWA is the phone app.
- **Emoji, sounds, voice, audit (batch 13)**: server emoji can be an uploaded image (PNG/JPG/GIF/WEBP up to 512 KB, POST /api/files then POST /api/guilds/[id]/emojis with `url`); the picker shows image emoji and `:name:` renders as an image in messages; duplicate names are refused and EMOJI_CREATE / EMOJI_DELETE go to the audit log. Notification settings have five built-in tones (Chime, Pop, Bell, Drop, Silent) and a volume slider, played in the browser (WebAudio, no files). Deafen and per-person voice volume already exist in the voice room (deafen also mutes the mic and is shown to others; volumes 0-100% per person). The Audit Log screen in Server Settings lists entries newest first for members with View Audit Log.
- **Raid protection (batch 13)**: Server Settings -> Raid Protection (Manage Server, PUT /api/guilds/[id]/raid): hold new joins, minimum account age in days, and a join limit per invite inside a window of minutes. Blocked joins answer 423 (hold) / 403 (account age) / 429 (invite rate) with a readable reason; signup rolls back a blocked new account. RAID_UPDATE, JOIN_BLOCKED and MEMBER_JOIN go to the Audit Log; audit entries are newest first even in the same millisecond.
- **Backup / restore (batch 13)**: `npm run backup` writes one zip of `data/` (database `store.json`, push keys, uploads) to `backups/`; `npm run restore` checks the zip, saves the current data to `backups/pre-restore-*.zip`, and puts the backup back. No dependencies (own zip reader/writer in `tools/backup-lib.mjs`). See `docs/backup.md`.
- **Forum channels (batch 14)**: channel type `forum` in Create Channel; a forum shows posts (threads with a first message) instead of a chat box. Channel settings -> Forum tags (comma separated) and Default sort; New Post with title, tags and first message; list sorted by Latest activity or Newest, tag filters and search, reply count and last activity per post; clicking a post opens its thread for replies. API: `GET/POST /api/channels/[id]/posts` (`?sort=latest|activity&tag=`).
- **Announcement channels (batch 14)**: members can post in an announcement channel; message menu -> Publish to Followers crossposts the message to every channel that follows it. In a text or announcement channel: Server/Channel settings -> Overview -> "Following announcement channels" to follow an announcement channel from another server (needs Manage Webhooks there); the source channel shows "Who follows this announcement channel" and lets you remove a follower. Published messages show "Published to followers"; copies in follower channels show "Announcement from #name". API: `GET/POST/DELETE /api/channels/[id]/follow` (`sourceChannelId`) and `POST /api/messages/[id]/crosspost`. Audit: ANNOUNCEMENT_FOLLOW, ANNOUNCEMENT_UNFOLLOW, MESSAGE_CROSSPOST.
- **Stage channels (batch 14, extended batch 15)**: channel type `stage` opens like a voice room. First joiner is the speaker; later joiners are the audience. The audience joins muted: the server keeps mic, camera and screen share off (setting `muted:false`, `camera:true` or `screen:true` returns 403 "You are in the audience...") until a speaker invites them up or they hold Move Members (or Manage Channels). The client also turns its own microphone track off when the server shows it muted. Audience raises a hand (Raise Hand / Lower Hand); raised hands form a request-to-speak queue in the order raised (`requestedAt`, `stageSpeakerQueue`). Speakers and Move Members see Invite to speak and Deny on each raised hand; Deny removes the request from the queue. The stage panel lists Speakers (with Step Down for yourself and Move to audience for Move Members) and the Audience with hand status. Permission `MOVE_MEMBERS` (group Voice) was added. API: `POST /api/voice` actions `raiseHand {raised}`, `approveSpeaker {channelId,userId}`, `denySpeaker {channelId,userId}`, `moveToAudience {channelId,userId}`. Limit: audio is peer-to-peer, so a modified client could still send media; the server enforces state and the app obeys it.
- **Bot slash commands (batch 14)**: bots register app commands with `POST /api/app-commands` (bot token; name, description, guildId or global, options with type/required/choices). Composer `/` picker lists custom commands and bot commands (bot badge, argument hint); `/name args` runs `POST /api/app-commands/run`, the server validates arguments and sends an `interaction.create` event of type `command` to the bot; the bot answers with the same `/api/interactions/<id>/callback` (`reply`). Choice autocomplete shows while typing an argument (`GET /api/app-commands/autocomplete`). Example bot registers `/echo` and `/roll`; docs in docs/bot-workflow.md section 8.
- **Accessibility settings (batch 14)**: User Settings -> Appearance has "Text and size" presets (Default 100%, Large 120%, Extra large 140%; slider 80-150%), Cozy/Compact message spacing, and an Accessibility card with Reduced motion and High contrast toggles. All are saved to the account (`PATCH /api/settings`; Bootstrap.settings) and applied on every device: AppShell sets `--nexus-font-scale` and `data-reduce-motion` / `data-contrast` on `<html>`; globals.css turns off animations/transitions for reduced motion and raises text/divider/focus contrast for high contrast.
- **Slowmode (batch 14)**: Channel settings -> Overview -> Slowmode is a picker with Off, 5/10/15/30 seconds, 1/2/5/10/30 minutes, 1 hour, 6 hours (custom old values still shown). Members without Manage Messages see a countdown on the send box ("Slowmode: you can send again in Ns", testid slowmode-countdown); the input and send button are disabled until it ends. The server enforces it (429 "Slowmode: wait Ns") and the client parses that wait. The last send time per account+channel is kept in localStorage so the countdown survives a reload; moderators bypass.
- **Bot commands extended (batch 15)**: subcommands and subcommand groups (`type: subcommand|subcommand_group`, nested `options`), argument types `string|integer|number|boolean|user|role|channel` with server-side validation and Discord-style errors (usage lines, not-found messages), positional and `name:value` arguments with quotes, ephemeral replies (`callback {type:"reply", ephemeral:true}` -> Message.ephemeralTo, only that member sees it, marked "Only you can see this"), and bot-supplied autocomplete (`type: "autocomplete": true` -> `autocomplete.create` event -> `POST /api/autocomplete/<id>/callback` with choices, ~0.9 s wait). Composer shows `<subcommand>` hint and lists subcommands/choices/bot suggestions while typing. Example bot `/tag manage show|add`, `/tag list`; docs section 8.5-8.8.
- **Forum extras (batch 15)**: List / Gallery layout toggle in the forum header (testids forum-layout-list / forum-layout-gallery, saved in localStorage, gallery renders cards in a grid with a larger title and 4-line preview). Forum post resolved flag: Mark resolved / Reopen on each post card (forum-resolve-<id>, badge forum-resolved-<id>) and in the thread panel (thread-resolve, thread-resolved); `POST /api/threads/[id]/resolve {resolved}`; author or Manage Threads; audit POST_RESOLVED / POST_REOPENED. Auto-archive: channel settings -> Archive posts after inactivity (Off, 1/3/7/14/30 days; `forumArchiveHours`, PATCH channel); `getForumPosts` archives inactive posts (archivedBySystem, audit THREAD_ARCHIVE) so they leave the active list. Thread tags on normal threads: channel settings -> Thread tags (comma separated, `threadTags`); `POST /api/channels/[id]/threads {name, tags}` keeps tags limited to that list when set (else any clean tag, max 5, 24 chars, case-insensitive dedupe); tags show in the thread panel header (thread-tag-<tag>).
- **Audit log filters + CSV (batch 15)**: Server Settings -> Audit Log has a Filters card: Action (list of action types in this server, testid audit-filter-action), User (audit-filter-user), From and To dates (audit-filter-from / audit-filter-to, inclusive days), Clear (audit-filter-clear) and Export CSV (audit-export link using the same filters). API: `GET /api/guilds/[id]/audit-log?action=&actor=&from=&to=&limit=` returns `{entries, actions}`; add `format=csv` to download `audit-log-<server>-<date>.csv` (columns id,timestamp,actor_id,actor_name,action,target,detail; quotes doubled; CRLF). View Audit Log is checked for both JSON and CSV.
- **Member-level permission editing (batch 15)**: A member profile now has a Member permissions section (testid member-permissions-screen) for people with Manage Roles. It lists every permission in its group with a From role / Not from role note, an Allowed / Not allowed result, and Allow / Deny / Inherit buttons per permission (testids member-perm-allow-KEY, member-perm-deny-KEY, member-perm-inherit-KEY). Allow gives one permission to that member only; Deny takes it away even when a role gives it; Inherit goes back to the roles. Server owner rows are locked (always allowed), members with Administrator from a role stay all-allowed, and you can only grant a permission you hold yourself. Store: `memberPermissions` (guildId -> memberId -> {allow, deny}) applied in `baseServerPermissions` (deny removes role grants, allow adds). API: `GET /api/guilds/[id]/members/[memberId]/permissions` returns `{memberName, isAdmin, isOwner, canEdit, permissions:[{key,label,description,group,roleInherited,allow,deny,effective}]}`; `PUT` with `{perm, state:"allow"|"deny"|"inherit"}` needs Manage Roles; audit actions MEMBER_PERMISSION_ALLOW / DENY / INHERIT; tests in `tests/member-perms.test.ts`; screen check in `tests/screens.mjs`.
- **Still missing**: native Android wrapper (not needed: PWA installs from the browser).

## Next pass (highest value first)

1. TURN server for internet voice calls, camera and screen share; Nexus Screen APK on the same signalling.
2. Web push while the app is closed; native Android app.
