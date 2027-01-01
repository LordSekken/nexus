import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { POST as messagesPOST } from "@/app/api/messages/route";
import { POST as reactPOST } from "@/app/api/messages/react/route";
import { GET as automodGET, PUT as automodPUT } from "@/app/api/guilds/[id]/automod/route";
import { GET as timeoutsGET, POST as timeoutsPOST, DELETE as timeoutsDELETE } from "@/app/api/guilds/[id]/timeouts/route";
import { PATCH as guildPATCH } from "@/app/api/guilds/[id]/route";
import { GET as discoverGET } from "@/app/api/discover/route";
import { POST as discoverJoinPOST } from "@/app/api/discover/[id]/join/route";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(
  handler: Handler,
  path: string,
  options: { method?: string; body?: unknown; user?: string; params?: Record<string, string> } = {},
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) });
  const data = await res.json();
  return { status: res.status, data };
}

const send = (user: string, text: string, channelId = "general") =>
  call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId, text }, user });

describe("AutoMod and timeouts", () => {
  beforeEach(() => {
    resetStore();
  });

  it("ships AutoMod off by default, so normal messages pass", async () => {
    const res = await send("juno", "badword is allowed while AutoMod is off");
    expect(res.status).toBe(201);
  });

  it("only lets Manage Server read and change AutoMod", async () => {
    const denied = await call(automodPUT as unknown as Handler, "/api/guilds/g-nexus/automod", {
      method: "PUT",
      params: { id: "g-nexus" },
      body: { enabled: true },
      user: "juno",
    });
    expect(denied.status).toBe(403);
    const modDenied = await call(automodPUT as unknown as Handler, "/api/guilds/g-nexus/automod", {
      method: "PUT",
      params: { id: "g-nexus" },
      body: { enabled: true },
      user: "mira",
    });
    expect(modDenied.status).toBe(403);
    const ok = await call(automodPUT as unknown as Handler, "/api/guilds/g-nexus/automod", {
      method: "PUT",
      params: { id: "g-nexus" },
      body: { enabled: true, blockedWords: ["BadWord", "  spamlink  ", ""], inviteLinks: true, mentionLimit: 2, spamLimit: 0 },
      user: "me",
    });
    expect(ok.status).toBe(200);
    expect(ok.data.automod.enabled).toBe(true);
    expect(ok.data.automod.blockedWords).toEqual(["badword", "spamlink"]);
    const got = await call(automodGET as unknown as Handler, "/api/guilds/g-nexus/automod", {
      method: "GET",
      params: { id: "g-nexus" },
      user: "me",
    });
    expect(got.data.automod.inviteLinks).toBe(true);
    expect(getStore().auditLog.some((a) => a.action === "AUTOMOD_UPDATE" && a.guildId === "g-nexus")).toBe(true);
  });

  it("blocks bad words, invite links and too many mentions", async () => {
    await call(automodPUT as unknown as Handler, "/api/guilds/g-nexus/automod", {
      method: "PUT",
      params: { id: "g-nexus" },
      body: { enabled: true, blockedWords: ["badword"], inviteLinks: true, mentionLimit: 1 },
      user: "me",
    });
    const word = await send("juno", "this has a BadWord inside");
    expect(word.status).toBe(403);
    expect(word.data.error).toMatch(/blocked word/i);
    const link = await send("juno", "join https://discord.gg/abc123");
    expect(link.status).toBe(403);
    expect(link.data.error).toMatch(/invite links/i);
    const local = await send("juno", "http://localhost:3002/invite/nexus");
    expect(local.status).toBe(403);
    const mentions = await send("juno", "hey <@kai> and <@mira> look");
    expect(mentions.status).toBe(403);
    expect(mentions.data.error).toMatch(/too many mentions/i);
    const oneMention = await send("juno", "hey <@kai> look");
    expect(oneMention.status).toBe(201);
    const clean = await send("juno", "just a normal line");
    expect(clean.status).toBe(201);
  });

  it("blocks flooding in the spam window", async () => {
    await call(automodPUT as unknown as Handler, "/api/guilds/g-nexus/automod", {
      method: "PUT",
      params: { id: "g-nexus" },
      body: { enabled: true, spamLimit: 2, spamWindowSec: 30 },
      user: "me",
    });
    expect((await send("juno", "spam one")).status).toBe(201);
    expect((await send("juno", "spam two")).status).toBe(201);
    const third = await send("juno", "spam three");
    expect(third.status).toBe(429);
    expect(third.data.error).toMatch(/too fast/i);
    // another member is not affected by juno's messages
    expect((await send("theo", "spam three")).status).toBe(201);
    // validation
    const bad = await call(automodPUT as unknown as Handler, "/api/guilds/g-nexus/automod", {
      method: "PUT",
      params: { id: "g-nexus" },
      body: { spamWindowSec: 0 },
      user: "me",
    });
    expect(bad.status).toBe(400);
  });

  it("moderators can time out a member; timed-out members cannot post or react", async () => {
    const denied = await call(timeoutsPOST as unknown as Handler, "/api/guilds/g-nexus/timeouts", {
      params: { id: "g-nexus" },
      body: { memberId: "juno", minutes: 5, reason: "cool off" },
      user: "juno",
    });
    expect(denied.status).toBe(403);

    const set = await call(timeoutsPOST as unknown as Handler, "/api/guilds/g-nexus/timeouts", {
      params: { id: "g-nexus" },
      body: { memberId: "juno", minutes: 5, reason: "cool off" },
      user: "mira",
    });
    expect(set.status).toBe(201);
    expect(set.data.timeout.memberId).toBe("juno");
    expect(set.data.timeout.by).toBe("mira");

    const msg = await send("juno", "can I talk?");
    expect(msg.status).toBe(403);
    expect(msg.data.error).toMatch(/timed out/i);

    const react = await call(reactPOST as unknown as Handler, "/api/messages/react", {
      body: { messageId: getStore().messages.find((m) => m.channelId === "general")!.id, emoji: "👍" },
      user: "juno",
    });
    expect(react.status).toBe(403);

    const list = await call(timeoutsGET as unknown as Handler, "/api/guilds/g-nexus/timeouts", {
      method: "GET",
      params: { id: "g-nexus" },
      user: "mira",
    });
    expect(list.status).toBe(200);
    expect(list.data.timeouts.map((t: { memberId: string }) => t.memberId)).toEqual(["juno"]);

    const boot = await call(
      (await import("@/app/api/bootstrap/route")).GET as unknown as Handler,
      "/api/bootstrap",
      { method: "GET", user: "me" },
    );
    expect(boot.data.timeouts.some((t: { memberId: string }) => t.memberId === "juno")).toBe(true);
    expect(getStore().auditLog.some((a) => a.action === "TIMEOUT_MEMBER" && a.target === "Juno")).toBe(true);
    expect((await send("theo", "theo is fine")).status).toBe(201);

    const cleared = await call(timeoutsDELETE as unknown as Handler, "/api/guilds/g-nexus/timeouts?memberId=juno", {
      method: "DELETE",
      params: { id: "g-nexus" },
      user: "mira",
    });
    expect(cleared.status).toBe(200);
    expect((await send("juno", "I am back")).status).toBe(201);
  });

  it("protects the owner, admins and validates minutes", async () => {
    const owner = await call(timeoutsPOST as unknown as Handler, "/api/guilds/g-nexus/timeouts", {
      params: { id: "g-nexus" },
      body: { memberId: "me", minutes: 5 },
      user: "mira",
    });
    expect(owner.status).toBe(403);
    const admin = await call(timeoutsPOST as unknown as Handler, "/api/guilds/g-nexus/timeouts", {
      params: { id: "g-nexus" },
      body: { memberId: "kai", minutes: 5 },
      user: "mira",
    });
    expect(admin.status).toBe(403);
    const bad = await call(timeoutsPOST as unknown as Handler, "/api/guilds/g-nexus/timeouts", {
      params: { id: "g-nexus" },
      body: { memberId: "juno", minutes: 99999 },
      user: "mira",
    });
    expect(bad.status).toBe(400);
    const self = await call(timeoutsPOST as unknown as Handler, "/api/guilds/g-nexus/timeouts", {
      params: { id: "g-nexus" },
      body: { memberId: "mira", minutes: 5 },
      user: "mira",
    });
    expect(self.status).toBe(400);
    // an active timeout expires on its own (until in the past is ignored)
    getStore().timeouts.push({ guildId: "g-nexus", memberId: "juno", until: new Date(Date.now() - 1000).toISOString(), by: "mira", reason: "old" });
    expect((await send("juno", "expired timeout does not block")).status).toBe(201);
  });
});

