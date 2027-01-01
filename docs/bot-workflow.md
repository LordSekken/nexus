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

A wrong or missing token returns `401`. The handshake also returns a `gateway` block.

## 3. Live events (bot gateway, no polling)

Connect once to the event stream with the same bearer token. It is Server-Sent Events, so any
HTTP client can read it. The connection stays open and pushes every event the bot is allowed
to see. Events are scoped: a bot only gets messages and typing from channels it can view,
and guild events from servers it is in.

```
GET /api/events
Authorization: Bearer <token>
Accept: text/event-stream
```

Frames:

```
event: ready
data: {"actor":"aria","ts":"..."}

event: nexus
data: {"type":"message.create","ts":"...","guildId":"g-nexus","channelId":"general","data":{"message":{...}}}
```

Event types:

| Type | When | Data |
| --- | --- | --- |
| `message.create` | New message (also webhooks) | `{ message }` |
| `message.update` | Message edited | `{ message }` |
| `message.delete` | Message deleted | `{ messageId, channelId }` |
| `message.reaction` | Reaction added or removed | `{ message }` |
| `message.pin` | Pin or unpin | `{ messageId, pinned, channelId }` |
| `typing` | Someone started typing | `{ channelId, userId, until }` |
| `presence` | Member changed status | `{ member }` |
| `channel.update` | Channel or category created, edited, deleted | guild id on the frame |
| `thread.create`, `thread.update` | Thread created or joined | `{ thread }` |
| `permissions.update` | Role or overwrite changed | guild id on the frame |
| `guild.update`, `guild.delete` | Server created, edited, left, deleted | guild id on the frame |
| `member.update`, `ban.update` | Kick, ban, unban | guild id on the frame |
| `invite.update`, `webhook.update`, `emoji.update`, `command.update` | Config changed | guild id on the frame |
| `notification` | The bot was mentioned, replied to or got a DM | the notification |
| `voice.state`, `voice.signal` | Voice room changes and WebRTC signalling | see voice docs |

Example with Node.js 18+ (`fetch` streaming, no packages):

```js
const BASE = process.env.NEXUS_URL ?? "http://127.0.0.1:3002";
const TOKEN = process.env.NEXUS_BOT_TOKEN;
const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };

const me = await fetch(`${BASE}/api/bot/me`, { headers }).then((r) => r.json());

const res = await fetch(`${BASE}/api/events`, { headers: { Authorization: `Bearer ${TOKEN}` } });
const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
let buf = "";
for (;;) {
  const { value, done } = await reader.read();
  if (done) break;
  buf += value;
  let i;
  while ((i = buf.indexOf("

")) >= 0) {
    const frame = buf.slice(0, i);
    buf = buf.slice(i + 2);
    const event = /^event: (.+)$/m.exec(frame)?.[1];
    const dataLine = /^data: (.+)$/m.exec(frame)?.[1];
    if (event !== "nexus" || !dataLine) continue;
    const ev = JSON.parse(dataLine);
    if (ev.type === "message.create") {
      const m = ev.data.message;
      if (m.authorId === me.bot.id) continue;
      if (m.text.trim() === "!ping") {
        await fetch(`${BASE}/api/messages`, {
          method: "POST",
          headers,
          body: JSON.stringify({ channelId: m.channelId, text: "pong", replyToId: m.id }),
        });
      }
    }
  }
}
```

## 4. What the bot can do

All of these use the same bearer header.

| Action | Request |
| --- | --- |
| List channels it can read | `GET /api/bot/me` → `channels` |
| Read messages | `GET /api/messages?channelId=<id>` |
| Upload a file | `POST /api/files` multipart form-data with `file` and `channelId` → returns `{ files: [{ id, name, size, type, url, thumbUrl? }] }` |
| Send a message | `POST /api/messages` body `{ "channelId": "general", "text": "Bot online." }` |
| Reply to a message | `POST /api/messages` body `{ "channelId": "general", "text": "pong", "replyToId": "<msgId>" }` |
| Attach a file to a message | Upload first with `POST /api/files`, then `POST /api/messages` with `"attachments": [{ "name": "log.txt", "type": "text/plain", "size": 3, "url": "/api/files/<id>" }]` (max 25 MB; inline `data:` URLs are rejected) |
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

// 3. realtime loop over the event gateway (SSE) - no polling
const stream = await fetch(`${BASE}/api/events`, { headers: { Authorization: `Bearer ${TOKEN}` } });
const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
let buf = "";
for (;;) {
  const { value, done } = await reader.read();
  if (done) break;
  buf += value;
  let i;
  while ((i = buf.indexOf("

")) >= 0) {
    const frame = buf.slice(0, i);
    buf = buf.slice(i + 2);
    const dataLine = /^data: (.+)$/m.exec(frame)?.[1];
    if (!dataLine || frame.startsWith("event: ready")) continue;
    const ev = JSON.parse(dataLine);
    if (ev.type !== "message.create") continue;
    const m = ev.data.message;
    if (m.authorId === me.bot.id || m.text.trim() !== "!ping") continue;
    await fetch(`${BASE}/api/messages`, {
      method: "POST",
      headers,
      body: JSON.stringify({ channelId: m.channelId, text: "pong", replyToId: m.id }),
    });
  }
}
```

## 5. Webhooks (one-way posting)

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

## 6. Slash commands

Built-in: `/shrug`, `/tableflip`, `/flip`, `/me`, `/spoiler`.
Custom: **Server Settings → Integrations → Slash commands** or
`POST /api/commands { "guildId": "g-nexus", "name": "rules", "description": "Show rules", "response": "..." }`.

Response templates support `{{args}}`, `{{name}}` (caller name) and `{{user}}` (mention).
The composer autocompletes commands; `POST /api/commands/run` runs one from a bot.

## 7. Not built yet

- **Interactions:** no buttons, select menus or modals in replies; the gateway is one-way events combined with normal REST calls.
- **Webhook overrides:** `username`/avatar per request is accepted in the body but the
  message always shows the webhook's own name.
- **Discord API compatibility:** the endpoint names and JSON shapes are Nexus-specific.
