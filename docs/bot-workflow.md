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


## 5. Interactive parts: buttons, select menus and modals (batch 11)

Bots can add interactive parts to a message. The app draws them under the message.
When a user clicks a button or picks an option, the server sends an **interaction** to the
bot over the same event stream. The bot answers with a reply, an update to its message,
or a modal dialog.

### 5.1 Send a message with parts

`POST /api/messages` with the bot token:

```json
{
  "channelId": "general",
  "text": "Try the controls below.",
  "components": [
    { "type": "button", "custom_id": "ping", "label": "Ping", "style": "primary" },
    {
      "type": "select",
      "custom_id": "pick",
      "placeholder": "Pick a color",
      "options": [
        { "label": "Red", "value": "red" },
        { "label": "Blue", "value": "blue" }
      ]
    },
    { "type": "button", "custom_id": "feedback", "label": "Give feedback", "style": "success" }
  ]
}
```

Rules: at most 5 parts per message; each `custom_id` is required (max 100 chars).
Buttons need `label` (max 80) and an optional `style`: `primary`, `secondary` (default),
`success`, `danger`; `disabled: true` is allowed. A select needs 1 to 25 options with
`label` and `value`; `description` is optional. Only bots can send `components`; people get
`403`. A message can be only parts (empty text). Edit them later with
`PATCH /api/messages/<id>` body `{ "components": [...] }` (bot author only).

### 5.2 Click -> interaction event

The bot gets this on `GET /api/events`:

```
event: nexus
data: {"type":"interaction.create","ts":"...","guildId":"g-nexus","channelId":"general",
       "data":{"id":"int-7","type":"component","custom_id":"pick","message_id":"m-9",
               "channel_id":"general","guild_id":"g-nexus","user_id":"juno",
               "values":{"value":"blue"},"created_at":"..."}}
```

- `type` is `component` for a button or select, and `modal_submit` for a filled-in modal.
- `values` for a select is `{ "value": "<chosen value>" }`.
- For `modal_submit`, `custom_id` is the modal's `custom_id` and `values` is an object of
  input `custom_id` -> text.
- The event is sent only to the bot that owns the message (`to: [botId]`).

