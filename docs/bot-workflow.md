# Nexus bot and webhook workflow

This page explains how the existing Nexus bot logs in and what it can do. Bots are normal
member accounts with `bot: true` and their own bearer token. Every permission rule that
applies to people applies to bots too (the seeded **Bots** role can send, react, attach and
embed).

## 1. Get a token

Two ways:

- **Seed token (Aria):** `nexus-bot-aria-token-1` (member id `aria`, already in the Nexus
  server with the Bots role).
- **New bot:** Discord-like UI: **Server Settings → Integrations → Bots → Create Bot**, then
  copy the token. API: `POST /api/bots { "name": "MyBot", "guildId": "g-nexus" }` (or UI).
  Rotate with `PATCH /api/bots { "id": "<botId>" }`; delete with `DELETE /api/bots?id=<botId>`.

Keep the token private. Do not commit it.

## 2. Log in (handshake)

Send the token on every request:

```
Authorization: Bearer <token>
```

Handshake:

```bash
curl -s http://127.0.0.1:3002/api/bot/me \
  -H "Authorization: Bearer nexus-bot-aria-token-1"
```

The response gives the bot its identity and everything it may use:

```json
{
  "bot": { "id": "aria", "name": "Aria", "ownerId": "me" },
  "member": { "...": "member record" },
  "guilds": [ { "id": "g-nexus", "name": "Nexus" } ],
  "channels": [ { "id": "general", "name": "general", "type": "text", "canSend": true } ],
  "roles": [ { "id": "r-bot", "name": "Bots", "permissions": ["SEND_MESSAGES", "..."] } ],
  "commands": [ { "name": "rules", "response": "..." } ],
  "endpoints": { "sendMessage": "POST /api/messages { channelId, text }", "...": "..." }
}
```

A wrong or missing token returns `401`.

## 3. What the bot can do

All of these use the same bearer header.

| Action | Request |
| --- | --- |
| List channels it can read | `GET /api/bot/me` → `channels` |
| Read messages | `GET /api/messages?channelId=<id>` |
| Send a message | `POST /api/messages` body `{ "channelId": "general", "text": "Bot online." }` |
| Reply to a message | `POST /api/messages` body `{ "channelId": "general", "text": "pong", "replyToId": "<msgId>" }` |
| Attach a file | `POST /api/messages` body `{ "channelId": "general", "text": "", "attachments": [{ "name": "log.txt", "type": "text/plain", "size": 3, "url": "data:text/plain;base64,aGk=" }] }` |
| React | `POST /api/messages/react` body `{ "id": "<msgId>", "emoji": "✅" }` |
| Edit its own message | `PATCH /api/messages/<id>` body `{ "text": "fixed" }` |
| Delete its own message | `DELETE /api/messages/<id>` |
| Show typing | `POST /api/channels/<channelId>/typing` |
| Search messages | `GET /api/search?q=<text>&in=<channelId>` |
| Run a slash command | `POST /api/commands/run` body `{ "name": "rules", "args": "", "channelId": "general" }` |

Bots can also create their own slash commands (`POST /api/commands`, needs Manage Server)
and use webhooks (below). Bots cannot edit other people's messages unless they have
Manage Messages, and cannot join DMs they are not part of.

### Example: minimal bot loop (Node.js 18+)

```js
const BASE = process.env.NEXUS_URL ?? "http://127.0.0.1:3002";
const TOKEN = process.env.NEXUS_BOT_TOKEN; // never hard-code

const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };

// 1. handshake
const me = await fetch(`${BASE}/api/bot/me`, { headers }).then((r) => r.json());
console.log("logged in as", me.bot.name);

// 2. send a message
await fetch(`${BASE}/api/messages`, {
  method: "POST",
  headers,
  body: JSON.stringify({ channelId: "general", text: "Bot online." }),
});

// 3. simple poll loop: answer "!ping" with "pong"
let lastSeen = new Date().toISOString();
setInterval(async () => {
  const { messages } = await fetch(`${BASE}/api/messages?channelId=general`, { headers }).then((r) => r.json());
  for (const m of messages) {
    if (m.authorId === me.bot.id || m.ts <= lastSeen) continue;
    if (m.text.trim() === "!ping") {
      await fetch(`${BASE}/api/messages`, {
        method: "POST",
        headers,
        body: JSON.stringify({ channelId: "general", text: "pong", replyToId: m.id }),
      });
    }
  }
  if (messages.length) lastSeen = messages[messages.length - 1].ts;
}, 3000);
```

## 4. Webhooks (one-way posting)

Webhooks post into one channel without a bot account. Create them in **Server Settings →
Integrations → Webhooks** or **Channel Settings → Webhooks** (needs Manage Webhooks).

```bash
curl -s -X POST http://127.0.0.1:3002/api/webhooks/wh-build/wh-build-token \
  -H "Content-Type: application/json" \
  -d '{"content":"Build 143 is green","embeds":[{"title":"Build 143","url":"https://ci.example/143","description":"All checks passed"}]}'
```

- URL format: `POST /api/webhooks/<webhookId>/<token>`.
- Bad token → `401`, unknown webhook → `404`.
- The message shows the webhook's name and colour with a BOT tag.

## 5. Slash commands

Built-in: `/shrug`, `/tableflip`, `/flip`, `/me`, `/spoiler`.
Custom: **Server Settings → Integrations → Slash commands** or
`POST /api/commands { "guildId": "g-nexus", "name": "rules", "description": "Show rules", "response": "..." }`.

Response templates support `{{args}}`, `{{name}}` (caller name) and `{{user}}` (mention).
The composer autocompletes commands; `POST /api/commands/run` runs one from a bot.

## 6. Not built yet

- **Gateway (WebSocket events):** bots poll `/api/messages` every few seconds. A push
  gateway with `MESSAGE_CREATE` style events is the next bot step.
- **Interactions:** no buttons, select menus or modals.
- **Webhook overrides:** `username`/avatar per request is accepted in the body but the
  message always shows the webhook's own name.
- **Discord API compatibility:** the endpoint names and JSON shapes are Nexus-specific.
