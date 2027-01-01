// Nexus example bot: buttons, select menu, modal and slash commands (subcommands, autocomplete, ephemeral reply).
// Run: NEXUS_BOT_TOKEN=<token> node tools/example-bot.mjs [--demo general]
// --demo <channelId> makes the bot post a message with a button, a select menu and a
// modal button, so you can click them in the app.
// No packages needed (Node 18+).

const BASE = process.env.NEXUS_URL ?? "http://127.0.0.1:3002";
const TOKEN = process.env.NEXUS_BOT_TOKEN ?? "nexus-bot-aria-token-1";
const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) console.error(`${method} ${path} -> ${res.status}`, data.error ?? "");
  return { ok: res.ok, status: res.status, data };
}

// The parts the bot puts on its message. Keep the same custom_id when you update it.
const PARTS = [
  { type: "button", custom_id: "ping", label: "Ping", style: "primary" },
  {
    type: "select",
    custom_id: "pick",
    placeholder: "Pick a color",
    options: [
      { label: "Red", value: "red" },
      { label: "Blue", value: "blue" },
    ],
  },
  { type: "button", custom_id: "feedback", label: "Give feedback", style: "success" },
];

const me = await api("GET", "/api/bot/me");
if (!me.ok) process.exit(1);
console.log(`Bot online as ${me.data.bot.name} (${me.data.bot.id})`);

// Register two slash commands for the server (change GUILD to your server id, or remove
// guildId from the body to make the command global). Members see them in the "/" picker.
const GUILD = process.env.NEXUS_GUILD ?? "g-nexus";
const echo = await api("POST", "/api/app-commands", {
  name: "echo",
  description: "Repeat your words",
  guildId: GUILD,
  options: [{ name: "text", description: "What to repeat", type: "string", required: true }],
});
const roll = await api("POST", "/api/app-commands", {
  name: "roll",
  description: "Roll a dice",
  guildId: GUILD,
  options: [{ name: "sides", description: "How many sides", type: "integer", required: false, choices: ["6", "20"] }],
});
if (echo.ok && roll.ok) console.log(`Slash commands ready in ${GUILD}: /echo <text>, /roll [sides] (type / in the composer)`);

// /tag manage show <name>  -> autocomplete from this map, answered in private (ephemeral)
// /tag manage add <name> <text> -> save a tag; /tag list -> list tags
const TAGS = new Map([
  ["alpha", "The first tag"],
  ["beta", "The second tag"],
  ["rules", "Be kind and have fun"],
]);
const tag = await api("POST", "/api/app-commands", {
  name: "tag",
  description: "Tags for the server",
  guildId: GUILD,
  options: [
    {
      type: "subcommand_group",
      name: "manage",
      description: "Show or add a tag",
      options: [
        {
          type: "subcommand",
          name: "show",
          description: "Show one tag (private reply)",
          options: [{ name: "name", description: "Tag name", type: "string", required: true, autocomplete: true }],
        },
        {
          type: "subcommand",
          name: "add",
          description: "Add a tag",
          options: [
            { name: "name", description: "Tag name", type: "string", required: true },
            { name: "text", description: "Tag text", type: "string", required: true },
          ],
        },
      ],
    },
    { type: "subcommand", name: "list", description: "List all tag names", options: [] },
  ],
});
if (tag.ok) console.log(`Slash commands ready in ${GUILD}: /tag manage show|add <name> [text], /tag list`);

const demoIdx = process.argv.indexOf("--demo");
if (demoIdx > 0) {
  const channelId = process.argv[demoIdx + 1] ?? "general";
  const sent = await api("POST", "/api/messages", {
    channelId,
    text: "Try the controls below.",
    components: PARTS,
  });
  if (sent.ok) console.log(`Demo message sent in ${channelId}: ${sent.data.message.id}`);
}

async function answer(interaction, body) {
  const res = await api("POST", `/api/interactions/${interaction.id}/callback`, body);
  if (res.ok) console.log(`answered ${interaction.custom_id} with ${body.type}`);
}

