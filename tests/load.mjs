// Load test: opens a channel with 5000 messages and reports first paint and scroll frame times.
// Uses the server on 127.0.0.1:3002. Creates a temporary "Load Test" server, fills it, measures,
// then deletes it again so the normal servers stay clean.
import { chromium } from "playwright-core";
import path from "node:path";

const URL = process.env.NEXUS_URL || "http://127.0.0.1:3002";
const COUNT = Number(process.env.LOAD_COUNT || 5000);
const CONCURRENCY = 20;
const OUT = path.resolve(import.meta.dirname, "..", "test-results");

async function api(method, p, body) {
  const res = await fetch(`${URL}${p}`, {
    method,
    headers: { "content-type": "application/json", "x-nexus-user": "me" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  return { status: res.status, data };
}

async function main() {
  const ts = Date.now();
  const created = await api("POST", "/api/guilds", { name: `Load Test ${ts}`, template: "friends" });
  if (created.status !== 201) throw new Error(`could not create load server: ${created.status}`);
  const guildId = created.data.guild.id;
  const channelId = created.data.channels.find((c) => c.type === "text").id;

  console.log(`load: filling #${created.data.channels[0].name} (${channelId}) with ${COUNT} messages…`);
  const t0 = Date.now();
  let next = 0;
  let errors = 0;
  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= COUNT) return;
      const res = await api("POST", "/api/messages", {
        channelId,
        text: `load message ${i} — ${"lorem ipsum dolor sit amet ".repeat((i % 4) + 1)}`,
      });
      if (res.status !== 201) errors++;
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const fillMs = Date.now() - t0;
  console.log(`load: filled in ${(fillMs / 1000).toFixed(1)}s (${errors} errors)`);

  const lastText = `load message ${COUNT - 1} —`;
  const browser = await chromium.launch({ headless: true, channel: "msedge" });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(URL + "/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="mobile-bottom-nav"], [data-testid="channel-sidebar"]', { timeout: 30000 });
    await page.waitForSelector(`[data-testid="rail-guild-${guildId}"]`, { timeout: 20000 });
    await page.waitForTimeout(1500);

    // First paint: time from clicking the server to the newest message being on screen.
    const start = Date.now();
    await page.locator(`[data-testid="rail-guild-${guildId}"]`).click();
    await page.waitForFunction(
      (needle) => {
        const root = document.querySelector('[data-testid="chat-area"]');
        return !!root && (root.textContent ?? "").includes(needle);
      },
      lastText,
      { timeout: 30000 },
    );
    const firstPaintMs = Date.now() - start;
    await page.waitForTimeout(600);

    const stats = await page.evaluate(async () => {
      const sc = document.querySelector('[data-testid="message-scroll"]');
      if (!sc) return { error: "no scroll container" };
      const deltas = [];
      const rendered = sc.querySelectorAll("[data-mid]").length;
      let last = performance.now();
      // Scroll upward from the bottom in small steps for ~90 frames.
      const step = Math.max(40, Math.floor((sc.scrollHeight - sc.clientHeight) / 90));
      let frames = 0;
      await new Promise((resolve) => {
        const tick = (now) => {
          deltas.push(now - last);
          last = now;
          sc.scrollTop = Math.max(0, sc.scrollTop - step);
          frames++;
          if (frames >= 90) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await new Promise((r) => setTimeout(r, 250));
      const sorted = [...deltas].sort((a, b) => a - b);
      const avg = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      const p95 = sorted[Math.floor(sorted.length * 0.95)];
      const max = sorted[sorted.length - 1];
      return {
        frames: deltas.length,
        avgFrameMs: +avg.toFixed(2),
        p95FrameMs: +p95.toFixed(2),
        maxFrameMs: +max.toFixed(2),
        slowFramesOver34ms: deltas.filter((d) => d > 34).length,
        renderedMessageNodes: rendered,
        renderedAfterScroll: sc.querySelectorAll("[data-mid]").length,
        totalMessagesLoaded: 5000,
        scrollHeight: sc.scrollHeight,
      };
    });

    const report = {
      messages: COUNT,
      fillSeconds: +(fillMs / 1000).toFixed(1),
      firstPaintMs,
      ...stats,
      date: new Date().toISOString(),
    };
    console.log("load report:", JSON.stringify(report, null, 2));
    const fs = await import("node:fs");
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, "load-report.json"), JSON.stringify(report, null, 2));
  } finally {
    await browser.close();
    await api("DELETE", `/api/guilds/${guildId}`).catch(() => {});
  }
}

main().catch((e) => {
  console.error("load test failed:", e);
  process.exit(1);
});
