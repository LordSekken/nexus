// Screenshot pass for the batch 11 screens (desktop 1280x800 and phone 390x844).
// Opens each new screen/menu in headless Edge, saves a PNG in test-results/screens/,
// and fails when a screen throws a console error or shows an empty panel.
// Usage: node tests/screens.mjs   (uses the server on http://127.0.0.1:3002)
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const URL = process.env.NEXUS_URL || "http://127.0.0.1:3002";
const OUT = process.env.NEXUS_SCREENSHOT_DIR || path.resolve("test-results/screens");
fs.mkdirSync(OUT, { recursive: true });

const checks = [];
function check(name, cond, detail = "") {
  checks.push({ name, ok: !!cond, detail });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function launch() {
  const attempts = [];
  if (process.platform === "win32") attempts.push({ channel: "msedge" }, { channel: "chrome" });
  attempts.push({});
  for (const opts of attempts) {
    try {
      return await chromium.launch({
        headless: true,
        args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
        ...opts,
      });
    } catch {
      /* next */
    }
  }
  throw new Error("Could not launch a headless browser");
}

async function api(method, p, body, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (!opts.noJson) headers["content-type"] = "application/json";
  if (opts.user) headers["x-nexus-user"] = opts.user;
  if (opts.token) headers["authorization"] = `Bearer ${opts.token}`;
  const res = await fetch(`${URL}${p}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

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
const BOT = "nexus-bot-aria-token-1";

async function startBot() {
  const child = spawn(process.execPath, ["tools/example-bot.mjs"], {
    env: { ...process.env, NEXUS_URL: URL, NEXUS_BOT_TOKEN: BOT },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", () => {});
  child.stderr.on("data", () => {});
  const started = Date.now();
  while (Date.now() - started < 8000) {
    await new Promise((r) => setTimeout(r, 250));
    if (child.exitCode !== null) throw new Error("example bot exited early");
    if (Date.now() - started > 2000) return child;
  }
  return child;
}

async function main() {
  const ts = Date.now();
  // Remove "Screens ..." test guilds left by an earlier run that stopped half-way.
  const bootMe = await api("GET", "/api/bootstrap", undefined, { user: "me" });
  for (const old of bootMe.data.guilds ?? []) {
    if (typeof old.name === "string" && old.name.startsWith("Screens ") && old.ownerId === "me") {
      await api("DELETE", `/api/guilds/${old.id}`, undefined, { user: "me" });
    }
  }
  // ---------- test data for the screens ----------
  await api("POST", "/api/reports", { targetType: "message", targetId: "m1", reason: "spam", detail: "Looks like spam to me." }, { user: "juno" });
  await api("POST", "/api/messages", { channelId: "general", text: "Try the controls below.", components: PARTS }, { token: BOT });
  await api("POST", "/api/threads/thread-theme/archive", { archived: true }, { user: "me" });
  // A fresh server with screening on, and juno joined (but not accepted yet) -> gate screen.
  const g = await api("POST", "/api/guilds", { name: `Screens ${ts}`, template: "blank" }, { user: "me" });
  const gid = g.data.guild?.id;
  if (gid) {
    await api("PUT", `/api/guilds/${gid}/screening`, { enabled: true, rules: ["Be kind to everyone.", "No spam or ads.", "Keep it safe for work."] }, { user: "me" });
    const gch = (g.data.channels ?? [])[0]?.id;
    if (gch) {
      const inv = await api("POST", `/api/guilds/${gid}/invites`, { channelId: gch }, { user: "me" });
      const code = inv.data.invite?.code;
      if (code) {
        const join = await api("POST", `/api/invites/${code}`, {}, { user: "juno" });
        check("screens: juno joined the test server", join.status === 200, `${join.status} ${JSON.stringify(join.data).slice(0, 60)}`);
      }
    }
  }
  const dataOk = !!gid;
  check("screens: test guild with screening and a new member exists", dataOk, gid || JSON.stringify(g.data));

  // A custom server emoji for the Emoji settings, the audit log and the picker.
  const emojiName = `scrn${String(ts).slice(-5)}`;
  const emojiRes = await api("POST", "/api/guilds/g-nexus/emojis", { kind: "emoji", name: emojiName, emoji: "🎉" }, { user: "me" });
  const emojiId = emojiRes.data.emoji?.id;
  check("screens: custom server emoji created for the screens", !!emojiId, emojiName);

  const bot = await startBot();
  const browser = await launch();
  const errors = [];
  const attachErrors = (page, tag) => {
    page.on("pageerror", (e) => errors.push(`${tag} pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !/WebSocket|WebRTC|ICE|401|Unauthorized|Failed to load resource/.test(m.text())) errors.push(`${tag} console: ${m.text()}`);
    });
  };

  const shot = async (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
  const hasText = async (page, testid, min = 8) => {
    const el = page.locator(`[data-testid="${testid}"]`).first();
    if (!(await el.isVisible().catch(() => false))) return "";
    return ((await el.innerText().catch(() => "")) || "").trim();
  };
  const menuClick = async (page, text) => {
    await page.locator(".ctx-menu button", { hasText: text }).first().click({ timeout: 6000 });
  };
  const menuText = async (page) => ((await page.locator(".ctx-menu").first().innerText().catch(() => "")) || "").trim();
  const openChannels = async (page, mobile) => {
    if (mobile) {
      const tab = page.locator('[data-testid="mobile-tab-channels"]');
      if (await tab.isVisible().catch(() => false)) await tab.click();
      const btn = page.locator('[aria-label="Open channels"]');
      if (await btn.isVisible().catch(() => false)) await btn.click();
      await page.waitForTimeout(600);
    }
  };
  const closeDrawer = async (page, mobile) => {
    if (!mobile) return;
    const btn = page.locator('[data-testid="channel-sidebar"] [aria-label="Close channels"]').first();
    if (await btn.isVisible().catch(() => false)) await btn.click();
  };
  const longPress = async (page, locator) => {
    const cdp = await page.context().newCDPSession(page);
    for (let attempt = 0; attempt < 3; attempt++) {
      await locator.waitFor({ state: "visible", timeout: 6000 }).catch(() => {});
      await page.waitForTimeout(350);
      const box = await locator.boundingBox();
      if (box) {
        const x = box.x + Math.min(40, box.width / 2);
        const y = box.y + box.height / 2;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await page.waitForTimeout(680);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
      await page.waitForTimeout(300);
      if (await page.locator(".ctx-menu").first().isVisible().catch(() => false)) break;
    }
    await cdp.detach().catch(() => {});
  };

  const runPass = async (label, viewport, mobile) => {
    const ctx = await browser.newContext({
      viewport,
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
      ...(mobile
        ? { userAgent: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36" }
        : {}),
    });
    const page = await ctx.newPage();
    attachErrors(page, label);
    const go = async () => {
      await page.goto(URL, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('[data-testid="chat-area"]:visible [id^="msg-"]', { timeout: 25000 });
    };
    await go();

    // 1. Reports queue
    await openChannels(page, mobile);
    await page.locator('[data-testid="guild-header"]:visible').first().click();
    await menuClick(page, "Server Settings");
    await page.waitForSelector('[data-testid="settings-overlay"]', { timeout: 8000 });
    if (mobile) {
      await page.locator('[data-testid="settings-overlay"] nav button', { hasText: "Moderation" }).click();
      await page.waitForSelector('[data-testid="reports-queue"]', { timeout: 8000 });
    } else {
      await page.locator('[data-testid="settings-overlay"] nav button', { hasText: "Moderation" }).click();
      await page.waitForSelector('[data-testid="reports-queue"]', { timeout: 8000 });
    }
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="reports-queue"]');
      return !!el && el.innerText.includes("reported");
    }, null, { timeout: 8000 }).catch(() => {});
    const reportsText = await hasText(page, "reports-queue");
    await page.locator('[data-testid="reports-queue"]').scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, `${label}-reports-queue`);
    check(`screens ${label}: reports queue shows a report with reason and actions`, reportsText.includes("reported") && reportsText.includes("Dismiss") && reportsText.includes("Looks like spam to me."), reportsText.slice(0, 80).replace(/\n/g, " "));

    // 2. Member screening settings
    if (mobile) {
      await page.locator('[data-testid="settings-overlay"] [aria-label="Back"]').click();
      await page.waitForSelector('[data-testid="settings-overlay"] nav', { timeout: 6000 });
    }
    await page.locator('[data-testid="settings-overlay"] nav button', { hasText: "Member Screening" }).click();
    await page.waitForSelector('[data-testid="screening-settings"]', { timeout: 8000 });
    const screeningText = await hasText(page, "screening-settings");
    await shot(page, `${label}-member-screening`);
    check(`screens ${label}: member screening shows switch and rules box`, screeningText.includes("Require new members") && (await page.locator('[data-testid="screening-rules"]').isVisible()), screeningText.slice(0, 60).replace(/\n/g, " "));

    // 3. Profile popout (open Kai from the member list, which is stable as chat history grows)
    await go();
    if (mobile) await page.locator('[data-testid="mobile-tab-members"]').click();
    const kaiRow = page.locator('[data-testid="members-panel"]:visible button[title^="Kai"]').first();
    if (await kaiRow.count()) await kaiRow.click();
    else await page.locator('[data-testid="chat-area"]:visible [aria-label$=" profile"]').first().click();
    await page.waitForSelector('[data-testid="profile-joined"]', { timeout: 8000 });
    const profileText = await hasText(page, "profile-joined");
    await page.waitForTimeout(500);
    await shot(page, `${label}-profile`);
    check(`screens ${label}: profile shows joined date, report and block buttons`, profileText.length > 5 && (await page.locator('[data-testid="profile-report"]').isVisible()) && (await page.locator('[data-testid="profile-block"]').isVisible()));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    if (mobile) await page.locator('[data-testid="mobile-tab-chat"]').click();

    // 4. Sticker picker
    await page.locator('[data-testid="sticker-button"]').first().click();
    await page.waitForSelector('[data-testid="sticker-picker"]', { timeout: 6000 });
    const stickerText = await hasText(page, "sticker-picker");
    await shot(page, `${label}-sticker-picker`);
    const stickerCount = await page.locator('[data-testid="sticker-picker"] button[title]').count();
    await page.waitForTimeout(300);
    await shot(page, `${label}-sticker-picker`);
    check(`screens ${label}: sticker picker lists server stickers`, stickerCount >= 2 && stickerText.includes("STICKERS"), `${stickerCount} stickers`);
    // 5. Thread archive view + archived thread banner (the seeded thread lives under #design)
    await go();
    await openChannels(page, mobile);
    await page.locator('[data-channel-id="design"]:visible').first().click();
    await closeDrawer(page, mobile);
    await page.waitForTimeout(400);
    await page.locator('[aria-label="Threads"]').click();
    await page.waitForSelector('[data-testid="archived-threads-label"]', { timeout: 8000 }).catch(() => {});
    const archLabel = await page.locator('[data-testid="archived-threads-label"]').isVisible().catch(() => false);
    await page.waitForTimeout(300);
    await shot(page, `${label}-threads-archived-list`);
    const unarchBtn = page.locator('[data-testid="archived-thread-thread-theme"] button', { hasText: "Unarchive" }).first();
    check(`screens ${label}: threads popover lists archived threads with Unarchive`, archLabel && (await unarchBtn.isVisible().catch(() => false)));
    await page.locator('[data-testid="archived-thread-thread-theme"] button').first().click();
    await page.waitForSelector('[data-testid="thread-archived"]', { timeout: 8000 }).catch(() => {});
    const banner = await hasText(page, "thread-archived");
    await shot(page, `${label}-thread-archived`);
    check(`screens ${label}: archived thread shows its banner and Unarchive`, banner.includes("archived") && banner.includes("Unarchive"), banner.replace(/\n/g, " "));

    // 6. Channel notification menu
    await go();
    await openChannels(page, mobile);
    const general = page.locator('[data-channel-id="general"]:visible').first();
    if (mobile) {
      await longPress(page, general);
    } else {
      await general.click({ button: "right" });
    }
    await page.waitForSelector(".ctx-menu", { timeout: 6000 });
    const chMenu = await menuText(page);
    await shot(page, `${label}-channel-notification-menu`);
    check(`screens ${label}: channel menu has All messages, Only @mentions and Mute channel`, chMenu.includes("All messages") && chMenu.includes("Only @mentions") && chMenu.includes("Mute channel"), chMenu.replace(/\n/g, " | ").slice(0, 90));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);

    // 7. DM menu (close DM) - the DM list lives on the Direct Messages home view
    if (mobile) {
      await page.locator('[data-testid="mobile-tab-servers"]').click();
      await page.locator('[aria-label="Direct Messages home"]:visible').first().click();
      await page.locator('[data-testid="mobile-tab-channels"]').click();
    } else {
      await page.locator('[aria-label="Direct Messages home"]:visible').first().click();
    }
    await page.waitForTimeout(500);
    await openChannels(page, mobile);
    const dm = page.locator('[data-testid="dm-dm-kai"]:visible').first();
    await dm.waitFor({ state: "visible", timeout: 6000 }).catch(() => {});
    if (mobile) {
      await longPress(page, dm);
    } else {
      await dm.click({ button: "right" });
    }
    await page.waitForSelector(".ctx-menu", { timeout: 6000 });
    const dmMenu = await menuText(page);
    await shot(page, `${label}-dm-menu`);
    check(`screens ${label}: DM menu has Close DM and notification options`, dmMenu.includes("Close DM") && dmMenu.includes("Mute channel"), dmMenu.replace(/\n/g, " | ").slice(0, 90));
    await page.keyboard.press("Escape");
    await closeDrawer(page, mobile);

    // 8. Camera call
    await go();
    await openChannels(page, mobile);
    await page.locator('[data-channel-id="voice-lounge"]:visible').first().click();
    await page.waitForSelector('[data-testid="voice-join"]', { timeout: 8000 });
    await page.locator('[data-testid="voice-join"]').click();
    await page.waitForSelector('[data-testid="voice-controls"]', { timeout: 15000 });
    await page.locator('[data-testid="voice-camera"]').click();
    await page.waitForFunction(() => {
      const v = document.querySelector('[data-testid="voice-tile-me"] video');
      return !!v && v.videoWidth > 0;
    }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    const camOk = await page.evaluate(() => {
      const v = document.querySelector('[data-testid="voice-tile-me"] video');
      return !!v && v.videoWidth > 0;
    });
    await shot(page, `${label}-camera-call`);
    check(`screens ${label}: camera call shows the local video tile and camera button`, camOk && (await page.locator('[data-testid="voice-camera"]').isVisible()));
    await page.locator('[data-testid="voice-leave"]').click().catch(() => {});
    await page.waitForTimeout(300);

    // 9. Bot buttons and bot modal
    await go();
    await openChannels(page, mobile);
    await page.locator('[data-channel-id="general"]:visible').first().click();
    await closeDrawer(page, mobile);
    const comp = page.locator('[data-testid="message-components"]').last();
    await comp.scrollIntoViewIfNeeded({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(400);
    const compOk = (await comp.isVisible()) && (await comp.innerText()).includes("Ping");
    const selOk = (await comp.locator("select").count()) > 0;
    await shot(page, `${label}-bot-buttons`);
    check(`screens ${label}: bot message shows a button and a select menu`, compOk && selOk);
    await comp.locator('[data-component-id="ping"]').click();
    const pong = await page
      .waitForFunction(() => document.body.innerText.includes("Pong!"), null, { timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    check(`screens ${label}: bot answers the button click with an update (Pong!)`, pong);
    const comp2 = page.locator('[data-testid="message-components"]').last();
    await comp2.scrollIntoViewIfNeeded().catch(() => {});
    await comp2.locator('[data-component-id="feedback"]').click();
    await page.waitForSelector('[data-testid="bot-modal"]', { timeout: 8000 }).catch(() => {});
    const modalText = await hasText(page, "bot-modal");
    await shot(page, `${label}-bot-modal`);
    check(`screens ${label}: bot modal opens with the title and input`, modalText.includes("Send feedback") && modalText.includes("What do you think?"), modalText.replace(/\n/g, " ").slice(0, 80));
    await page.locator('[data-testid="bot-modal"] button', { hasText: "Cancel" }).click().catch(() => {});

    // 11. Batch 13 screens: backup/tunnel cards, raid protection, emoji settings, audit log, notification sounds
    await go();
    await openChannels(page, mobile);
    await page.locator('[data-testid="guild-header"]:visible').first().click();
    await menuClick(page, "Server Settings");
    await page.waitForSelector('[data-testid="settings-overlay"]', { timeout: 8000 });
    const goSection = async (text) => {
      if (mobile) {
        const back = page.locator('[data-testid="settings-overlay"]').getByRole("button", { name: "Back" }).first();
        if (await back.isVisible().catch(() => false)) {
          await back.click();
          await page.waitForSelector('[data-testid="settings-overlay"] nav', { timeout: 6000 });
        }
      }
      await page.locator('[data-testid="settings-overlay"] nav button', { hasText: text }).first().click();
      await page.waitForTimeout(350);
    };

    // 11a. Overview: backup/restore card and phone tunnel card
    if (mobile) {
      await page.locator('[data-testid="settings-overlay"] nav button', { hasText: "Overview" }).first().click();
      await page.waitForTimeout(350);
    }
    await page.waitForSelector('[data-testid="backup-card"]', { timeout: 8000 });
    await page.locator('[data-testid="backup-card"]').scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(300);
    const dataText = (await hasText(page, "backup-card")) + " " + (await hasText(page, "tunnel-card"));
    await shot(page, `${label}-server-data-cards`);
    check(
      `screens ${label}: server overview shows backup and tunnel cards with commands`,
      dataText.includes("npm run backup") && dataText.includes("npm run restore") && dataText.includes("npm run tunnel"),
      dataText.replace(/\s+/g, " ").slice(0, 80),
    );

    // 11b. Raid protection card
    await goSection("Raid Protection");
    await page.waitForSelector('[data-testid="raid-settings"]', { timeout: 8000 });
    await page.locator('[data-testid="raid-settings"]').scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(300);
    const raidText = await hasText(page, "raid-settings");
    await shot(page, `${label}-raid-protection`);
    check(
      `screens ${label}: raid protection card shows hold joins, account age, invite limit and save`,
      ["hold new joins", "minimum account age", "join limit per invite", "save raid protection"].every((t) => raidText.toLowerCase().includes(t)),
      raidText.replace(/\s+/g, " ").slice(0, 80),
    );

    // 11c. Emoji settings
    await goSection("Emoji");
    await page.waitForSelector('[data-testid="emoji-settings"]', { timeout: 8000 });
    await page.waitForTimeout(300);
    const emojiText = await hasText(page, "emoji-settings");
    await page.locator('[data-testid="emoji-upload"]').waitFor({ state: "attached", timeout: 6000 }).catch(() => {});
    await shot(page, `${label}-emoji-settings`);
    check(
      `screens ${label}: emoji settings lists the custom emoji and has an image upload`,
      emojiText.includes(`:${emojiName}:`) && emojiText.includes("Upload image") && (await page.locator('[data-testid="emoji-add"]').isVisible()),
      emojiText.replace(/\s+/g, " ").slice(0, 80),
    );

    // 11d. Audit log screen
    await goSection("Audit Log");
    await page.waitForSelector('[data-testid="audit-log-screen"]', { timeout: 8000 });
    await page.waitForFunction((n) => {
      const el = document.querySelector('[data-testid="audit-log-screen"]');
      return !!el && el.innerText.toLowerCase().includes(n);
    }, emojiName, { timeout: 8000 }).catch(() => {});
    const auditText = await hasText(page, "audit-log-screen");
    await shot(page, `${label}-audit-log`);
    check(
      `screens ${label}: audit log screen lists entries and shows the emoji create`,
      auditText.toLowerCase().includes("emoji create") && auditText.includes(emojiName),
      auditText.replace(/\s+/g, " ").slice(0, 80),
    );
    // 11d2. Audit log filters and CSV export
    await page.waitForSelector('[data-testid="audit-filter-action"]', { timeout: 8000 });
    const baseHref = await page.locator('[data-testid="audit-export"]').getAttribute("href");
    const filterControls =
      (await page.locator('[data-testid="audit-filter-user"]').isVisible()) &&
      (await page.locator('[data-testid="audit-filter-from"]').isVisible()) &&
      (await page.locator('[data-testid="audit-filter-to"]').isVisible()) &&
      (await page.locator('[data-testid="audit-filter-clear"]').isVisible());
    const emojiOpt = await page.evaluate(() => {
      const sel = document.querySelector('[data-testid="audit-filter-action"]');
      if (!sel) return "";
      const opt = [...sel.options].find((o) => o.value && o.textContent.toLowerCase().includes("emoji"));
      return opt ? opt.value : "";
    });
    if (emojiOpt) await page.locator('[data-testid="audit-filter-action"]').selectOption(emojiOpt);
    await page.waitForTimeout(900);
    const filteredAudit = (await hasText(page, "audit-log-screen")).toLowerCase();
    const filteredHref = await page.locator('[data-testid="audit-export"]').getAttribute("href");
    await shot(page, `${label}-audit-log-filtered`);
    check(
      `screens ${label}: audit log shows action, user and date filters with clear and a CSV export link`,
      !!baseHref && baseHref.includes("format=csv") && filterControls && !!emojiOpt && filteredAudit.includes("emoji") && !filteredAudit.includes("message delete") && filteredHref.includes("format=csv") && filteredHref.includes("action="),
      `opt=${emojiOpt} href=${filteredHref}`,
    );
    await page.locator('[data-testid="audit-filter-clear"]').click();
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="audit-log-screen"]');
      return !!el && !el.innerText.toLowerCase().includes("1 entry") && el.innerText.toLowerCase().includes("entries shown");
    }, undefined, { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(600);
    const clearedAudit = (await hasText(page, "audit-log-screen")).toLowerCase();
    check(`screens ${label}: clearing the audit filters brings the full log back`, clearedAudit.includes("entries shown") && !(await page.locator('[data-testid="audit-filter-action"]').inputValue()), clearedAudit.slice(0, 80));

    // 11d3. Member permissions on a member profile (via Members -> Roles on Juno)
    await goSection("Members");
    await page.waitForTimeout(400);
    const rolesBtn = page.locator('[data-testid="settings-overlay"] button', { hasText: /^Roles$/ }).last();
    await rolesBtn.click();
    await page.waitForSelector('[data-testid="member-permissions-screen"]', { timeout: 8000 });
    await page.locator('[data-testid="member-permissions-screen"]').scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="member-permissions-screen"]');
      return !!el && el.innerText.includes("Send Messages");
    }, undefined, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(300);
    const permText = await hasText(page, "member-permissions-screen");
    const permRows = await page.locator('[data-testid^="member-perm-row-"]').count();
    await shot(page, `${label}-member-permissions`);
    check(
      `screens ${label}: member profile shows every permission with role-inherited, allow and deny states`,
      permText.toLowerCase().includes("member permissions") && permText.includes("Send Messages") && permText.includes("Administrator") && permRows >= 25 && (permText.toLowerCase().includes("from role") || permText.toLowerCase().includes("not from role")),
      `rows=${permRows} ${permText.replace(/\s+/g, " ").slice(0, 70)}`,
    );
    const effBefore = (await hasText(page, "member-perm-effective-SEND_MESSAGES")).trim();
    await page.locator('[data-testid="member-perm-deny-SEND_MESSAGES"]').click();
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="member-perm-effective-SEND_MESSAGES"]');
      return !!el && el.innerText.trim() === "Not allowed";
    }, undefined, { timeout: 6000 }).catch(() => {});
    const effDenied = (await hasText(page, "member-perm-effective-SEND_MESSAGES")).trim();
    await shot(page, `${label}-member-permissions-denied`);
    await page.locator('[data-testid="member-perm-inherit-SEND_MESSAGES"]').click();
    await page.waitForFunction((before) => {
      const el = document.querySelector('[data-testid="member-perm-effective-SEND_MESSAGES"]');
      return !!el && el.innerText.trim() === before;
    }, effBefore, { timeout: 6000 }).catch(() => {});
    const effBack = (await hasText(page, "member-perm-effective-SEND_MESSAGES")).trim();
    check(
      `screens ${label}: deny takes Send Messages from the member and inherit gives it back`,
      effBefore === "Allowed" && effDenied === "Not allowed" && effBack === "Allowed",
      `${effBefore} -> ${effDenied} -> ${effBack}`,
    );
    await page.locator('[aria-label="Close dialog"]:visible').last().click();
    await page.waitForTimeout(300);
    await page.locator('[data-testid="settings-overlay"]').getByRole("button", { name: "Close settings" }).last().click();
    await page.waitForTimeout(300);

    // 11e. Notification sounds (user settings)
    await openChannels(page, mobile);
    await page.locator('[aria-label="User settings"]:visible').first().click();
    await page.waitForSelector('[data-testid="settings-overlay"]', { timeout: 8000 });
    await page.locator('[data-testid="settings-overlay"] nav button', { hasText: "Notifications" }).first().click();
    await page.waitForSelector('[data-testid="sound-settings"]', { timeout: 8000 });
    await page.locator('[data-testid="sound-settings"]').scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(300);
    const soundText = await hasText(page, "sound-settings");
    await shot(page, `${label}-notification-sounds`);
    check(
      `screens ${label}: notification sound card shows tones, play test and volume`,
      ["chime", "pop", "bell", "drop", "silent", "play test", "volume"].every((t) => soundText.toLowerCase().includes(t)) && (await page.locator('[data-testid="sound-volume"]').isVisible()),
      soundText.replace(/\s+/g, " ").slice(0, 80),
    );
    await page.locator('[data-testid="settings-overlay"]').getByRole("button", { name: "Close settings" }).last().click();

    await ctx.close();

    // 10. Screening gate (juno has not accepted the new server's rules)
    const gctx = await browser.newContext({
      viewport,
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
      extraHTTPHeaders: { "x-nexus-user": "juno" },
      ...(mobile
        ? { userAgent: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36" }
        : {}),
    });
    const gp = await gctx.newPage();
    attachErrors(gp, `${label}-gate`);
    await gp.goto(URL, { waitUntil: "domcontentloaded" });
    await gp.waitForSelector('[data-testid="chat-area"]:visible [id^="msg-"]', { timeout: 25000 });
    await gp.waitForSelector('[data-testid="screening-gate"]', { timeout: 10000 }).catch(() => {});
    const gateText = await hasText(gp, "screening-gate");
    await shot(gp, `${label}-screening-gate`);
    check(`screens ${label}: screening gate shows the server name and its rules`, gateText.includes("Be kind to everyone.") && gateText.includes("Accept rules"), gateText.replace(/\n/g, " ").slice(0, 80));
    await gctx.close();
  };

  await runPass("desktop", { width: 1280, height: 800 }, false);
  await runPass("phone", { width: 390, height: 844 }, true);

  if (bot.exitCode === null) bot.kill();
  await browser.close();

  // ---------- cleanup test data ----------
  await api("POST", "/api/threads/thread-theme/archive", { archived: false }, { user: "me" });
  if (gid) await api("DELETE", `/api/guilds/${gid}`, undefined, { user: "me" });
  if (emojiId) await api("DELETE", "/api/guilds/g-nexus/emojis", { id: emojiId, kind: "emoji" }, { user: "me" });

  check("screens: no console errors or page errors", errors.length === 0, errors.slice(0, 5).join(" || "));

  const failed = checks.filter((c) => !c.ok);
  console.log(`\n${checks.length - failed.length}/${checks.length} screen checks passed. Pictures in ${OUT}`);
  if (failed.length) {
    console.log("failures:\n" + failed.map((f) => `- ${f.name}${f.detail ? ` (${f.detail})` : ""}`).join("\n"));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error("screens: crashed:", e);
  process.exit(1);
});