describe("Server Discovery", () => {
  beforeEach(() => {
    resetStore();
  });

  it("lists only discoverable servers and supports search and tags", async () => {
    const before = await call(discoverGET as unknown as Handler, "/api/discover", { method: "GET", user: "theo" });
    expect(before.status).toBe(200);
    expect(before.data.guilds).toEqual([]);

    const denied = await call(guildPATCH as unknown as Handler, "/api/guilds/g-drift", {
      method: "PATCH",
      params: { id: "g-drift" },
      body: { discoverable: true },
      user: "theo",
    });
    expect(denied.status).toBe(403);

    const listed = await call(guildPATCH as unknown as Handler, "/api/guilds/g-drift", {
      method: "PATCH",
      params: { id: "g-drift" },
      body: { discoverable: true, tags: ["Gaming", "racing", "gaming", ""] },
      user: "kai",
    });
    expect(listed.status).toBe(200);
    expect(listed.data.guild.discoverable).toBe(true);
    expect(listed.data.guild.tags).toEqual(["gaming", "racing"]);

    const all = await call(discoverGET as unknown as Handler, "/api/discover", { method: "GET", user: "theo" });
    expect(all.data.guilds).toHaveLength(1);
    expect(all.data.guilds[0].id).toBe("g-drift");
    expect(all.data.guilds[0].joined).toBe(false);
    expect(all.data.guilds[0].memberCount).toBe(4);
    expect(all.data.tags).toEqual(["gaming", "racing"]);

    const q = await call(discoverGET as unknown as Handler, "/api/discover?q=drift", { method: "GET", user: "theo" });
    expect(q.data.guilds).toHaveLength(1);
    const miss = await call(discoverGET as unknown as Handler, "/api/discover?q=nothing", { method: "GET", user: "theo" });
    expect(miss.data.guilds).toHaveLength(0);
    const tag = await call(discoverGET as unknown as Handler, "/api/discover?tag=racing", { method: "GET", user: "theo" });
    expect(tag.data.guilds).toHaveLength(1);

    // a member sees joined: true
    const member = await call(discoverGET as unknown as Handler, "/api/discover", { method: "GET", user: "kai" });
    expect(member.data.guilds[0].joined).toBe(true);
  });

  it("joins a discoverable server, is idempotent and blocks hidden servers and banned users", async () => {
    const hidden = await call(discoverJoinPOST as unknown as Handler, "/api/discover/g-drift/join", {
      params: { id: "g-drift" },
      user: "theo",
    });
    expect(hidden.status).toBe(403);

    await call(guildPATCH as unknown as Handler, "/api/guilds/g-drift", {
      method: "PATCH",
      params: { id: "g-drift" },
      body: { discoverable: true, tags: ["racing"] },
      user: "kai",
    });

    const joined = await call(discoverJoinPOST as unknown as Handler, "/api/discover/g-drift/join", {
      params: { id: "g-drift" },
      user: "theo",
    });
    expect(joined.status).toBe(200);
    expect(joined.data.guild.id).toBe("g-drift");
    expect(joined.data.channel?.guildId).toBe("g-drift");
    expect(getStore().roles.find((r) => r.id === "g-drift")!.memberIds).toContain("theo");
    expect(getStore().auditLog.some((a) => a.action === "MEMBER_JOIN" && a.guildId === "g-drift" && a.actorId === "theo")).toBe(true);

    const again = await call(discoverJoinPOST as unknown as Handler, "/api/discover/g-drift/join", {
      params: { id: "g-drift" },
      user: "theo",
    });
    expect(again.status).toBe(200);
    expect(getStore().roles.find((r) => r.id === "g-drift")!.memberIds.filter((id) => id === "theo")).toHaveLength(1);

    const boot = await call(
      (await import("@/app/api/bootstrap/route")).GET as unknown as Handler,
      "/api/bootstrap",
      { method: "GET", user: "theo" },
    );
    expect(boot.data.myGuildIds).toContain("g-drift");

    getStore().bans.push({ guildId: "g-drift", memberId: "nova", memberName: "Nova", reason: "test", by: "kai", ts: new Date().toISOString() });
    const banned = await call(discoverJoinPOST as unknown as Handler, "/api/discover/g-drift/join", {
      params: { id: "g-drift" },
      user: "nova",
    });
    expect(banned.status).toBe(403);
  });
});
