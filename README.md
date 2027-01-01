# Nexus — your space

A Discord-style chat app for desktop and phone. Next.js 15 (App Router) + React 19 +
Tailwind CSS 4, with a JSON-file store. No database and no external services.

The repo also carries the earlier **Nexus Screen** Android app release notes below.

## Run it

Requires Node.js 18.18 or newer.

```bash
npm install
npm run dev            # development, http://localhost:3000
npm run dev -- -p 3002 # the dev copy for this repo runs on port 3002
```

Production:

```bash
npm run build
npm start              # http://localhost:3000, or: npm start -- -p 3002
```

Data lives in `data/store.json` (gitignored) and is seeded with demo content on first run.
Delete that file to start fresh.

Demo user: `You` (owner of the **Nexus** server, Admin role). Other demo members have
different roles so permission rules can be tried: Kai (Admin), Mira (Mod), Aria (Bot),
Juno/Theo/Ravi/Nova (Member).

Without signing in, the app uses the demo user. Open `/login` (or My Account → Sign in) to
sign in with a real session or create an account with an invite code. Seeded accounts:
`zac@nexus.local` (You), `kai@nexus.local`, `mira@nexus.local`, `juno@nexus.local`,
`theo@nexus.local`, `ravi@nexus.local`, `nova@nexus.local` — all with password `nexus-demo`.
Two-factor login (TOTP, any authenticator app) can be turned on in My Account.

## Features

- **Discord layout**: server rail with icons and unread badges, category list with
  collapsible groups, chat pane with message groups, reply lines, reactions, markdown,
  embeds and attachments, member list grouped by role, right-click / long-press menus, and
  the user panel bottom-left.
- **Phone layout + PWA**: bottom navigation (Servers, Channels, Chat, Members), full-screen
  channel and member views, swipe left/right to change channel, bottom-sheet menus,
  safe-area padding, and an installable PWA manifest with icons and a service worker.
  Add it to the home screen on a Samsung phone from Chrome.
- **Nested settings**: user, server, channel and category settings with breadcrumbs and a
  back stack. `Settings > Nexus > Roles > @Mod > Permissions` works the same on phone.
  Channel and category permissions show Allow / Deny / Inherit per role or member and the
  effective result with its source.
- **Messages**: send, edit, delete, replies, pins, attachments (real uploads on disk, up to
  25 MB each, image thumbnails, upload progress), link/image embeds, mentions, slash
  commands, slowmode. Live push over Server-Sent Events instead of polling.
- **Reactions**: picker with built-in and server emoji.
- **Threads**: create from a message, reply in the side panel (full overlay on phone).
- **Read state**: unread badges per channel and server, notification inbox, read markers.
- **Search**: text plus filters for author, channel, content type, pinned.
- **Friends and DMs**: friend requests (accept/decline/cancel), direct messages, group DMs.
- **Accounts**: sign-in and sign-up with an invite code, scrypt-hashed passwords, 30-day
  session cookies, optional TOTP two-factor login, password change, log out.
- **Notifications**: browser notifications and WebAudio sounds for mentions, replies and DMs,
  wired to the notification settings, plus an unread count in the tab title.
- **Moderation**: AutoMod (blocked words, invite links, mention limit, flood limit) and member
  timeouts, both enforced on the server and recorded in the audit log.
- **Discovery and invites**: public server listing with search and tags, Explore Servers
  modal, a join page at `/invite/<code>`, and server templates in Create a Server.
- **Polish**: drag-reorder servers and channels, per-server unread and mention badges, voice
  channel text chat with per-person volume, member notes and ban history in the profile,
  scheduled events with RSVP, search date filters and `from:`/`in:`/`has:`/`before:`/`after:`
  operators, keyboard shortcut list (Ctrl+/), and a virtualised message list for long channels.
- **Roles and permissions**: full role editor, channel and category overwrites with
  inheritance, and server-side enforcement on every API route.
- **Moderation**: kick, ban, unban, audit log, slowmode.
- **Invites**: max uses, expiry, copy code, join by code.
- **Bots and webhooks**: bot tokens with bearer auth, webhook posting, custom slash commands.
  See `docs/bot-workflow.md`.
- **Themes**: Discord Dark (default), Midnight, Nebula, Day; font scale; cozy/compact text.

## Docs

- [`docs/discord-feature-workflow.md`](docs/discord-feature-workflow.md) — feature checklist
  against Discord, marked done / partial / missing. Updated each batch.
- [`docs/settings-map.md`](docs/settings-map.md) — the full settings tree and how permission
  inheritance works.
- [`docs/bot-workflow.md`](docs/bot-workflow.md) — how the bot logs in, what it can do, and
  webhooks.
- [`docs/voice.md`](docs/voice.md) — how voice and screen share work, and what needs a TURN
  server for internet calls.