The app creates an interaction with `POST /api/interactions { "messageId, "customId",
"values?" }` (from a person's session). The server checks that the part exists on the
message, stores the interaction and pushes `interaction.create` to the bot.

### 5.3 Answer an interaction

`POST /api/interactions/<interactionId>/callback` with the bot's bearer token. Only the bot
that owns the message can answer (`401` without a bot token, `403` for another bot).

**Reply** - a normal message from the bot in the same channel:

```json
{ "type": "reply", "text": "You picked blue." }
```

**Update** - change the bot's message text and/or parts:

```json
{ "type": "update", "text": "Pong!", "components": [ ...new parts... ] }
```

(Omit `text` to keep the old text, omit `components` to keep the old parts.)

**Modal** - open a dialog for the user who clicked:

```json
{
  "type": "modal",
  "title": "Send feedback",
  "custom_id": "feedback_submit",
  "inputs": [
    { "custom_id": "answer", "label": "What do you think?", "placeholder": "Type here", "required": true }
  ]
}
```

1 to 5 inputs. The server sends the modal to that user only as an `interaction.response`
event (`data: { interactionId, messageId, modal }`). The app opens the dialog. On Submit it
calls `POST /api/interactions { "type": "modal_submit", "messageId", "customId": "<modal
custom_id>", "values": { "<input custom_id>": "text" } }`, which becomes a new
`interaction.create` event with `type: "modal_submit"` for the bot. Answer that with
`reply` or `update` like any other interaction.

### 5.4 Working example bot

`tools/example-bot.mjs` uses all three answers (update on `ping`, reply on `pick`, modal on
`feedback`). Copy it as a start for your own bot. No packages needed (Node 18+).

```bash
# 1. Server is running on http://127.0.0.1:3002
# 2. Start the bot and post a demo message in #general so you can click it
NEXUS_BOT_TOKEN=nexus-bot-aria-token-1 node tools/example-bot.mjs --demo general
```

Then in the app open `#general`, click **Ping** (message text changes), pick a color in the
select menu (the bot replies), or click **Give feedback** (a dialog opens; Submit sends your
text back and the bot replies).

The same flow is covered by `tests/batch11.test.ts` (buttons, select values, modal push,
modal submit, reply and update callbacks, and the 401/403/404 cases).

## 8. Bot slash commands (app commands, batch 14)

A bot can register slash commands. Members see them in the composer: type `/` and the picker
lists custom commands and bot commands (with the bot name as a badge and the arguments after
the name, for example `/echo <text>`). Type `/echo hello world` and press Enter to run it.

### 8.1 Register a command (bot token)

`POST /api/app-commands` with `Authorization: Bearer <bot token>`:

```json
{
  "name": "poll",
  "description": "Start a quick poll",
  "guildId": "g-nexus",
  "options": [
    { "name": "theme", "description": "Poll topic", "type": "string", "required": true,
      "choices": ["sports", "music", "space"] },
    { "name": "count", "description": "How many options", "type": "integer", "required": false }
  ]
}
```

- `name`: 1-32 lowercase letters, digits, `-` or `_`. `description`: 1-100 characters.
- `guildId`: optional. Without it the command is global (every server).
- `options`: 0-10 items. `type` is `string`, `integer`, `number` or `boolean`.
  `choices` (up to 25 strings) gives a fixed autocomplete list for that option.
- Registering the same `name` again (same bot, same server) replaces the command.
- `GET /api/app-commands?guildId=g-nexus` lists commands for a server.
- `DELETE /api/app-commands?name=poll&guildId=g-nexus` removes it.

### 8.2 Run a command (member)

The app calls `POST /api/app-commands/run { "channelId": "general", "name": "poll", "args": "sports 4" }`.
Arguments are split on spaces; use quotes for values with spaces (`"space" 4`). The server checks
required options, types and choices, then creates a **command interaction** and sends the bot an
`interaction.create` event on the event stream:

```
data: {"type":"interaction.create","channelId":"general","guildId":"g-nexus","data":{
  "id":"int-7","type":"command","custom_id":"command:poll","command_name":"poll",
  "options":{"theme":"sports","count":"4"},"channel_id":"general","guild_id":"g-nexus",
  "user_id":"me","created_at":"..."}}
```

Note: `options` values are strings (for `integer`/`number` use `Number(it.options.count)`).

### 8.3 Answer a command interaction

The same callback as buttons: `POST /api/interactions/<id>/callback` with the bot token.

```json
{ "type": "reply", "text": "Poll: sports — pick 4 options" }
```

- `reply` is the normal answer for commands: the bot posts a message in the channel.
- `update` is refused for command interactions (there is no message to edit yet).
- Another bot or a member gets `403` / `401`.
- `modal` works too: the dialog goes to the member who ran the command, and the modal submit
  arrives as `modal_submit` on the same interaction.

### 8.4 Autocomplete

`GET /api/app-commands/autocomplete?name=poll&option=theme&query=sp&guildId=g-nexus` returns
`{ "choices": ["sports", "space"] }` (case-insensitive substring match on the option's
`choices`). The composer shows matching choices while the member types that argument; Tab or
Enter fills it in.

The example bot registers `/echo <text>` and `/roll [sides]` when it starts; see
`tools/example-bot.mjs`. Tests: `tests/app-commands.test.ts`.

### 8.5 Subcommands and subcommand groups

A command can have subcommands instead of plain arguments (never both at the top level):

```json
{
  "name": "tag", "description": "Tags for the server", "guildId": "g-nexus",
  "options": [
    { "type": "subcommand_group", "name": "manage", "description": "Show or add a tag",
      "options": [
        { "type": "subcommand", "name": "show", "description": "Show one tag",
          "options": [{ "name": "name", "type": "string", "required": true, "autocomplete": true }] },
        { "type": "subcommand", "name": "add", "description": "Add a tag",
          "options": [{ "name": "name", "type": "string", "required": true },
                      { "name": "text", "type": "string", "required": true }] }
      ] },
    { "type": "subcommand", "name": "list", "description": "List all tags", "options": [] }
  ]
}
```

- Rules: top level is either 0-10 arguments or 1-25 subcommands/subcommand groups. A group holds
  1-25 subcommands. A subcommand holds 0-10 arguments. Subcommands cannot be nested further.
- Run it: `/tag manage show alpha`. The interaction event carries `"subcommand": "manage show"` and
  `"options": { "name": "alpha" }`; `custom_id` is `command:tag:manage:show`. Top-level subcommand:
  `/tag list` gives `"subcommand": "list"` and `custom_id: "command:tag:list"`.
- `POST /api/app-commands/run` also accepts `"subcommand": "manage show"` plus `"args": "alpha"`.
- Errors are Discord-style and list the usage: `Missing subcommand. Use: /tag manage show <name> | ...`,
  `Unknown subcommand: manage nope. Use: ...`, `Missing argument: name. Use: /tag manage show <name>`.
- The composer picker shows `<subcommand>` after the command name; after you type `/tag ` it lists the
  subcommands, and after `/tag manage ` the nested ones.

### 8.6 Argument types

`string`, `integer`, `number`, `boolean`, `user`, `role`, `channel`.

- `user`: a member of the server. Accepts an id, a name (`kai`) or a mention (`<@kai>`). The bot gets the
  member id. Error: `Argument member: user "nobody" was not found in this server`.
- `role`: a role of the server by name (`Mod`) or id. The bot gets the role id. Error: `Argument role: role
  "NoSuchRole" was not found in this server`.
- `channel`: a server channel by name (`general`, `#general`) or id. The bot gets the channel id. Error:
  `Argument where: channel "#nowhere" was not found in this server`.
- `number`: any finite number (error: `Argument amount must be a number`); `integer`: whole numbers;
  `boolean`: `true/false`, `yes/no`, `on/off`, `1/0` (error: `Argument loud must be true or false`).
- Arguments can be positional (`/tools kai Mod general 2.5 yes`) or named (`/tools member:kai where:#general
  loud:false`). Use quotes for spaces: `text:"hello world"` or `"hello world"`.
- `choices` are only allowed on `string`, `integer` and `number`.

### 8.7 Ephemeral (private) replies

Answer a command interaction with:

```json
{ "type": "reply", "ephemeral": true, "text": "alpha: The first tag" }
```

Only the member who ran the command sees this message. It is not sent to other members over the event
stream, does not notify anyone, and `GET /api/messages?channelId=...` returns it only for that member.
The app marks it "Only you can see this". Normal replies (`ephemeral` not set or `false`) are public.

### 8.8 Autocomplete callback (bot-supplied choices)

An argument with `"autocomplete": true` (only `string`, `integer`, `number`; not together with `choices`)
makes the app ask the bot for suggestions while the member types:

1. The app calls `GET /api/app-commands/autocomplete?name=tag&option=name&query=al&subcommand=manage%20show&guildId=g-nexus`.
2. The server sends the bot an `autocomplete.create` event on the event stream:

```
data: {"type":"autocomplete.create","channelId":"general","guildId":"g-nexus","data":{
  "id":"auto-abc123","type":"autocomplete","command_name":"tag","subcommand":"manage show",
  "option":"name","query":"al","guild_id":"g-nexus","channel_id":"general","user_id":"me"}}
```

3. The bot answers within about 0.9 s: `POST /api/autocomplete/<id>/callback` with its bearer token and
   `{ "choices": ["alpha", "alpine"] }` or `{ "choices": [{ "name": "alpha (first tag)", "value": "alpha" }] }`
   (up to 25; empty values are dropped). Only the bot that owns the command can answer (`403` otherwise).
4. The app shows the values in the suggestion list; Tab or Enter fills the chosen value in.
   No answer in time returns `{ "choices": [] }`.

The example bot (`tools/example-bot.mjs`) registers `/tag` with `manage show` (autocomplete + ephemeral
reply), `manage add` and `list`, and answers `autocomplete.create` from its tag map. Tests for all of this:
`tests/app-commands-ext.test.ts`.
