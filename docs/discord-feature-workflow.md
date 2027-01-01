# Nexus — Discord feature checklist

This is the working checklist for the Nexus Discord clone. Each area lists the Discord
features and marks them **done**, **partial** or **missing**. It is updated after every batch.

Legend: **done** = works in the UI and is enforced on the server. **partial** = some of it works,
or only the API exists. **missing** = not built yet.

Last updated: batch 9 (browser notifications + sounds, AutoMod, timeouts, Server Discovery, invite landing page).

---

## 1. Guilds and channels

| Feature | Status | Notes |
| --- | --- | --- |
| Server rail with server icons | **done** | `ServerRail` on the left, unread badges per server, home button for DMs, add-server button. |
| Create a server | **done** | Modal → `POST /api/guilds`. Owner gets `@everyone` + `Owner` role and `#general`. |
| Text channels with categories | **done** | Collapsible categories, click header menu, create/edit/delete, move channel to category. |
| Voice channels (list) | **partial** | Listed and selectable, but there is no call connection (see voice). |
| Announcement channels | **partial** | Can be created; show as read-only in the chat pane, no follower/publish flow. |
| Channel topic, slowmode | **done** | Shown in the header; slowmode enforced on send for members without Manage Messages. |
| Channel sidebar (Discord dark colours, spacing) | **done** | Discord palette `#1e1f22 / #2b2d31 / #313338`, selected rows, unread pills. |
| Threads shown under their channel | **done** | Indented rows with thread icon. |
| Server discovery / explore public servers | **done** | `GET /api/discover` lists servers whose owner turned on "List in Server Discovery" (Server Profile) with search and tags; Explore Servers button in the server rail and the phone server drawer; `POST /api/discover/<id>/join` joins and respects bans. |
| Server templates | **missing** | — |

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
| Message grouping | **done** | Same author within 5 minutes groups compact; day dividers. |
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
| Thread list in header and sidebar | **done** | Header threads popover and indented sidebar rows. |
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
| Filter by author | **done** | `from` parameter and picker. |
| Filter by channel | **done** | `in` parameter and picker. |
| Filter by content (file, image, link, embed, reaction) | **done** | `has` parameter and picker. |
| Pinned-only, before/after date, mentions | **done** | API supports all; pinned toggle in the UI. |
| Permission-aware results | **done** | Results only include channels the caller can view. |
| Pagination / infinite scroll | **missing** | Capped at 25 results (100 max via API). |

## 14. Files and embeds

| Feature | Status | Notes |
| --- | --- | --- |
| Attach images and files | **partial** | Up to 2 MB each, 6 per message, inline data URL; larger files are rejected. |
| Image previews | **done** | Small JPEG thumbnail made in the browser and stored beside the file (`?thumb=1`), shown in the composer and in the message; click opens the full image. |
| Link preview cards | **done** | Site, URL, title for plain links; image links render as images. |
| Server-side upload storage | **done** | Files served by `GET /api/files/<id>` with `nosniff` and a sandbox CSP; channel access is checked when the file belongs to a channel. |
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
| Nested server settings screens | **done** | Overview, Roles → role → Permissions/Colour/Members, Emoji, Stickers, Invites, Moderation, Audit Log, Integrations, Members, Bans, Server Profile, Delete Server. |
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

---

## Next pass (highest value first)

1. TURN server for internet voice calls; camera video; Nexus Screen APK on the same signalling.
2. Reports / member screening; per-channel notification overrides; vanity URLs.
3. Bot interaction responses (buttons/menus) on top of the event stream; web push while the app is closed.
