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
    expect(meIn.data.participants[0]).toMatchObject({ userId: "me", role: "speaker", handRaised: false, muted: false });

    const kaiIn = await voice({ action: "join", channelId: stageId }, "kai");
    expect(kaiIn.status).toBe(200);
    const kai = kaiIn.data.participants.find((p: { userId: string }) => p.userId === "kai");
    expect(kai).toMatchObject({ role: "audience", handRaised: false, muted: true });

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
    const modRole = { id: "role-stage-mod", guildId: g, name: "Stage Mods", color: "#f00", permissions: ["MOVE_MEMBERS"], memberIds: ["mira"], position: 1 };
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

  it("listen-only: the audience stays muted on the server until invited; request-to-speak queue with approve and deny", async () => {
    const { guildId, stageId } = await setup();
    await voice({ action: "join", channelId: stageId }, "me");
    const kaiIn = await voice({ action: "join", channelId: stageId }, "kai");
    const kaiP = kaiIn.data.participants.find((p: { userId: string }) => p.userId === "kai");
    expect(kaiP).toMatchObject({ role: "audience", muted: true });
    await voice({ action: "join", channelId: stageId }, "mira");

    // a listener cannot turn on the microphone, camera or screen share
    const unmute = await voice({ action: "state", muted: false }, "kai");
    expect(unmute.status).toBe(403);
    expect(unmute.data.error).toContain("audience");
    const cam = await voice({ action: "state", camera: true }, "kai");
    expect(cam.status).toBe(403);
    const scr = await voice({ action: "state", screen: true }, "kai");
    expect(scr.status).toBe(403);
    // server state still shows kai muted
    const st = await call(voiceGET, "/api/voice", { method: "GET", user: "kai" });
    expect(st.data.voice[stageId].find((p: { userId: string }) => p.userId === "kai").muted).toBe(true);

    // request-to-speak queue: hands go in the order they were raised
    const hand1 = await voice({ action: "raiseHand", raised: true }, "kai");
    expect(hand1.status).toBe(200);
    expect(hand1.data.me.handRaised).toBe(true);
    expect(typeof hand1.data.me.requestedAt).toBe("string");
    await new Promise((r) => setTimeout(r, 8));
    await voice({ action: "raiseHand", raised: true }, "mira");
    const { stageSpeakerQueue } = await import("@/lib/voice");
    expect(stageSpeakerQueue(stageId).map((p: { userId: string }) => p.userId)).toEqual(["kai", "mira"]);

    // another listener cannot approve or deny
    const kaiApprove = await voice({ action: "approveSpeaker", channelId: stageId, userId: "mira" }, "kai");
    expect(kaiApprove.status).toBe(403);
    const kaiDeny = await voice({ action: "denySpeaker", channelId: stageId, userId: "mira" }, "kai");
    expect(kaiDeny.status).toBe(403);

    // the speaker denies kai: the request leaves the queue and kai stays muted
    const denied = await voice({ action: "denySpeaker", channelId: stageId, userId: "kai" }, "me");
    expect(denied.status).toBe(200);
    expect(denied.data.member).toMatchObject({ userId: "kai", handRaised: false });
    expect(denied.data.queue.map((p: { userId: string }) => p.userId)).toEqual(["mira"]);
    expect((await voice({ action: "state", muted: false }, "kai")).status).toBe(403);
    const denyAgain = await voice({ action: "denySpeaker", channelId: stageId, userId: "kai" }, "me");
    expect(denyAgain.status).toBe(400);

    // the speaker invites mira: server turns the microphone on and mira may speak
    const approved = await voice({ action: "approveSpeaker", channelId: stageId, userId: "mira" }, "me");
    expect(approved.status).toBe(200);
    expect(approved.data.member).toMatchObject({ role: "speaker", muted: false, handRaised: false });
    const miraSpeak = await voice({ action: "state", muted: true }, "mira");
    expect(miraSpeak.status).toBe(200);
    const miraUnmute = await voice({ action: "state", muted: false }, "mira");
    expect(miraUnmute.status).toBe(200);
    expect(miraUnmute.data.me.muted).toBe(false);

    // back to the audience: muted again and blocked again
    const back = await voice({ action: "moveToAudience", channelId: stageId, userId: "mira" }, "me");
    expect(back.status).toBe(200);
    expect(back.data.member).toMatchObject({ role: "audience", muted: true });
    expect((await voice({ action: "state", muted: false }, "mira")).status).toBe(403);

    // a member with Move Members is allowed to unmute even while in the audience
    const s = getStore();
    s.roles.push({ id: "role-stage-mod2", guildId, name: "Stage Mods", color: "#f00", permissions: ["MOVE_MEMBERS"], memberIds: ["mira"], position: 1 } as never);
    const modUnmute = await voice({ action: "state", muted: false }, "mira");
    expect(modUnmute.status).toBe(200);
    expect(modUnmute.data.me.muted).toBe(false);
  });

});

function setupGuildId(): string {
  return getStore().guilds.find((g) => g.name === "Stage Test")!.id;
}
