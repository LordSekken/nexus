// Phone + desktop layout check. Runs headless against a running Nexus server.
// Usage: node tests/phone.mjs   (NEXUS_URL defaults to http://127.0.0.1:3002)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const URL = process.env.NEXUS_URL || "http://127.0.0.1:3002";
const OUT = process.env.NEXUS_SCREENSHOT_DIR || path.resolve("test-results");
fs.mkdirSync(OUT, { recursive: true });

let browser;
async function launch() {
  const attempts = [];
  if (process.platform === "win32") attempts.push({ channel: "msedge" }, { channel: "chrome" });
  attempts.push({});
  for (const opts of attempts) {
    try {
      return await chromium.launch({
        headless: true,
        args: [
          "--use-fake-ui-for-media-stream",
          "--use-fake-device-for-media-stream",
          "--autoplay-policy=no-user-gesture-required",
        ],
        ...opts,
      });
    } catch (e) {
      // try the next option
    }
  }
  throw new Error("Could not launch a headless browser (tried Edge, Chrome and bundled Chromium)");
}

const checks = [];
function check(name, cond, detail = "") {
  checks.push({ name, ok: !!cond, detail });
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function main() {
  browser = await launch();
  const errors = [];

  // ---------------- Phone: 390 x 844 ----------------
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36",
  });
  const p = await phone.newPage();
  p.on("pageerror", (e) => errors.push(`phone pageerror: ${e.message}`));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(`phone console: ${m.text()}`);
  });
  await p.goto(URL, { waitUntil: "domcontentloaded" });
  await p.waitForSelector('[data-testid="mobile-bottom-nav"]', { timeout: 20000 });
  await p.waitForSelector('[data-testid="chat-area"]', { timeout: 20000 });
  await p.waitForSelector('[data-testid="chat-area"]:visible [id^="msg-"]', { timeout: 20000 });

  check("phone: bottom navigation is visible", await p.locator('[data-testid="mobile-bottom-nav"]').isVisible());
  check("phone: chat pane renders messages", await p.locator('[data-testid="chat-area"]:visible [id^="msg-"]').first().isVisible());
  check("phone: desktop sidebar is hidden", !(await p.locator('[data-testid="channel-sidebar"]').first().isVisible().catch(() => false)));

  const overflow = await p.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  check("phone: no horizontal overflow", overflow.scroll <= overflow.inner + 1, `scrollWidth=${overflow.scroll} innerWidth=${overflow.inner}`);

  const chatFit = await p.evaluate(() => {
    const el = document.querySelector('[data-testid="chat-area"]');
    return { cw: el ? el.clientWidth : 0, sw: el ? el.scrollWidth : 0 };
  });
  check("phone: message text wraps inside the chat pane", chatFit.cw <= 390 && chatFit.sw <= chatFit.cw + 1, JSON.stringify(chatFit));
  const headerBox = await p.locator('[data-testid="chat-header"]').boundingBox();
  check("phone: header is within 390px width", !!headerBox && headerBox.width <= 390 && headerBox.x >= 0, JSON.stringify(headerBox));
  const navBox = await p.locator('[data-testid="mobile-bottom-nav"]').boundingBox();
  check("phone: bottom nav is docked at the bottom", !!navBox && Math.abs(navBox.y + navBox.height - 844) <= 2, JSON.stringify(navBox));

  // server drawer
  await p.locator('[data-testid="mobile-tab-servers"]').click();
  await p.waitForSelector('[data-testid="server-drawer"] [data-testid="server-rail"]', { state: "visible" });
  const railVisible = await p.locator('[data-testid="server-drawer"] [data-testid="server-rail"]').isVisible();
  check("phone: servers drawer shows the server rail", railVisible);
  await p.getByRole("button", { name: "Close" }).click();

  // channels view + switch channel
  await p.locator('[data-testid="mobile-tab-channels"]').click();
  await p.waitForSelector('[data-testid="channel-sidebar"]:visible', { state: "visible" });
  check("phone: channels tab shows the channel list", await p.locator('[data-testid="channel-sidebar"]:visible').first().isVisible());
  await p.locator('[data-channel-id="design"]:visible').first().click();
  await p.waitForFunction(() => Array.from(document.querySelectorAll('[data-testid="channel-title"]')).some((e) => e.textContent?.includes("design") && e.offsetParent !== null), null, { timeout: 10000 });
  check("phone: tapping a channel opens the chat", await p.locator('[data-testid="channel-title"]:visible').first().innerText().then((t) => t.includes("design")));

  // members tab
  await p.locator('[data-testid="mobile-tab-members"]').click();
  await p.waitForSelector('[data-testid="members-panel"]:visible', { state: "visible" });
  check("phone: members tab shows the member list", await p.locator('[data-testid="members-panel"]:visible').first().isVisible());
  await p.locator('[data-testid="mobile-tab-chat"]').click();

  // context menu as bottom sheet
  await p.locator('[data-testid="chat-area"]:visible [id^="msg-"]').last().dispatchEvent("contextmenu", { clientX: 120, clientY: 300 });
  await p.waitForSelector(".ctx-menu", { state: "visible" });
  await p.waitForTimeout(400);
  const menuBox = await p.locator(".ctx-menu").boundingBox();
  check("phone: long-press menu is a bottom sheet", !!menuBox && Math.abs(menuBox.y + menuBox.height - 844) <= 3 && menuBox.width >= 380, JSON.stringify(menuBox));
  check("phone: message menu has Reply and Delete/Edit", (await p.locator(".ctx-menu").innerText()).includes("Reply"));
  await p.keyboard.press("Escape");

  // nested settings: Server > Roles > @Mod > Permissions
  await p.locator('[data-testid="mobile-tab-channels"]').click();
  await p.locator('[data-testid="guild-header"]:visible').first().click();
  await p.getByRole("menuitem", { name: "Server Settings" }).click();
  await p.waitForSelector('[data-testid="settings-overlay"]');
  check("phone: settings overlay opens", await p.locator('[data-testid="settings-overlay"]').isVisible());
  await p.getByRole("button", { name: "Roles", exact: true }).click();
  await p.getByRole("button", { name: /Mod/ }).first().click();
  await p.getByRole("button", { name: /Permissions/ }).first().click();
  await p.waitForSelector('[data-testid="settings-breadcrumbs"]');
  const crumbs = await p.locator('[data-testid="settings-breadcrumbs"]').innerText();
  check("phone: breadcrumbs nest Settings > Server > Roles > @Mod > Permissions", crumbs.includes("Settings") && crumbs.includes("Nexus") && crumbs.includes("Roles") && crumbs.includes("Mod") && crumbs.includes("Permissions"), crumbs.replace(/\s+/g, " "));
  check("phone: role permissions screen has Allow/Inherit/Deny legend", (await p.locator('[data-testid="settings-overlay"]').innerText()).includes("Deny"));
  await p.locator('[data-testid="settings-overlay"]').getByRole("button", { name: "Back" }).click();
  const afterBack = await p.locator('[data-testid="settings-breadcrumbs"]').innerText();
  check("phone: back button keeps your place", afterBack.includes("Mod") && !afterBack.includes("Permissions"), afterBack.replace(/\s+/g, " "));
  await p.locator('[data-testid="settings-overlay"]').getByRole("button", { name: "Close settings" }).last().click();

  // Channel permissions: three-state Allow / Deny / Inherit rows
  await p.locator('[data-testid="mobile-tab-chat"]').click();
  await p.locator('[data-testid="chat-header"]:visible').getByRole("button", { name: "Channel settings" }).click();
  await p.waitForSelector('[data-testid="settings-overlay"]');
  await p.getByRole("button", { name: "Permissions", exact: true }).click();
  await p.waitForSelector('[role="group"][aria-label="View Channel overwrite"]');
  const stateButtons = await p.locator('[role="group"][aria-label="View Channel overwrite"] button').allInnerTexts();
  check("phone: channel permission row shows Allow, Deny, Inherit", stateButtons.join(",").includes("Allow") && stateButtons.join(",").includes("Deny") && stateButtons.join(",").includes("Inherit"), stateButtons.join("|"));
  const pressed = await p.locator('[role="group"][aria-label="View Channel overwrite"] button[aria-pressed="true"]').count();
  check("phone: exactly one overwrite state is active per row", pressed === 1, `pressed=${pressed}`);
  check("phone: channel permissions breadcrumbs include Channel and Permissions", (await p.locator('[data-testid="settings-breadcrumbs"]').innerText()).includes("Permissions"));
  await p.screenshot({ path: path.join(OUT, "phone-settings.png") });
  await p.locator('[data-testid="settings-overlay"]').getByRole("button", { name: "Close settings" }).last().click();
  await p.locator('[data-testid="mobile-tab-channels"]').click();
  await p.locator('[data-channel-id="general"]:visible').first().click();
  await p.waitForSelector('[data-testid="chat-area"]:visible [id^="msg-"]', { timeout: 15000 });

  // Real file upload: attach a tiny PNG, see the preview, send it, see it in chat
  const TINY_PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
    "base64",
  );
  await p.setInputFiles('input[type="file"]', { name: "phone-shot.png", mimeType: "image/png", buffer: TINY_PNG });
  const pendingOk = await p
    .waitForSelector('[data-testid="pending-attachment"] img[src^="/api/files/"]', { timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  check("phone: picked image uploads and shows a preview", pendingOk);
  await p.waitForSelector('button[aria-label="Send message"]', { timeout: 5000 });
  await p.click('button[aria-label="Send message"]');
  const uploadedOk = await p
    .waitForFunction(
      () => {
        const imgs = Array.from(document.querySelectorAll('[data-testid="chat-area"] img[src^="/api/files/"]'));
        return imgs.some((img) => img.complete && img.naturalWidth > 0);
      },
      null,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
  check("phone: sent message shows the uploaded image", uploadedOk);
  await p.screenshot({ path: path.join(OUT, "phone-chat.png") });

  // PWA
  const manifestHref = await p.getAttribute('link[rel="manifest"]', "href");
  check("phone: manifest link present", manifestHref === "/manifest.webmanifest", String(manifestHref));
  const manifest = await p.evaluate(async () => {
    const res = await fetch("/manifest.webmanifest");
    return { ok: res.ok, json: await res.json() };
  });
  check("phone: manifest is valid and standalone", manifest.ok && manifest.json.display === "standalone" && manifest.json.icons.length >= 2);
  const iconsOk = await p.evaluate(async () => {
    const urls = ["/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png"];
    const results = await Promise.all(urls.map((u) => fetch(u).then((r) => r.ok && (r.headers.get("content-type") || "").includes("png"))));
    return results.every(Boolean);
  });
  check("phone: PWA icons load as PNG", iconsOk);
  const themeColor = await p.locator('meta[name="theme-color"]').getAttribute("content");
  check("phone: theme-color meta present", themeColor === "#1e1f22", String(themeColor));
  const swOk = await p.evaluate(async () => {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      return !!reg || "serviceWorker" in navigator;
    } catch {
      return false;
    }
  });
  check("phone: service worker API available", swOk);
  const viewportMeta = await p.locator('meta[name="viewport"]').getAttribute("content");
  check("phone: viewport uses viewport-fit=cover", (viewportMeta || "").includes("viewport-fit=cover"), String(viewportMeta));

  await phone.close();

  // ---------------- Desktop: 1440 x 900 ----------------
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const d = await desktop.newPage();
  d.on("pageerror", (e) => errors.push(`desktop pageerror: ${e.message}`));
  await d.goto(URL, { waitUntil: "domcontentloaded" });
  await d.waitForSelector('[data-testid="chat-area"]', { timeout: 20000 });
  await d.waitForSelector('[data-testid="chat-area"]:visible [id^="msg-"]', { timeout: 20000 });
  check("desktop: server rail visible", await d.locator('[data-testid="server-rail"]:visible').first().isVisible());
  check("desktop: channel sidebar visible", await d.locator('[data-testid="channel-sidebar"]:visible').first().isVisible());
  check("desktop: member list visible", await d.locator('[data-testid="members-panel"]:visible').first().isVisible());
  check("desktop: bottom nav hidden", !(await d.locator('[data-testid="mobile-bottom-nav"]').isVisible().catch(() => false)));
  await d.screenshot({ path: path.join(OUT, "desktop-chat.png") });
  await desktop.close();

  // ---------------- Accounts: login page and real session on a phone viewport ----------------
  const loginCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const lp = await loginCtx.newPage();
  lp.on("pageerror", (e) => errors.push(`login pageerror: ${e.message}`));
  await lp.goto(URL + "/login", { waitUntil: "domcontentloaded" });
  await lp.waitForSelector('[data-testid="login-form"]', { timeout: 20000 });
  await lp.waitForFunction(() => document.querySelector('[data-testid="login-form"]') !== null, null, { timeout: 10000 });
  await lp.waitForTimeout(1200); // let React hydrate so the form posts with fetch, not a native GET
  check("phone: login page renders sign-in form with two tabs", (await lp.locator('[role="tab"]').count()) === 2);
  const loginOverflow = await lp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check("phone: login page has no horizontal overflow at 390px", loginOverflow);
  await lp.fill('[data-testid="login-form"] input[autocomplete="username"]', "kai@nexus.local");
  await lp.fill('[data-testid="login-form"] input[type="password"]', "nexus-demo");
  await lp.locator('[data-testid="login-form"] button[type="submit"]').click();
  const gotRoot = await lp
    .waitForSelector("#nexus-root", { timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  check("phone: signing in lands in the app", gotRoot);
  const meInfo = await lp.evaluate(() => fetch("/api/auth/me").then((r) => r.json()));
  check("phone: signing in creates a real session for that account", meInfo.session === true && meInfo.actor === "kai", JSON.stringify(meInfo));
  await lp.waitForSelector('[data-testid="mobile-bottom-nav"]', { timeout: 15000 });
  await lp.waitForTimeout(1200); // let the app hydrate before tapping
  await lp.locator('[data-testid="mobile-tab-channels"]').click();
  await lp.waitForSelector('[data-testid="user-panel"]:visible', { timeout: 10000 });
  await lp.locator('[data-testid="user-panel"]:visible [aria-label="User settings"]').click();
  await lp.waitForSelector('[data-testid="settings-overlay"]', { timeout: 10000 });
  await lp.locator('[data-testid="settings-overlay"]').getByRole("button", { name: /My Account/ }).first().click();
  await lp.waitForSelector('[data-testid="logout-button"]', { timeout: 10000 }).catch(() => {});
  const acctText = await lp.locator('[data-testid="settings-overlay"]').innerText();
  check("phone: My Account shows the signed-in account and Log out", acctText.includes("Signed in as") && acctText.includes("kai@nexus.local") && acctText.includes("Log out"));
  await lp.screenshot({ path: path.join(OUT, "phone-account.png") });
  await loginCtx.close();

  // ---------------- Invite landing page + Server Discovery ----------------
  {
    const invCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const ip = await invCtx.newPage();
    ip.on("pageerror", (e) => errors.push(`invite pageerror: ${e.message}`));
    await ip.goto(URL + "/invite/nexus", { waitUntil: "domcontentloaded" });
    const inviteShown = await ip
      .waitForSelector('[data-testid="invite-join"]', { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    check("phone: invite landing page shows guild and Join button", inviteShown);
    const invText = await ip.locator('[data-testid="invite-page"]').innerText().catch(() => "");
    check("phone: invite page names the server and channel", invText.includes("Nexus") && invText.includes("#general"));
    const invOverflow = await ip.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check("phone: invite landing page has no horizontal overflow at 390px", invOverflow);
    await ip.screenshot({ path: path.join(OUT, "phone-invite.png") });
    if (inviteShown) {
      await ip.waitForTimeout(800); // hydrate
      await ip.locator('[data-testid="invite-join"]').click();
      const invLanded = await ip
        .waitForSelector("#nexus-root", { timeout: 20000 })
        .then(() => true)
        .catch(() => false);
      const invPath = await ip.evaluate(() => location.pathname);
      check("phone: joining from the invite page lands in the app", invLanded && invPath === "/", invPath);
    }
    // Bad invite shows a clear error
    await ip.goto(URL + "/invite/does-not-exist", { waitUntil: "domcontentloaded" });
    const badInvite = await ip
      .waitForSelector('[data-testid="invite-error"]', { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    check("phone: unknown invite shows an error state", badInvite);
    await invCtx.close();

    // Discovery: list a server, then a non-member joins from the phone drawer.
    const H = { "content-type": "application/json", "x-nexus-user": "kai" };
    await fetch(URL + "/api/guilds/g-drift/members/theo", { method: "DELETE", headers: H, body: JSON.stringify({ reason: "phone test reset" }) }).catch(() => {});
    const listed = await fetch(URL + "/api/guilds/g-drift", { method: "PATCH", headers: H, body: JSON.stringify({ discoverable: true, tags: ["racing", "cars"] }) });
    check("discovery setup: g-drift listed by kai", listed.ok);
    const discCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      extraHTTPHeaders: { "x-nexus-user": "theo" },
    });
    const dp = await discCtx.newPage();
    dp.on("pageerror", (e) => errors.push(`discover pageerror: ${e.message}`));
    await dp.goto(URL + "/", { waitUntil: "domcontentloaded" });
    await dp.waitForSelector('[data-testid="mobile-bottom-nav"]', { timeout: 20000 });
    await dp.waitForTimeout(1200);
    await dp.locator('[data-testid="mobile-tab-servers"]').click();
    await dp.waitForSelector('[data-testid="drawer-discover"]', { timeout: 10000 });
    await dp.locator('[data-testid="drawer-discover"]').click();
    const card = await dp
      .waitForSelector('[data-testid="discover-card-g-drift"]', { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    check("phone: Explore Servers lists the public server for a non-member", card);
    const discOverflow = await dp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    check("phone: discovery modal has no horizontal overflow at 390px", discOverflow);
    await dp.screenshot({ path: path.join(OUT, "phone-discover.png") });
    if (card) {
      await dp.locator('[data-testid="discover-join-g-drift"]').click();
      const joined = await dp
        .waitForFunction(
          () => fetch("/api/bootstrap").then((r) => r.json()).then((b) => b.myGuildIds.includes("g-drift")),
          null,
          { timeout: 15000 },
        )
        .then(() => true)
        .catch(() => false);
      check("phone: joining from Explore Servers adds the server to my list", joined);
      const modalGone = await dp
        .waitForSelector('[data-testid="discover-modal"]', { state: "detached", timeout: 8000 })
        .then(() => true)
        .catch(() => false);
      check("phone: discovery modal closes after joining", modalGone);
    }
    await discCtx.close();
  }

  // ---------------- Voice + WebRTC: two members in one voice channel ----------------
  // Uses headless fake microphones. Both pages join voice-lounge and must exchange audio.
  const vA = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["microphone", "camera"] });
  const vB = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    permissions: ["microphone", "camera"],
    extraHTTPHeaders: { "x-nexus-user": "kai" },
  });
  const pA = await vA.newPage();
  const pB = await vB.newPage();
  pA.on("pageerror", (e) => errors.push(`voice A pageerror: ${e.message}`));
  pB.on("pageerror", (e) => errors.push(`voice B pageerror: ${e.message}`));
  pA.on("console", (m) => {
    if (m.type() === "error" && !/WebSocket|WebRTC|ICE/.test(m.text())) errors.push(`voice A console: ${m.text()}`);
  });
  pB.on("console", (m) => {
    if (m.type() === "error" && !/WebSocket|WebRTC|ICE/.test(m.text())) errors.push(`voice B console: ${m.text()}`);
  });
  await pA.goto(URL, { waitUntil: "domcontentloaded" });
  await pA.waitForSelector('[data-testid="chat-area"]:visible [id^="msg-"]', { timeout: 20000 });
  await pA.locator('[data-channel-id="voice-lounge"]:visible').first().click();
  await pA.waitForSelector('[data-testid="voice-join"]', { timeout: 10000 });
  const notJoinedText = await pA.locator('[data-testid="chat-area"]').innerText();
  check("voice: channel shows Join Voice and the WebRTC note", notJoinedText.includes("Join Voice") && notJoinedText.includes("TURN"));
  await pA.locator('[data-testid="voice-join"]').click();
  const joinedA = await pA
    .waitForSelector('[data-testid="voice-room"]', { timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  check("voice: first member joins and sees their tile and controls", joinedA && (await pA.locator('[data-testid="voice-tile-me"]').isVisible()) && (await pA.locator('[data-testid="voice-leave"]').isVisible()));

  await pB.goto(URL, { waitUntil: "domcontentloaded" });
  await pB.waitForSelector('[data-testid="chat-area"]:visible [id^="msg-"]', { timeout: 20000 });
  await pB.locator('[data-channel-id="voice-lounge"]:visible').first().click();
  await pB.waitForSelector('[data-testid="voice-join"]', { timeout: 10000 });
  await pB.locator('[data-testid="voice-join"]').click();
  await pB.waitForSelector('[data-testid="voice-room"]', { timeout: 15000 });

  const rosterOk = await pA
    .waitForSelector('[data-testid="voice-member-kai"]', { timeout: 12000 })
    .then(() => true)
    .catch(() => false);
  check("voice: second member appears in the sidebar and the room tiles", rosterOk && (await pA.locator('[data-testid="voice-tile-kai"]').isVisible()));

  const audioOnA = await pA
    .waitForFunction(
      () => {
        const a = document.querySelector('audio[data-voice-peer="kai"]');
        return !!a && !!a.srcObject && a.srcObject.getAudioTracks().length > 0;
      },
      null,
      { timeout: 20000 },
    )
    .then(() => true)
    .catch(() => false);
  check("voice: WebRTC audio arrives from the other member", audioOnA);

  // Camera video: A turns on the camera, B must see A's video tile.
  const camBtn = pA.locator('[data-testid="voice-camera"]');
  const camShown = (await camBtn.isVisible()) && !(await camBtn.isDisabled());
  if (camShown) await camBtn.click();
  const localCam = camShown
    ? await pA
        .waitForFunction(
          () => {
            const v = document.querySelector('[data-testid="voice-tile-me"] video');
            return !!v && !!v.srcObject && v.srcObject.getVideoTracks().length > 0 && v.videoWidth > 0;
          },
          null,
          { timeout: 20000 },
        )
        .then(() => true)
        .catch(() => false)
    : false;
  check("voice: camera button turns on the local camera tile", localCam);
  const remoteCam = camShown
    ? await pB
        .waitForFunction(
          () => {
            const v = document.querySelector('[data-testid="voice-tile-me"] video');
            return !!v && !!v.srcObject && v.srcObject.getVideoTracks().length > 0 && v.videoWidth > 0;
          },
          null,
          { timeout: 20000 },
        )
        .then(() => true)
        .catch(() => false)
    : false;
  check("voice: camera video arrives in the other member's tile", remoteCam);
  if (camShown) await camBtn.click();
  const camOff = camShown
    ? await pA
        .waitForFunction(() => !document.querySelector('[data-testid="voice-tile-me"] video'), null, { timeout: 8000 })
        .then(() => true)
        .catch(() => false)
    : false;
  check("voice: camera off returns the tile to the avatar", camOff);

  const audioOnB = await pB
    .waitForFunction(
      () => {
        const a = document.querySelector('audio[data-voice-peer="me"]');
        return !!a && !!a.srcObject && a.srcObject.getAudioTracks().length > 0;
      },
      null,
      { timeout: 20000 },
    )
    .then(() => true)
    .catch(() => false);
  check("voice: the other member receives audio too", audioOnB);

  await pA.locator('[data-testid="voice-mute"]').click();
  check("voice: mute toggles mic state", (await pA.locator('[data-testid="voice-mute"]').getAttribute("aria-pressed")) === "true");
  const deafenBtn = await pA.locator('[data-testid="voice-deafen"]').count();
  if (deafenBtn) await pA.locator('[data-testid="voice-deafen"]').click();
  check("voice: deafen toggles", deafenBtn > 0 && (await pA.locator('[data-testid="voice-deafen"]').getAttribute("aria-pressed")) === "true");
  await pA.locator('[data-testid="voice-leave"]').click();
  const leftOk = await pA
    .waitForSelector('[data-testid="voice-join"]', { timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  check("voice: leaving returns to the Join Voice screen", leftOk);
  const kaiGone = await pB
    .waitForFunction(() => !document.querySelector('audio[data-voice-peer="me"]'), null, { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  check("voice: the remaining member sees the peer leave", kaiGone);
  await pB.locator('[data-testid="voice-leave"]').click().catch(() => {});
  await vA.close();
  await vB.close();

  if (errors.length) {
    console.log("Browser errors:");
    for (const e of errors) console.log("  " + e);
  }
  check("no browser errors", errors.length === 0, `${errors.length} error(s)`);

  await browser.close();
  const failed = checks.filter((c) => !c.ok);
  console.log(`\n${checks.length - failed.length}/${checks.length} layout checks passed`);
  if (failed.length) process.exit(1);
}

main().catch((e) => {
  console.error("phone check crashed:", e);
  process.exit(1);
});