// Autocomplete: the app asks for choices for one argument; answer with POST /api/autocomplete/<id>/callback.
async function onAutocomplete(req) {
  const q = String(req.query ?? "").toLowerCase();
  const choices = [...TAGS.keys()].filter((k) => k.includes(q)).map((k) => ({ name: k, value: k }));
  await api("POST", `/api/autocomplete/${req.id}/callback`, { choices });
}

async function onInteraction(it) {
  if (it.type === "command") {
    // A member ran one of the slash commands above. it.subcommand holds the subcommand path, it.options the arguments.
    if (it.command_name === "echo") {
      await answer(it, { type: "reply", text: `Echo: ${it.options?.text ?? ""}` });
    } else if (it.command_name === "roll") {
      const sides = Number(it.options?.sides ?? 6);
      await answer(it, { type: "reply", text: `Rolled a d${sides}: ${1 + Math.floor(Math.random() * sides)}` });
    } else if (it.command_name === "tag") {
      if (it.subcommand === "manage show") {
        const name = String(it.options?.name ?? "").toLowerCase();
        const text = TAGS.get(name);
        // ephemeral: true -> only the member who ran the command sees this reply
        await answer(it, { type: "reply", ephemeral: true, text: text ? `#${name}: ${text}` : `No tag named "${name}".` });
      } else if (it.subcommand === "manage add") {
        const name = String(it.options?.name ?? "").toLowerCase();
        TAGS.set(name, String(it.options?.text ?? ""));
        await answer(it, { type: "reply", text: `Tag saved: #${name}` });
      } else if (it.subcommand === "list") {
        await answer(it, { type: "reply", text: `Tags: ${[...TAGS.keys()].map((k) => `#${k}`).join(", ") || "(none)"}` });
      }
    }
    return;
  }
  if (it.type === "modal_submit") {
    // The user filled in the form that the bot asked for with a modal answer.
    if (it.custom_id === "feedback_submit") {
      await answer(it, { type: "reply", text: `Thanks for the feedback: ${it.values?.answer ?? "(empty)"}` });
    }
    return;
  }
  if (it.custom_id === "ping") {
    // Update the bot's own message: new text and new parts.
    await answer(it, {
      type: "update",
      text: `Pong! <@${it.user_id}> clicked at ${new Date(it.created_at).toLocaleTimeString()}`,
      components: PARTS,
    });
  } else if (it.custom_id === "pick") {
    // Reply with a normal message in the same channel.
    await answer(it, { type: "reply", text: `You picked ${it.values?.value ?? "nothing"}.` });
  } else if (it.custom_id === "feedback") {
    // Ask the user who clicked for a form. The app opens a dialog for them.
    await answer(it, {
      type: "modal",
      title: "Send feedback",
      custom_id: "feedback_submit",
      inputs: [{ custom_id: "answer", label: "What do you think?", placeholder: "Type here", required: true }],
    });
  }
}

// Live event stream: event: nexus, data: {"type":"interaction.create",...}
const res = await fetch(`${BASE}/api/events`, { headers: { Authorization: `Bearer ${TOKEN}`, Accept: "text/event-stream" } });
const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
let buf = "";
for (;;) {
  const { value, done } = await reader.read();
  if (done) break;
  buf += value;
  let i;
  while ((i = buf.indexOf("\n\n")) >= 0) {
    const frame = buf.slice(0, i);
    buf = buf.slice(i + 2);
    const event = /^event: (.+)$/m.exec(frame)?.[1];
    const dataLine = /^data: (.+)$/m.exec(frame)?.[1];
    if (event !== "nexus" || !dataLine) continue;
    const ev = JSON.parse(dataLine);
    if (ev.type === "interaction.create") {
      onInteraction(ev.data).catch((e) => console.error("interaction failed", e));
    } else if (ev.type === "autocomplete.create") {
      onAutocomplete(ev.data).catch((e) => console.error("autocomplete failed", e));
    }
  }
}
