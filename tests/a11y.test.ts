import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { resetStore } from "@/lib/store";

import { GET as settingsGET, PATCH as settingsPATCH } from "@/app/api/settings/route";
import { GET as bootstrapGET } from "@/app/api/bootstrap/route";

async function call(handler: (req: NextRequest) => Promise<Response>, path: string, options: { method?: string; body?: unknown; user?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data } as { status: number; data: any };
}

describe("Batch 14: accessibility settings per account", () => {
  beforeEach(() => {
    resetStore();
  });

  it("has accessibility defaults: reduced motion off, high contrast off, normal text, cozy messages", async () => {
    const res = await call(settingsGET, "/api/settings", { user: "me" });
    expect(res.status).toBe(200);
    expect(res.data.settings).toMatchObject({ reduceMotion: false, highContrast: false, fontScale: 100, messageDisplay: "cozy" });
  });

  it("saves reduced motion, high contrast, larger text and compact messages for one account only", async () => {
    const save = await call(settingsPATCH, "/api/settings", {
      method: "PATCH",
      body: { reduceMotion: true, highContrast: true, fontScale: 140, messageDisplay: "compact" },
      user: "me",
    });
    expect(save.status).toBe(200);
    expect(save.data.settings).toMatchObject({ reduceMotion: true, highContrast: true, fontScale: 140, messageDisplay: "compact" });

    // saved on the account: a fresh read of settings and bootstrap both return the values
    const again = await call(settingsGET, "/api/settings", { user: "me" });
    expect(again.data.settings).toMatchObject({ reduceMotion: true, highContrast: true, fontScale: 140, messageDisplay: "compact" });
    const boot = await call(bootstrapGET, "/api/bootstrap", { user: "me" });
    expect(boot.data.settings).toMatchObject({ reduceMotion: true, highContrast: true, fontScale: 140, messageDisplay: "compact" });

    // another account keeps its own settings
    const kai = await call(settingsGET, "/api/settings", { user: "kai" });
    expect(kai.data.settings).toMatchObject({ reduceMotion: false, highContrast: false, fontScale: 100, messageDisplay: "cozy" });
    const kaiBoot = await call(bootstrapGET, "/api/bootstrap", { user: "kai" });
    expect(kaiBoot.data.settings.reduceMotion).toBe(false);

    // turning them back off works too
    const off = await call(settingsPATCH, "/api/settings", { method: "PATCH", body: { reduceMotion: false, highContrast: false }, user: "me" });
    expect(off.data.settings).toMatchObject({ reduceMotion: false, highContrast: false });
    // other fields stay as they were
    expect(off.data.settings).toMatchObject({ fontScale: 140, messageDisplay: "compact" });
  });

  it("cleans bad values: text size is clamped to 70-150, booleans must be true, display is cozy or compact", async () => {
    const big = await call(settingsPATCH, "/api/settings", { method: "PATCH", body: { fontScale: 999 }, user: "me" });
    expect(big.data.settings.fontScale).toBe(150);
    const small = await call(settingsPATCH, "/api/settings", { method: "PATCH", body: { fontScale: 20 }, user: "me" });
    expect(small.data.settings.fontScale).toBe(70);
    const bad = await call(settingsPATCH, "/api/settings", { method: "PATCH", body: { fontScale: "abc", reduceMotion: "yes", highContrast: 1, messageDisplay: "huge" }, user: "me" });
    expect(bad.status).toBe(200);
    expect(bad.data.settings).toMatchObject({ fontScale: 100, reduceMotion: false, highContrast: false, messageDisplay: "cozy" });
  });
});
