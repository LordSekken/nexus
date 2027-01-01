import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";
import { listPendingAutocomplete } from "@/lib/autocomplete";

import { POST as registerPOST } from "@/app/api/app-commands/route";
import { POST as runPOST } from "@/app/api/app-commands/run/route";
import { GET as autoGET } from "@/app/api/app-commands/autocomplete/route";
import { POST as autoCallbackPOST } from "@/app/api/autocomplete/[id]/callback/route";
import { POST as callbackPOST } from "@/app/api/interactions/[id]/callback/route";
import { POST as botsPOST } from "@/app/api/bots/route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: NextRequest, ctx: any) => Promise<Response>;

const ARIA = "nexus-bot-aria-token-1";

async function call(handler: Handler, path: string, options: { method?: string; body?: unknown; user?: string; token?: string; params?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  if (options.token) headers["authorization"] = `Bearer ${options.token}`;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data } as { status: number; data: any };
}

const TAG = {
  name: "tag",
  description: "Tags for the server",
  guildId: "g-nexus",
  options: [
    {
      type: "subcommand_group",
      name: "manage",
      description: "Manage tags",
      options: [
        {
          type: "subcommand",
          name: "show",
          description: "Show one tag",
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
    {
      type: "subcommand",
      name: "list",
      description: "List all tags",
      options: [],
    },
  ],
};

const TOOLS = {
  name: "tools",
  description: "Arg type demo",
  guildId: "g-nexus",
  options: [
    { name: "member", description: "Who", type: "user", required: true },
    { name: "role", description: "Which role", type: "role", required: false },
    { name: "where", description: "Which channel", type: "channel", required: false },
    { name: "amount", description: "How much", type: "number", required: false },
    { name: "loud", description: "Shout", type: "boolean", required: false },
  ],
};

describe("Batch 15: bot commands - subcommands, real argument types, ephemeral replies, autocomplete callback", () => {
  beforeEach(() => {
    resetStore();
  });

  it("registers subcommand groups and subcommands and rejects bad definitions", async () => {
    const reg = await call(registerPOST, "/api/app-commands", { body: TAG, token: ARIA });
    expect(reg.status).toBe(201);
    expect(reg.data.command.options[0]).toMatchObject({ type: "subcommand_group", name: "manage" });
    expect(reg.data.command.options[0].options.map((s: { name: string }) => s.name)).toEqual(["show", "add"]);

    // mixing subcommands and plain arguments at the top level is refused
    const mixed = await call(registerPOST, "/api/app-commands", {
      body: { name: "bad", description: "bad", options: [{ type: "subcommand", name: "a", options: [] }, { type: "string", name: "b" }] },
      token: ARIA,
    });
    expect(mixed.status).toBe(400);
    expect(mixed.data.error).toContain("Cannot mix");
    // a group needs subcommands only
    const badGroup = await call(registerPOST, "/api/app-commands", {
      body: { name: "bad", description: "bad", options: [{ type: "subcommand_group", name: "g", options: [{ type: "string", name: "x" }] }] },
      token: ARIA,
    });
    expect(badGroup.status).toBe(400);
    // subcommands cannot be nested inside a subcommand
    const nested = await call(registerPOST, "/api/app-commands", {
      body: { name: "bad", description: "bad", options: [{ type: "subcommand", name: "s", options: [{ type: "subcommand", name: "t", options: [] }] }] },
      token: ARIA,
    });
    expect(nested.status).toBe(400);
    // autocomplete and choices cannot be combined; autocomplete only on text/number args
    const both = await call(registerPOST, "/api/app-commands", {
      body: { name: "bad", description: "bad", options: [{ name: "x", type: "string", autocomplete: true, choices: ["a"] }] },
      token: ARIA,
    });
    expect(both.status).toBe(400);
    const boolAuto = await call(registerPOST, "/api/app-commands", {
      body: { name: "bad", description: "bad", options: [{ name: "x", type: "boolean", autocomplete: true }] },
      token: ARIA,
    });
    expect(boolAuto.status).toBe(400);
    const boolChoices = await call(registerPOST, "/api/app-commands", {
      body: { name: "bad", description: "bad", options: [{ name: "x", type: "user", choices: ["a"] }] },
      token: ARIA,
    });
    expect(boolChoices.status).toBe(400);
    // argument types list includes the new types
    const types = await call(registerPOST, "/api/app-commands", { body: TOOLS, token: ARIA });
    expect(types.status).toBe(201);
    expect(types.data.command.options.map((o: { type: string }) => o.type)).toEqual(["user", "role", "channel", "number", "boolean"]);
  });

  it("runs subcommands (group and top level) and keeps the subcommand path on the interaction", async () => {
    await call(registerPOST, "/api/app-commands", { body: TAG, token: ARIA });

    const show = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", args: "manage show alpha" }, user: "me" });
    expect(show.status).toBe(201);
    expect(show.data.interaction).toMatchObject({ commandName: "tag", subcommand: "manage show", customId: "command:tag:manage:show" });
    expect(show.data.interaction.args).toEqual({ name: "alpha" });
    const stored = getStore().interactions.find((i) => i.id === show.data.interaction.id)!;
    expect(stored).toMatchObject({ subcommand: "manage show", customId: "command:tag:manage:show", values: { name: "alpha" } });

    // named argument style name:value works too, and quotes hold spaces
    const add = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", args: "manage add text:\"hello world\" name:greet" }, user: "me" });
    expect(add.status).toBe(201);
    expect(add.data.interaction.args).toEqual({ name: "greet", text: "hello world" });

    // top-level subcommand without arguments
    const list = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", args: "list" }, user: "me" });
    expect(list.status).toBe(201);
    expect(list.data.interaction).toMatchObject({ subcommand: "list", args: {} });

    // explicit subcommand field instead of tokens
    const viaField = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", subcommand: "manage show", args: "beta" }, user: "me" });
    expect(viaField.status).toBe(201);
    expect(viaField.data.interaction.args).toEqual({ name: "beta" });

    // errors
    const missing = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", args: "" }, user: "me" });
    expect(missing.status).toBe(400);
    expect(missing.data.error).toContain("Missing subcommand");
    expect(missing.data.error).toContain("/tag");
    const unknown = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", args: "nope" }, user: "me" });
    expect(unknown.status).toBe(400);
    expect(unknown.data.error).toContain("Unknown subcommand: nope");
    const unknownSecond = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", args: "manage nope" }, user: "me" });
    expect(unknownSecond.status).toBe(400);
    expect(unknownSecond.data.error).toContain("Unknown subcommand: manage nope");
    const missingArg = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", args: "manage show" }, user: "me" });
    expect(missingArg.status).toBe(400);
    expect(missingArg.data.error).toContain("Missing argument: name");
    expect(missingArg.data.error).toContain("/tag manage show <name>");
  });

  it("validates user, role, channel, number and boolean arguments with clear errors", async () => {
    await call(registerPOST, "/api/app-commands", { body: TOOLS, token: ARIA });

    // user by name, role by name, channel by name, number and boolean
    const ok = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tools", args: "kai Mod general 2.5 yes" }, user: "me" });
    expect(ok.status).toBe(201);
    expect(ok.data.interaction.args.member).toBe("kai");
    expect(typeof ok.data.interaction.args.role).toBe("string");
    expect(ok.data.interaction.args.where).toBe("general");
    expect(ok.data.interaction.args.amount).toBe("2.5");
    expect(ok.data.interaction.args.loud).toBe("true");

    // user by mention, boolean false, optional fields left out
    const mention = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tools", args: "member:<@kai> loud:no" }, user: "me" });
    expect(mention.status).toBe(201);
    expect(mention.data.interaction.args).toEqual({ member: "kai", loud: "false" });

    // unknown member / role / channel
    const badUser = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tools", args: "nobody" }, user: "me" });
    expect(badUser.status).toBe(400);
    expect(badUser.data.error).toBe('Argument member: user "nobody" was not found in this server');
    const badRole = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tools", args: "kai NoSuchRole" }, user: "me" });
    expect(badRole.status).toBe(400);
    expect(badRole.data.error).toBe('Argument role: role "NoSuchRole" was not found in this server');
    const badChannel = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tools", args: "kai Mod #nowhere" }, user: "me" });
    expect(badChannel.status).toBe(400);
    expect(badChannel.data.error).toBe('Argument where: channel "#nowhere" was not found in this server');
    const badNumber = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tools", args: "kai Mod general notanumber" }, user: "me" });
    expect(badNumber.status).toBe(400);
    expect(badNumber.data.error).toBe("Argument amount must be a number");
    const badBool = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tools", args: "kai Mod general 1 maybe" }, user: "me" });
    expect(badBool.status).toBe(400);
    expect(badBool.data.error).toBe("Argument loud must be true or false");
    // named style keeps the order free
    const named = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tools", args: "member:kai where:#general loud:false" }, user: "me" });
    expect(named.status).toBe(201);
    expect(named.data.interaction.args).toEqual({ member: "kai", where: "general", loud: "false" });
  });

  it("ephemeral replies are private: only the member who ran the command sees them", async () => {
    await call(registerPOST, "/api/app-commands", { body: TAG, token: ARIA });
    const run = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", args: "manage show alpha" }, user: "me" });
    const id = run.data.interaction.id as string;

    const reply = await call(callbackPOST, `/api/interactions/${id}/callback`, {
      body: { type: "reply", text: "alpha: only for you", ephemeral: true },
      token: ARIA,
      params: { id },
    });
    expect(reply.status).toBe(200);
    expect(reply.data.ephemeral).toBe(true);
    expect(reply.data.message).toMatchObject({ authorId: "aria", text: "alpha: only for you", ephemeralTo: "me" });

    // the message list shows it to me, not to kai
    const { GET: messagesGET } = await import("@/app/api/messages/route");
    const mine = await call(messagesGET as unknown as Handler, "/api/messages?channelId=general", { method: "GET", user: "me" });
    expect((mine.data.messages as Array<{ text: string; ephemeralTo?: string }>).some((m) => m.text === "alpha: only for you" && m.ephemeralTo === "me")).toBe(true);
    const kai = await call(messagesGET as unknown as Handler, "/api/messages?channelId=general", { method: "GET", user: "kai" });
    expect((kai.data.messages as Array<{ text: string }>).some((m) => m.text === "alpha: only for you")).toBe(false);

    // a normal reply is not ephemeral
    const run2 = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "tag", args: "list" }, user: "me" });
    const pub = await call(callbackPOST, `/api/interactions/${run2.data.interaction.id}/callback`, { body: { type: "reply", text: "public list" }, token: ARIA, params: { id: run2.data.interaction.id } });
    expect(pub.status).toBe(200);
    expect(pub.data.message.ephemeralTo).toBeUndefined();
    const kai2 = await call(messagesGET as unknown as Handler, "/api/messages?channelId=general", { method: "GET", user: "kai" });
    expect((kai2.data.messages as Array<{ text: string }>).some((m) => m.text === "public list")).toBe(true);
  });

  it("autocomplete: fixed choices filter as before; an autocomplete option asks the bot and waits for its callback", async () => {
    await call(registerPOST, "/api/app-commands", { body: TAG, token: ARIA });
    const fixed = await call(registerPOST, "/api/app-commands", {
      body: { name: "pick", description: "Pick", guildId: "g-nexus", options: [{ name: "color", type: "string", required: true, choices: ["red", "blue", "green"] }] },
      token: ARIA,
    });
    expect(fixed.status).toBe(201);
    const local = await call(autoGET, "/api/app-commands/autocomplete?name=pick&option=color&query=bl&guildId=g-nexus", { method: "GET", user: "me" });
    expect(local.data.choices).toEqual(["blue"]);

    // autocomplete option inside a subcommand group: GET waits, the bot answers with choices
    const pending = call(
      autoGET,
      "/api/app-commands/autocomplete?name=tag&option=name&query=al&subcommand=manage%20show&guildId=g-nexus&channelId=general",
      { method: "GET", user: "me" },
    );
    await new Promise((r) => setTimeout(r, 40));
    const waiting = listPendingAutocomplete();
    expect(waiting).toHaveLength(1);
    expect(waiting[0].botId).toBe("aria");

    // another bot cannot answer
    const otherBot = await call(botsPOST, "/api/bots", { body: { name: "OtherBot", guildId: "g-nexus" }, user: "me" });
    const wrong = await call(autoCallbackPOST, `/api/autocomplete/${waiting[0].id}/callback`, { body: { choices: ["nope"] }, token: otherBot.data.bot.token, params: { id: waiting[0].id } });
    expect(wrong.status).toBe(403);
    // a member cannot answer
    const asUser = await call(autoCallbackPOST, `/api/autocomplete/${waiting[0].id}/callback`, { body: { choices: ["nope"] }, user: "me", params: { id: waiting[0].id } });
    expect(asUser.status).toBe(401);
    // aria answers with { name, value } items
    const cb = await call(autoCallbackPOST, `/api/autocomplete/${waiting[0].id}/callback`, {
      body: { choices: [{ name: "alpha (the first)", value: "alpha" }, { name: "alpine", value: "alpine" }, { name: "ignored-empty", value: "" }] },
      token: ARIA,
      params: { id: waiting[0].id },
    });
    expect(cb.status).toBe(200);
    expect(cb.data).toMatchObject({ ok: true, count: 2 });
    const res = await pending;
    expect(res.status).toBe(200);
    expect(res.data.choices).toEqual(["alpha", "alpine"]);

    // wrong path / no autocomplete option -> []
    const wrongPath = await call(autoGET, "/api/app-commands/autocomplete?name=tag&option=name&subcommand=manage%20add&query=&guildId=g-nexus", { method: "GET", user: "me" });
    expect(wrongPath.data.choices).toEqual([]);
    const unknownId = await call(autoCallbackPOST, "/api/autocomplete/auto-nope/callback", { body: { choices: [] }, token: ARIA, params: { id: "auto-nope" } });
    expect(unknownId.status).toBe(404);

    // no answer from the bot in time -> empty list, request is dropped
    const oldTimeout = process.env.NEXUS_AUTOCOMPLETE_TIMEOUT_MS;
    process.env.NEXUS_AUTOCOMPLETE_TIMEOUT_MS = "60";
    try {
      const timedOut = await call(autoGET, "/api/app-commands/autocomplete?name=tag&option=name&query=&subcommand=manage%20show&guildId=g-nexus", { method: "GET", user: "me" });
      expect(timedOut.status).toBe(200);
      expect(timedOut.data.choices).toEqual([]);
      expect(listPendingAutocomplete()).toHaveLength(0);
    } finally {
      if (oldTimeout === undefined) delete process.env.NEXUS_AUTOCOMPLETE_TIMEOUT_MS;
      else process.env.NEXUS_AUTOCOMPLETE_TIMEOUT_MS = oldTimeout;
    }
  });
});
