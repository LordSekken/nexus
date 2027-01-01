// Free https address for Nexus on your phone: a Cloudflare quick tunnel to 127.0.0.1:3002.
//   npm run tunnel            start the tunnel, print the https address, stay open
//   npm run tunnel:check      start a tunnel, check the https page loads and the service worker
//                             registers in headless Edge, then stop (for testing)
// No Cloudflare account is needed. cloudflared is used from this PC if it is there,
// otherwise it is downloaded once to D:\Dev\nexus\.tools.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = 3002;
const TARGET = `http://127.0.0.1:${PORT}`;
const TOOLS = path.join(ROOT, ".tools");
const isWin = process.platform === "win32";
const CHECK = process.argv.includes("--check");
const URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

function findOnPath() {
  const res = spawnSync(isWin ? "where" : "which", ["cloudflared"], { encoding: "utf8" });
  if (res.status === 0) {
    const first = (res.stdout || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0];
    if (first && fs.existsSync(first)) return first;
  }
  return null;
}

function findCloudflared() {
  const local = path.join(TOOLS, isWin ? "cloudflared.exe" : "cloudflared");
  const candidates = [
    process.env.CLOUDFLARED_PATH,
    local,
    findOnPath(),
    isWin ? "C:\\Program Files (x86)\\cloudflared\\cloudflared.exe" : null,
    isWin ? "C:\\Program Files\\cloudflared\\cloudflared.exe" : null,
    isWin && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Links", "cloudflared.exe") : null,
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      /* ignore */
    }
  }
  return null;
}

