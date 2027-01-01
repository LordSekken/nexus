import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";
import { resetVoice } from "@/lib/voice";

import { POST as guildPOST } from "@/app/api/guilds/route";
import { POST as channelPOST } from "@/app/api/channels/route";
import { GET as voiceGET, POST as voicePOST } from "@/app/api/voice/route";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(handler: Handler, path: string, options: { method?: string; body?: unknown; user?: string; params?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data } as { status: number; data: any };
}

async function setup() {
  const g = await call(guildPOST as unknown as Handler, "/api/guilds", { body: { name: "Stage Test", template: "blank" }, user: "me" });
  const guildId = g.data.guild.id as string;
  getStore().roles.find((r) => r.id === guildId)!.memberIds.push("kai", "mira");
  const stage = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId, name: "Town Hall", type: "stage", topic: "Q&A" }, user: "me" });
  const voice = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId, name: "Lounge", type: "voice" }, user: "me" });
  const text = await call(channelPOST as unknown as Handler, "/api/channels", { body: { guildId, name: "chat", type: "text" }, user: "me" });
  expect(stage.status).toBe(201);
  return { guildId, stageId: stage.data.channel.id as string, voiceId: voice.data.channel.id as string, textId: text.data.channel.id as string };
}

const voice = (body: Record<string, unknown>, user: string) => call(voicePOST as unknown as Handler, "/api/voice", { body, user });

describe("Batch 14: stage channels", () => {
  beforeEach(() => {
    resetStore();
    resetVoice();
  });

  it("creates a stage channel; the first joiner speaks, later joiners are the audience", async () => {
    const { stageId } = await setup();
    const meIn = await voice({ action: "join", channelId: stageId }, "me");
    expect(meIn.status).toBe(200);
    expect(meIn.data.participants).toHaveLength(1);
    expect(meIn.data.participants[0]).toMatchObject({ userId: "me", role: "speaker", handRaised: false });

    const kaiIn = await voice({ action: "join", channelId: stageId }, "kai");
    expect(kaiIn.status).toBe(200);
    const kai = kaiIn.data.participants.find((p: { userId: string }) => p.userId === "kai");
    expect(kai).toMatchObject({ role: "audience", handRaised: false });

    // the room state from GET shows both with their roles
    const state = await call(voiceGET as unknown as Handler, "/api/voice", { method: "GET", user: "kai" });
    expect(state.data.voice[stageId].map((p: { userId: string; role: string }) => `${p.userId}:${p.role}`)).toEqual(["me:speaker", "kai:audience"]);
  });

  it("raise hand -> speaker invites -> speaker -> step down or moderator moves down", async () => {
    const { stageId } = await setup();
    await voice({ action: "join", channelId: stageId }, "me");
    await voice({ action: "join", channelId: stageId }, "kai");
    await voice({ action: "join", channelId: stageId }, "mira");

    // speakers cannot raise a hand
    const speakerHand = await voice({ action: "raiseHand", raised: true }, "me");
    expect(speakerHand.status).toBe(400);

    const raised = await voice({ action: "raiseHand", raised: true }, "kai");
    expect(raised.status).toBe(200);
    expect(raised.data.me).toMatchObject({ role: "audience", handRaised: true });

    // another audience member cannot invite kai
    const denied = await voice({ action: "approveSpeaker", channelId: stageId, userId: "kai" }, "mira");
    expect(denied.status).toBe(403);

    // the speaker invites kai up
    const approved = await voice({ action: "approveSpeaker", channelId: stageId, userId: "kai" }, "me");
    expect(approved.status).toBe(200);
    expect(approved.data.member).toMatchObject({ userId: "kai", role: "speaker", handRaised: false });

    // kai steps down
    const down = await voice({ action: "moveToAudience", channelId: stageId, userId: "kai" }, "kai");
    expect(down.status).toBe(200);
    expect(down.data.member).toMatchObject({ userId: "kai", role: "audience" });

    // kai is a plain member: he cannot move the speaker (me) down
    const kaiDemote = await voice({ action: "moveToAudience", channelId: stageId, userId: "me" }, "kai");
    expect(kaiDemote.status).toBe(403);

    // a moderator (Manage Channels, e.g. the server owner) can move the speaker down; then mira joins the stage
    const g = setupGuildId();
    const s = getStore();
    const role = s.roles.find((r) => r.id === g)!;
    // give mira MANAGE_CHANNELS through a new role
    const modRole = { id: "role-stage-mod", guildId: g, name: "Stage Mods", color: "#f00", permissions: ["MANAGE_CHANNELS"], memberIds: ["mira"], position: 1 };
    s.roles.push(modRole as never);
    role.memberIds = role.memberIds.filter((id) => id !== "mira");
    const demoteMe = await voice({ action: "moveToAudience", channelId: stageId, userId: "me" }, "mira");
    expect(demoteMe.status).toBe(200);
    expect(demoteMe.data.member).toMatchObject({ userId: "me", role: "audience" });

    // with no speakers left, the stage still accepts a hand raise; mira (moderator) can invite kai while in audience
    await voice({ action: "raiseHand", raised: true }, "kai");
    const modApprove = await voice({ action: "approveSpeaker", channelId: stageId, userId: "kai" }, "mira");
    expect(modApprove.status).toBe(200);
    expect(modApprove.data.member).toMatchObject({ userId: "kai", role: "speaker" });
  });

  it("voice channels give everyone the speaker role, and text channels cannot be joined", async () => {
    const { voiceId, textId, stageId } = await setup();
    const v1 = await voice({ action: "join", channelId: voiceId }, "me");
    const v2 = await voice({ action: "join", channelId: voiceId }, "kai");
    expect(v2.status).toBe(200);
    expect(v2.data.participants.every((p: { role: string }) => p.role === "speaker")).toBe(true);

    const bad = await voice({ action: "join", channelId: textId }, "me");
    expect(bad.status).toBe(400);

    // stage actions on a voice channel fail cleanly
    const notStage = await voice({ action: "raiseHand", raised: true }, "me");
    expect(notStage.status).toBe(400);
    const approveWrong = await voice({ action: "approveSpeaker", channelId: voiceId, userId: "kai" }, "me");
    expect(approveWrong.status).toBe(400);
    const missing = await voice({ action: "approveSpeaker", channelId: stageId }, "me");
    expect(missing.status).toBe(400);
    expect(v1.status).toBe(200);
  });
});

function setupGuildId(): string {
  return getStore().guilds.find((g) => g.name === "Stage Test")!.id;
}
