import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";

import { POST as guildPOST } from "@/app/api/guilds/route";
import { GET as auditGET } from "@/app/api/guilds/[id]/audit-log/route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (req: NextRequest, ctx: any) => Promise<Response>;

async function call(handler: Handler, path: string, options: { method?: string; body?: unknown; user?: string; params?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve(options.params ?? {}) });
  const text = await res.text();
  let data: any = {};
  try {
    data = JSON.parse(text);
  } catch {
    /* CSV or other text */
  }
  return { status: res.status, data, text, headers: res.headers } as { status: number; data: any; text: string; headers: Headers };
}

async function setup() {
  const g = await call(guildPOST, "/api/guilds", { body: { name: "Audit Test", template: "blank" }, user: "me" });
  const guildId = g.data.guild.id as string;
  getStore().roles.find((r) => r.id === guildId)!.memberIds.push("kai");
  const s = getStore();
  s.auditLog = s.auditLog.filter((e) => e.guildId !== guildId);
  s.auditLog.push(
    { id: "a-1", guildId, actorId: "me", action: "CHANNEL_CREATE", target: "#one", ts: "2026-01-10T10:00:00.000Z" },
    { id: "a-2", guildId, actorId: "kai", action: "CHANNEL_UPDATE", target: "#one → #two", detail: "renamed by kai", ts: "2026-02-15T12:00:00.000Z" },
    { id: "a-3", guildId, actorId: "me", action: "MESSAGE_DELETE", target: "message m1", detail: 'text, with "quotes"', ts: "2026-03-20T08:00:00.000Z" },
  );
  return { guildId };
}

const get = (guildId: string, query: string, user = "me") =>
  call(auditGET, `/api/guilds/${guildId}/audit-log${query ? `?${query}` : ""}`, { method: "GET", params: { id: guildId }, user });

describe("Batch 15: audit log filters and CSV export", () => {
  beforeEach(() => {
    resetStore();
  });

  it("filters by action type, user and date range, alone and together", async () => {
    const { guildId } = await setup();
    const all = await get(guildId, "");
    expect(all.status).toBe(200);
    expect((all.data.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(["a-3", "a-2", "a-1"]);
    expect(all.data.actions).toEqual(["CHANNEL_CREATE", "CHANNEL_UPDATE", "MESSAGE_DELETE"]);

    const byAction = await get(guildId, "action=CHANNEL_UPDATE");
    expect((byAction.data.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(["a-2"]);
    const byUser = await get(guildId, "actor=kai");
    expect((byUser.data.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(["a-2"]);
    const byMe = await get(guildId, "actor=me");
    expect((byMe.data.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(["a-3", "a-1"]);

    // date-only from/to are inclusive whole days
    const feb = await get(guildId, "from=2026-02-01&to=2026-02-28");
    expect((feb.data.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(["a-2"]);
    const oneDay = await get(guildId, "from=2026-02-15&to=2026-02-15");
    expect((oneDay.data.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(["a-2"]);
    const janOnly = await get(guildId, "to=2026-01-31");
    expect((janOnly.data.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(["a-1"]);
    const afterFeb = await get(guildId, "from=2026-03-01");
    expect((afterFeb.data.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(["a-3"]);

    // combined filters
    const combo = await get(guildId, "action=MESSAGE_DELETE&actor=me&from=2026-03-01&to=2026-03-31");
    expect((combo.data.entries as Array<{ id: string }>).map((e) => e.id)).toEqual(["a-3"]);
    const none = await get(guildId, "action=CHANNEL_CREATE&actor=kai");
    expect(none.data.entries).toEqual([]);
    // the action list stays complete while filtered
    expect(byAction.data.actions).toEqual(["CHANNEL_CREATE", "CHANNEL_UPDATE", "MESSAGE_DELETE"]);

    // View Audit Log is still required
    const denied = await get(guildId, "action=CHANNEL_UPDATE", "mira");
    expect([403, 404]).toContain(denied.status);
  });

  it("exports CSV with the same filters, escaped fields and a download filename", async () => {
    const { guildId } = await setup();
    const all = await get(guildId, "format=csv");
    expect(all.status).toBe(200);
    expect(all.headers.get("content-type")).toContain("text/csv");
    expect(all.headers.get("content-disposition")).toMatch(/attachment; filename="audit-log-audit-test-\d{4}-\d{2}-\d{2}\.csv"/);
    const lines = all.text.trim().split(/\r?\n/);
    expect(lines[0]).toBe("id,timestamp,actor_id,actor_name,action,target,detail");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain("a-3,2026-03-20T08:00:00.000Z,me,");
    expect(lines[1]).toContain('"text, with ""quotes"""');
    expect(lines[1]).toContain("MESSAGE_DELETE");
    // actor name is filled in
    expect(lines[2]).toContain("Kai");

    // CSV honours filters
    const filtered = await get(guildId, "format=csv&action=CHANNEL_UPDATE&actor=kai");
    const flines = filtered.text.trim().split(/\r?\n/);
    expect(flines).toHaveLength(2);
    expect(flines[1]).toContain("CHANNEL_UPDATE");
    expect(flines[1]).not.toContain("MESSAGE_DELETE");

    const dated = await get(guildId, "format=csv&from=2026-02-01&to=2026-02-28");
    expect(dated.text.trim().split(/\r?\n/)).toHaveLength(2);
    expect(dated.text).toContain("a-2");

    // permission is checked for export too
    const denied = await get(guildId, "format=csv", "mira");
    expect([403, 404]).toContain(denied.status);
  });
});