async function downloadCloudflared() {
  const asset = isWin ? "cloudflared-windows-amd64.exe" : process.platform === "darwin" ? "cloudflared-darwin-amd64.tgz" : "cloudflared-linux-amd64";
  const dest = path.join(TOOLS, isWin ? "cloudflared.exe" : "cloudflared");
  fs.mkdirSync(TOOLS, { recursive: true });
  let url = `https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`;
  try {
    const rel = await fetch("https://api.github.com/repos/cloudflare/cloudflared/releases/latest", {
      headers: { "User-Agent": "nexus-tunnel" },
      signal: AbortSignal.timeout(10000),
    });
    if (rel.ok) {
      const data = await rel.json();
      const found = (data.assets || []).find((a) => a.name === asset);
      if (found?.browser_download_url) url = found.browser_download_url;
    }
  } catch {
    /* fall back to the latest/download URL */
  }
  console.log(`tunnel: downloading cloudflared to ${dest} ...`);
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`cloudflared download failed: HTTP ${res.status} from ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (asset.endsWith(".tgz")) {
    const tgz = path.join(TOOLS, "cloudflared.tgz");
    fs.writeFileSync(tgz, buf);
    spawnSync("tar", ["-xzf", tgz, "-C", TOOLS], { stdio: "inherit" });
    fs.rmSync(tgz, { force: true });
  } else {
    fs.writeFileSync(dest, buf);
  }
  if (!isWin) fs.chmodSync(dest, 0o755);
  return dest;
}

async function serverUp() {
  try {
    const r = await fetch(`${TARGET}/api/bootstrap`, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

function stopListener() {
  if (!isWin) return;
  spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      `Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { taskkill /F /T /PID $_ | Out-Null }`,
    ],
    { stdio: "ignore" },
  );
}

async function ensureServer() {
  if (await serverUp()) return;
  console.log(`tunnel: Nexus is not on port ${PORT}, starting it ...`);
  const child = isWin
    ? spawn("cmd.exe", ["/c", `npx next start -p ${PORT} -H 127.0.0.1`], { cwd: ROOT, env: process.env, detached: true, stdio: "ignore", windowsHide: true })
    : spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], { cwd: ROOT, env: process.env, detached: true, stdio: "ignore" });
  child.unref();
  const start = Date.now();
  while (Date.now() - start < 40000) {
    await new Promise((r) => setTimeout(r, 500));
    if (await serverUp()) return;
  }
  if (fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
    console.log("tunnel: run `npm run build` first, then `npm run tunnel`.");
  }
  throw new Error(`server did not start on port ${PORT}`);
}

function startTunnel(bin) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ["tunnel", "--url", TARGET, "--no-autoupdate"], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let buf = "";
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        try {
          child.kill();
        } catch {
          /* ignore */
        }
        reject(new Error("cloudflared did not print an https address in 45 s. Check the internet connection and run again."));
      }
    }, 45000);
    const onData = (chunk) => {
      buf += chunk.toString();
      const m = buf.match(URL_RE);
      if (m && !done) {
        done = true;
        clearTimeout(timer);
        resolve({ url: m[0], child });
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("error", (e) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        reject(new Error(`could not run cloudflared: ${e.message}`));
      }
    });
    child.on("exit", (code) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        reject(new Error(`cloudflared exited with code ${code} before printing an address`));
      }
    });
  });
}

async function waitForPublic(url) {
  const start = Date.now();
  let last = "";
  while (Date.now() - start < 40000) {
    try {
      const res = await fetch(`${url}/api/bootstrap`, { signal: AbortSignal.timeout(8000) });
      const text = await res.text();
      if (res.ok && text.includes("members")) return true;
      last = `HTTP ${res.status}`;
    } catch (e) {
      last = e.message;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  console.log(`tunnel: the https address did not answer in time (${last})`);
  return false;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function checkInBrowser(url) {
  const { chromium } = await import("playwright-core");
  const attempts = [];
  if (isWin) attempts.push({ channel: "msedge" }, { channel: "chrome" });
  attempts.push({});
  let browser;
  for (const opt of attempts) {
    try {
      browser = await chromium.launch({ headless: true, ...opt });
      break;
    } catch {
      /* try next */
    }
  }
  if (!browser) {
    console.log("tunnel: no browser for the headless check (skipped)");
    return false;
  }
  let ok = true;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const t0 = Date.now();
  const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  console.log(`tunnel: check https page loads - ${res?.status()} in ${Date.now() - t0} ms`);
  ok = ok && res?.status() === 200;
  const secure = await page.evaluate(() => window.isSecureContext);
  console.log(`tunnel: check secure context (needed for install and push) - ${secure}`);
  ok = ok && secure === true;
  await page.waitForSelector('[data-testid="chat-area"]', { timeout: 30000 });
  console.log("tunnel: check Nexus app loads over https - ok");
  const sw = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return { ok: false, why: "no serviceWorker" };
    try {
      const reg = await navigator.serviceWorker.ready;
      const active = reg.active || reg.waiting || reg.installing;
      return { ok: !!active, scope: reg.scope, state: active?.state, script: active?.scriptURL };
    } catch (e) {
      return { ok: false, why: String(e) };
    }
  });
  console.log(`tunnel: check service worker registers over https - ${JSON.stringify(sw)}`);
  ok = ok && sw.ok === true;
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    if (!link) return { ok: false, why: "no manifest link" };
    const r = await fetch(link.getAttribute("href"));
    const j = await r.json();
    return { ok: r.ok && j.display === "standalone" && (j.icons || []).length >= 2, name: j.name, icons: (j.icons || []).length };
  });
  console.log(`tunnel: check web manifest - ${JSON.stringify(manifest)}`);
  ok = ok && manifest.ok === true;
  if (errors.length) console.log(`tunnel: browser errors on the https page: ${errors.slice(0, 3).join(" | ")}`);
  await browser.close();
  return ok;
}

async function main() {
  if (!(await serverUp())) {
    // The tunnel only forwards; keep the server on 3002 alive. In --check mode the server on 3002
    // is restarted after the check because npm run check stops it.
    await ensureServer();
  }
  let bin = findCloudflared();
  if (!bin) bin = await downloadCloudflared();
  console.log(`tunnel: cloudflared = ${bin}`);
  const { url, child } = await startTunnel(bin);
  const stop = () => {
    try {
      if (isWin) spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { stdio: "ignore" });
      else child.kill("SIGTERM");
    } catch {
      /* ignore */
    }
  };
  process.on("SIGINT", () => {
    stop();
    process.exit(0);
  });
  console.log("\n============================================================");
  console.log(`  Nexus https address:  ${url}`);
  console.log("============================================================");
  console.log("  Open this address in Chrome on your phone.");
  console.log("  Then: menu -> Add to Home screen / Install app.");
  console.log("  Keep this window open: closing it ends the address.");
  console.log("  Press Ctrl+C to stop the tunnel.\n");
  if (!CHECK) return;

  if (!(await waitForPublic(url))) {
    stop();
    process.exit(1);
  }
  console.log("tunnel: the https address answers from the public internet - ok");
  const ok = await checkInBrowser(url);
  stop();
  console.log(ok ? "tunnel check PASSED" : "tunnel check FAILED");
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  console.error("tunnel:", e.message);
  process.exit(1);
});
