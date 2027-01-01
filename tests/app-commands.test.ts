import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { GET as listGET, POST as registerPOST, DELETE as deleteDELETE } from "@/app/api/app-commands/route";
import { POST as runPOST } from "@/app/api/app-commands/run/route";
import { GET as autoGET } from "@/app/api/app-commands/autocomplete/route";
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

const POLL = {
  name: "poll",
  description: "Start a quick poll",
  guildId: "g-nexus",
  options: [
    { name: "theme", description: "Poll topic", type: "string", required: true, choices: ["sports", "music", "space"] },
    { name: "count", description: "How many options", type: "integer", required: false },
  ],
};

describe("Batch 14: bot app (slash) commands", () => {
  beforeEach(() => {
    resetStore();
  });

  it("a bot registers, replaces and deletes a slash command; only bot tokens can register", async () => {
    // no bot token
    const anon = await call(registerPOST, "/api/app-commands", { body: POLL });
    expect(anon.status).toBe(401);
    // a human user cannot register app commands
    const human = await call(registerPOST, "/api/app-commands", { body: POLL, user: "me" });
    expect(human.status).toBe(401);

    const reg = await call(registerPOST, "/api/app-commands", { body: POLL, token: ARIA });
    expect(reg.status).toBe(201);
    expect(reg.data.command).toMatchObject({ name: "poll", botId: "aria", guildId: "g-nexus", botName: "Aria" });
    expect(reg.data.command.options).toHaveLength(2);
    expect(reg.data.command.options[0]).toMatchObject({ name: "theme", type: "string", required: true, choices: ["sports", "music", "space"] });

    // bad input
    const badName = await call(registerPOST, "/api/app-commands", { body: { ...POLL, name: "Bad Name!" }, token: ARIA });
    expect(badName.status).toBe(400);
    const noDesc = await call(registerPOST, "/api/app-commands", { body: { ...POLL, description: "" }, token: ARIA });
    expect(noDesc.status).toBe(400);
    const badType = await call(registerPOST, "/api/app-commands", { body: { ...POLL, options: [{ name: "x", type: "file" }] }, token: ARIA });
    expect(badType.status).toBe(400);
    const dupOpt = await call(registerPOST, "/api/app-commands", { body: { ...POLL, options: [{ name: "x", type: "string" }, { name: "x", type: "string" }] }, token: ARIA });
    expect(dupOpt.status).toBe(400);

    // registering again replaces the same command (no duplicate)
    const again = await call(registerPOST, "/api/app-commands", { body: { ...POLL, description: "Start a poll now" }, token: ARIA });
    expect(again.status).toBe(201);
    expect(getStore().appCommands.filter((c) => c.name === "poll")).toHaveLength(1);

    const list = await call(listGET, "/api/app-commands?guildId=g-nexus", { method: "GET", user: "me" });
    expect(list.data.commands.filter((c: { name: string }) => c.name === "poll")).toHaveLength(1);
    expect(list.data.commands.find((c: { name: string }) => c.name === "poll").description).toBe("Start a poll now");
    // a different server does not get g-nexus commands
    const other = await call(listGET, "/api/app-commands?guildId=other-guild", { method: "GET", user: "me" });
    expect(other.data.commands.some((c: { name: string }) => c.name === "poll")).toBe(false);

    const del = await call(deleteDELETE, "/api/app-commands?name=poll&guildId=g-nexus", { method: "DELETE", token: ARIA });
    expect(del.status).toBe(200);
    expect(getStore().appCommands.some((c) => c.name === "poll")).toBe(false);
    const delAgain = await call(deleteDELETE, "/api/app-commands?name=poll&guildId=g-nexus", { method: "DELETE", token: ARIA });
    expect(delAgain.status).toBe(404);
  });

  it("runs a command with parsed arguments, validates them, and creates a command interaction", async () => {
    await call(registerPOST, "/api/app-commands", { body: POLL, token: ARIA });

    const ok = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "poll", args: "sports" }, user: "me" });
    expect(ok.status).toBe(201);
    expect(ok.data.interaction).toMatchObject({ type: "command", customId: "command:poll", commandName: "poll", botId: "aria", channelId: "general", userId: "me" });
    expect(ok.data.interaction.args).toEqual({ theme: "sports" });
    expect(ok.data.command.options).toHaveLength(2);

    const stored = getStore().interactions.find((i) => i.id === ok.data.interaction.id)!;
    expect(stored).toMatchObject({ type: "command", botId: "aria", customId: "command:poll", messageId: "", values: { theme: "sports" } });

    // quoted value, optional integer, and trimming
    const two = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "poll", args: "\"space\" 4" }, user: "me" });
    expect(two.status).toBe(201);
    expect(two.data.interaction.args).toEqual({ theme: "space", count: "4" });

    // leading slash in the name is accepted
    const slash = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "/poll", args: "music" }, user: "kai" });
    expect(slash.status).toBe(201);

    const missing = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "poll", args: "" }, user: "me" });
    expect(missing.status).toBe(400);
    expect(missing.data.error).toContain("Missing argument: theme");
    const badChoice = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "poll", args: "cooking" }, user: "me" });
    expect(badChoice.status).toBe(400);
    expect(badChoice.data.error).toContain("one of");
    const badNumber = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "poll", args: "sports abc" }, user: "me" });
    expect(badNumber.status).toBe(400);
    const unknown = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "nope", args: "" }, user: "me" });
    expect(unknown.status).toBe(404);
    const noChannel = await call(runPOST, "/api/app-commands/run", { body: { name: "poll" }, user: "me" });
    expect(noChannel.status).toBe(400);
  });

  it("the bot answers the command interaction with the same callback flow as buttons; other bots and members are refused", async () => {
    await call(registerPOST, "/api/app-commands", { body: POLL, token: ARIA });
    const run = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "poll", args: "music 2" }, user: "me" });
    const id = run.data.interaction.id as string;

    // a member cannot call the bot callback
    const asUser = await call(callbackPOST, `/api/interactions/${id}/callback`, { body: { type: "reply", text: "hi" }, user: "me", params: { id } });
    expect(asUser.status).toBe(401);

    // another bot cannot answer Aria's interaction
    const otherBot = await call(botsPOST, "/api/bots", { body: { name: "OtherBot", guildId: "g-nexus" }, user: "me" });
    const otherToken = otherBot.data.bot.token as string;
    const wrongBot = await call(callbackPOST, `/api/interactions/${id}/callback`, { body: { type: "reply", text: "hi" }, token: otherToken, params: { id } });
    expect(wrongBot.status).toBe(403);

    // update is refused for command interactions (there is no message to edit)
    const update = await call(callbackPOST, `/api/interactions/${id}/callback`, { body: { type: "update", text: "x" }, token: ARIA, params: { id } });
    expect(update.status).toBe(400);

    // the owning bot replies in the channel; the reply is a normal bot message
    const reply = await call(callbackPOST, `/api/interactions/${id}/callback`, { body: { type: "reply", text: "Poll: music — pick 2 options" }, token: ARIA, params: { id } });
    expect(reply.status).toBe(200);
    expect(reply.data.message).toMatchObject({ channelId: "general", authorId: "aria", text: "Poll: music — pick 2 options" });
    expect(getStore().interactions.find((i) => i.id === id)!.answered).toBe(true);

    // empty reply is refused
    const run2 = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "poll", args: "sports" }, user: "me" });
    const empty = await call(callbackPOST, `/api/interactions/${run2.data.interaction.id}/callback`, { body: { type: "reply", text: "  " }, token: ARIA, params: { id: run2.data.interaction.id } });
    expect(empty.status).toBe(400);
  });

  it("autocomplete returns matching choices, and global commands work in every server", async () => {
    await call(registerPOST, "/api/app-commands", { body: POLL, token: ARIA });
    const a1 = await call(autoGET, "/api/app-commands/autocomplete?name=poll&option=theme&query=sp&guildId=g-nexus", { method: "GET", user: "me" });
    expect(a1.data.choices).toEqual(["sports", "space"]);
    const a2 = await call(autoGET, "/api/app-commands/autocomplete?name=poll&option=theme&query=&guildId=g-nexus", { method: "GET", user: "me" });
    expect(a2.data.choices).toEqual(["sports", "music", "space"]);
    const a3 = await call(autoGET, "/api/app-commands/autocomplete?name=poll&option=count&query=1&guildId=g-nexus", { method: "GET", user: "me" });
    expect(a3.data.choices).toEqual([]);
    const a4 = await call(autoGET, "/api/app-commands/autocomplete?name=poll", { method: "GET", user: "me" });
    expect(a4.status).toBe(400);

    // a global command (no guildId) is offered in every server
    const global = await call(registerPOST, "/api/app-commands", { body: { name: "ping", description: "Check the bot", options: [] }, token: ARIA });
    expect(global.status).toBe(201);
    expect(getStore().appCommands.find((c) => c.name === "ping")!.guildId).toBeNull();
    const listOther = await call(listGET, "/api/app-commands?guildId=some-other-guild", { method: "GET", user: "me" });
    expect(listOther.data.commands.some((c: { name: string }) => c.name === "ping")).toBe(true);
    const runGlobal = await call(runPOST, "/api/app-commands/run", { body: { channelId: "general", name: "ping" }, user: "me" });
    expect(runGlobal.status).toBe(201);
    expect(runGlobal.data.interaction.args).toEqual({});
  });
});
