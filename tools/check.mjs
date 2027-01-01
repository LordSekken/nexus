// One command to run every check: typecheck, unit/API tests, production build,
// the real end-to-end test and the phone layout check.
//   npm run check
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const URL = process.env.NEXUS_URL || "http://127.0.0.1:3002";
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const isWin = process.platform === "win32";

function run(label, cmd, args, extraEnv = {}) {
  console.log(`\n=== ${label} ===`);
  const started = Date.now();
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    env: { ...process.env, ...extraEnv },
    stdio: "inherit",
    shell: isWin,
  });
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  const ok = res.status === 0;
  console.log(`=== ${label}: ${ok ? "PASS" : "FAIL"} (${secs}s) ===`);
  return ok;
}

async function serverUp() {
  try {
    const r = await fetch(`${URL}/api/bootstrap`, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await serverUp()) return "already running on 3002";
  console.log("\ncheck: no server on 3002, starting `next start`…");
  const child = isWin
    ? spawn("cmd.exe", ["/c", "npx next start -p 3002 -H 127.0.0.1"], {
        cwd: ROOT,
        env: process.env,
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      })
    : spawn(npx, ["next", "start", "-p", "3002", "-H", "127.0.0.1"], {
        cwd: ROOT,
        env: process.env,
        detached: true,
        stdio: "ignore",
      });
  child.unref();
  const started = Date.now();
  while (Date.now() - started < 40000) {
    await new Promise((r) => setTimeout(r, 500));
    if (await serverUp()) return "started on 3002";
  }
  throw new Error("server did not come up on 3002");
}

function stopListener() {
  // `next build` rewrites .next, which breaks a running dev server. Stop whatever listens on 3002 first;
  // a production server is started again after the build for the e2e and phone checks.
  if (!isWin) {
    try {
      spawnSync("bash", ["-lc", "lsof -ti tcp:3002 | xargs -r kill"], { stdio: "ignore" });
    } catch {
      /* ignore */
    }
    return;
  }
  spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      "Get-NetTCPConnection -LocalPort 3002 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { taskkill /F /T /PID $_ | Out-Null }",
    ],
    { stdio: "ignore" },
  );
}

const results = [];
results.push(["typecheck", run("typecheck", npx, ["tsc", "--noEmit"])]);
results.push(["tests (vitest)", run("tests (vitest)", npx, ["vitest", "run"])]);
if (await serverUp()) {
  console.log("");
  console.log("check: stopping the server on 3002 before the build (next build rewrites .next)");
  stopListener();
  await new Promise((r) => setTimeout(r, 1000));
}
const built = run("build", npx, ["next", "build"]);
results.push(["build", built]);
if (built) {
  try {
    const note = await ensureServer();
    console.log(`\n=== server: ${note} ===`);
    results.push(["e2e", run("e2e (real accounts + bot gateway)", "node", ["tests/e2e.mjs"])]);
    results.push(["phone", run("phone layout check", "node", ["tests/phone.mjs"])]);
    results.push(["screens", run("screenshot pass (batch 11 screens)", "node", ["tests/screens.mjs"])]);
  } catch (e) {
    console.error("check: server error:", e.message);
    results.push(["server", false]);
  }
} else {
  console.log("\ncheck: build failed, skipping e2e and phone checks");
}

console.log("\n===== check summary =====");
for (const [name, ok] of results) console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
const failed = results.filter(([, ok]) => !ok).map(([n]) => n);
if (failed.length) {
  console.log(`check FAILED: ${failed.join(", ")}`);
  process.exit(1);
}
console.log("check PASSED: everything is green");