## API (all JSON)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/bootstrap` | All data for the current user: guilds, channels, roles, unread, settings. |
| GET | `/api/events` | Server-Sent Events stream (app and bot gateway). |
| POST | `/api/auth/login`, `/api/auth/signup`, `/api/auth/logout` | Sessions and accounts; `GET /api/auth/me` shows who you are. |
| POST | `/api/auth/password`, `/api/auth/2fa` | Change password; set up/enable/disable TOTP 2FA. |
| POST | `/api/files` | Multipart upload (25 MB limit); `GET /api/files/<id>` serves it. |
| GET/POST | `/api/messages?channelId=<id>` | List or send a message. |
| PATCH/DELETE | `/api/messages/<id>` | Edit / delete (own, or Manage Messages). |
| POST | `/api/messages/react` | `{ id, emoji }` — toggle a reaction. |
| POST/DELETE | `/api/messages/<id>/pin` | Pin / unpin. |
| POST | `/api/messages/<id>/thread` | Create a thread from a message. |
| GET/POST | `/api/channels`, `/api/channels/<id>` | Channels; PATCH/DELETE a channel. |
| GET/PUT | `/api/channels/<id>/permissions` | Permission trace; set allow/deny/inherit overwrites. |
| POST | `/api/categories`, `/api/categories/<id>` | Categories; PATCH/DELETE. |
| POST/GET | `/api/guilds`, `/api/guilds/<id>` | Servers; PATCH/DELETE. |
| GET/POST/PATCH/DELETE | `/api/guilds/<id>/roles...` | Roles and role members. |
| GET/POST | `/api/guilds/<id>/invites`, `/api/invites/<code>` | Invites and joining; `/invite/<code>` is the landing page. |
| GET/PUT | `/api/guilds/<id>/automod` | AutoMod settings (Manage Server). |
| GET/POST/DELETE | `/api/guilds/<id>/timeouts` | List, add and remove member timeouts (Moderate Members). |
| GET | `/api/discover`, `POST /api/discover/<id>/join` | Public server listing and join. |
| PUT | `/api/guilds/<id>/channel-order` | Reorder channels inside one category (Manage Channels). |
| GET/POST | `/api/scheduled-events` | List and create server events. |
| POST/DELETE | `/api/scheduled-events/<id>` | Toggle RSVP (interested) / delete an event. |
| DELETE | `/api/guilds/<id>/members/<memberId>` | Kick. |
| GET/POST/DELETE | `/api/guilds/<id>/bans` | Ban list, ban, unban. |
| GET | `/api/guilds/<id>/audit-log` | Audit log. |
| GET/POST | `/api/guilds/<id>/emojis` | Emoji and stickers. |
| GET/POST | `/api/guilds/<id>/webhooks`, `/api/webhooks/<id>/<token>` | Webhooks. |
| GET/POST/PATCH/DELETE | `/api/bots`, `/api/bot/me` | Bot tokens and handshake. |
| GET/POST/PATCH/DELETE | `/api/friends` | Friend requests. |
| POST | `/api/dm`, `/api/dm/group` | Direct messages and group DMs. |
| POST | `/api/channels/<id>/read`, `/api/channels/<id>/typing` | Read state, typing. |
| GET | `/api/search?q=&from=&in=&has=&pinned=1` | Filtered search. |
| GET/POST | `/api/notifications` | Notification list, mark read. |
| GET/PATCH | `/api/settings` | Nested user settings. |
| POST | `/api/presence` | Online / idle / dnd / offline + custom status. |
| GET/POST | `/api/voice`, `/api/voice/signal` | Voice room state; WebRTC offer/answer/ICE relay. |
| GET/POST/DELETE | `/api/commands`, `/api/commands/run` | Slash commands. |

Bots authenticate with `Authorization: Bearer <token>`. Other callers use the demo user
(`me`) or `X-Nexus-User: <memberId>`.

## Project layout

- `app/` — Next.js pages, layout, manifest metadata and API routes
- `components/` — UI: `AppShell`, `ServerRail`, `Sidebar`, `Header`, `chat/*`, `MembersPanel`,
  `Markdown`, `ContextMenu`, `SearchModal`, `FriendsModal`, `Modals`, `SettingsRoot`,
  `settings/PermissionMatrix`, `PwaRegister`
- `lib/` — `store.ts` (data + operations), `permissions.ts` (inheritance engine), `seed.ts`,
  `types.ts`, `http.ts`, `client.ts`, `avatar.ts`
- `public/` — PWA manifest, service worker, icons
- `docs/` — feature checklist, settings map, bot workflow
- `tests/` — Vitest unit/API tests and the Playwright phone/desktop layout check

## Checks

```bash
npm run typecheck   # tsc --noEmit
npm test            # Vitest: permission engine, store, API routes
npm run build       # production build
npm run test:phone  # headless phone (390x844) + desktop layout check, needs a server on :3002
```

The layout check uses `playwright-core`: on Windows it uses the installed Edge or Chrome,
elsewhere install Chromium once with `npx playwright-core install chromium`. GitHub Actions
runs all four on every push (`.github/workflows/checks.yml`).

---

## Nexus Screen (Android)

Android app that streams your phone screen into a Nexus voice channel as its own tile.

Download: [nexus-screen.apk](https://github.com/LordSekken/nexus/releases/download/v0.1.1/nexus-screen.apk)

Version 0.1.1 (early build). New builds are added under Releases.

Use it: install the APK, open Nexus on your PC (Start Nexus.bat), enter your PC's LAN address (for example http://192.168.50.217:3000, same Wi-Fi as the phone), then pick a voice channel.
