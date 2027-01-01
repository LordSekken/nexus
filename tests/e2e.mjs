// End-to-end check against a real HTTP server on 127.0.0.1:3002.
// - Starts `next start` itself when nothing is listening on 3002 (clean temp data dir).
// - Creates two real accounts with invite-code sign-up and real session cookies.
// - Sends a message in a visible channel and proves permission denials in a hidden one.
// - Runs a bot through the SSE gateway with its bearer token.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.NEXUS_URL || "http://127.0.0.1:3002";
const ROOT = path.resolve(import.meta.dirname, "..");
let passed = 0;
let failed = 0;
const failures = [];
function check(name, ok, detail) {
  if (ok) {
    passed++;
    console.log(`PASS e2e: ${name}`);
  } else {
    failed++;
    failures.push(`${name} — ${detail ?? ""}`);
    console.log(`FAIL e2e: ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function up() {
  try {
    const r = await fetch(`${URL}/api/bootstrap`, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

let server = null;
const tempDir = path.join(ROOT, "data", `e2e-${process.pid}`);
async function ensureServer() {
  if (await up()) return false;
  fs.mkdirSync(tempDir, { recursive: true });
  const isWin = process.platform === "win32";
  server = isWin
    ? spawn("cmd.exe", ["/c", "npx next start -p 3002 -H 127.0.0.1"], {
        cwd: ROOT,
        env: { ...process.env, NEXUS_DATA_DIR: tempDir },
        stdio: "ignore",
        windowsHide: true,
      })
    : spawn("npx", ["next", "start", "-p", "3002", "-H", "127.0.0.1"], {
        cwd: ROOT,
        env: { ...process.env, NEXUS_DATA_DIR: tempDir },
        stdio: "ignore",
      });
  const started = Date.now();
  while (Date.now() - started < 45000) {
    await new Promise((r) => setTimeout(r, 500));
    if (await up()) return true;
  }
  throw new Error("server did not start on 127.0.0.1:3002");
}

async function stopServer() {
  if (!server) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      server.kill("SIGTERM");
    }
  } catch {
    /* ignore */
  }
  await new Promise((r) => setTimeout(r, 500));
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

function cookieFrom(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""];
  for (const c of raw) {
    const m = /nexus_session=([a-f0-9]+)/.exec(c ?? "");
    if (m) return `nexus_session=${m[1]}`;
  }
  return "";
}

async function api(method, p, { body, cookie, token } = {}) {
  const headers = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${URL}${p}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* no body */
  }
  return { status: res.status, data, res };
}

async function main() {
  const startedOwn = await ensureServer();
  console.log(`e2e: ${startedOwn ? "started its own server on 3002" : "using the server already on 3002"}`);

  const ts = Date.now();
  // --- 1. Two real accounts via invite-code sign-up ---
  const a = await api("POST", "/api/auth/signup", {
    body: { name: `E2E Alpha ${ts}`, email: `e2e-alpha-${ts}@test.local`, password: "e2e-pass-123", inviteCode: "nexus" },
  });
  const cookieA = cookieFrom(a.res);
  check("signup creates real account A with a session cookie", a.status === 201 && !!cookieA, `${a.status} ${JSON.stringify(a.data)}`);
  const b = await api("POST", "/api/auth/signup", {
    body: { name: `E2E Bravo ${ts}`, email: `e2e-bravo-${ts}@test.local`, password: "e2e-pass-123", inviteCode: "nexus" },
  });
  const cookieB = cookieFrom(b.res);
  check("signup creates real account B with a different session cookie", b.status === 201 && !!cookieB && cookieB !== cookieA, `${b.status}`);

  const badLogin = await api("POST", "/api/auth/login", { body: { login: `e2e-alpha-${ts}@test.local`, password: "wrong-password" } });
  check("login with the wrong password is refused", badLogin.status === 401);
  const reLogin = await api("POST", "/api/auth/login", { body: { login: `e2e-alpha-${ts}@test.local`, password: "e2e-pass-123" } });
  const cookieA2 = cookieFrom(reLogin.res);
  check("login with the right password gives a fresh session", reLogin.status === 200 && !!cookieA2 && cookieA2 !== cookieA);

  const meA = await api("GET", "/api/auth/me", { cookie: cookieA });
  const meB = await api("GET", "/api/auth/me", { cookie: cookieB });
  check("sessions identify account A and B separately", meA.data.actor !== meB.data.actor && meA.data.session === true && meB.data.session === true, `${meA.data.actor} vs ${meB.data.actor}`);

  const bootA = await api("GET", "/api/bootstrap", { cookie: cookieA });
  check("account A is a normal member of the Nexus server", (bootA.data.myGuildIds ?? []).includes("g-nexus") && !(bootA.data.guildPermissions?.["g-nexus"] ?? []).includes("ADMINISTRATOR"));

  // --- 2. Message in a channel A can see; denials in one they cannot ---
  const innocent = await api("GET", "/api/messages?channelId=mod-chat", { cookie: cookieA });
  check("A cannot read the staff channel mod-chat", innocent.status === 403, `status ${innocent.status}`);
  const denied = await api("POST", "/api/messages", { body: { channelId: "mod-chat", text: "should be blocked" }, cookie: cookieA });
  check("A cannot post in mod-chat", denied.status === 403, `status ${denied.status}`);
  const denyOther = await api("POST", "/api/guilds/g-nexus/roles", { body: { name: "Hacked" }, cookie: cookieB });
  check("B cannot create roles", denyOther.status === 403, `status ${denyOther.status}`);

  const text = `e2e hello from A ${ts}`;
  const sent = await api("POST", "/api/messages", { body: { channelId: "general", text }, cookie: cookieA });
  check("A sends a message in #general", sent.status === 201 && sent.data.message?.text === text, `status ${sent.status}`);
  const listB = await api("GET", "/api/messages?channelId=general", { cookie: cookieB });
  check("B sees A's message in #general", listB.status === 200 && (listB.data.messages ?? []).some((m) => m.text === text));
  const sentB = await api("POST", "/api/messages", { body: { channelId: "general", text: `e2e reply from B ${ts}` }, cookie: cookieB });
  check("B can post in #general", sentB.status === 201);
  const listA = await api("GET", "/api/messages?channelId=general", { cookie: cookieA });
  check("A sees B's message with B's identity", (listA.data.messages ?? []).some((m) => m.text === `e2e reply from B ${ts}` && m.authorId === meB.data.actor));

  // --- 3. Bot through the gateway with its token ---
  const admin = await api("POST", "/api/auth/login", { body: { login: "kai@nexus.local", password: "nexus-demo" } });
  const cookieAdmin = cookieFrom(admin.res);
  check("admin (kai) signs in with the seeded account", admin.status === 200 && !!cookieAdmin);

  const botRes = await api("POST", "/api/bots", { body: { name: `E2E Bot ${ts}`, guildId: "g-nexus" }, cookie: cookieAdmin });
  const bot = botRes.data.bot;
  check("admin creates a bot with a token", botRes.status === 201 && !!bot?.token, JSON.stringify(botRes.data));

  const badToken = await api("GET", "/api/events", { token: "not-a-real-token" });
  check("gateway rejects an invalid bot token with 401", badToken.status === 401, `status ${badToken.status}`);
  const handshake = await api("GET", "/api/bot/me", { token: bot.token });
  check("bot handshake works with the bearer token", handshake.status === 200 && handshake.data.bot?.id === bot.id);

  // Open the SSE gateway and read frames in the background.
  const ctrl = new AbortController();
  const frames = [];
  let frameWaiters = [];
  const notifyFrame = () => {
    for (const w of frameWaiters) w();
    frameWaiters = [];
  };
  const sse = await fetch(`${URL}/api/events`, {
    headers: { authorization: `Bearer ${bot.token}`, accept: "text/event-stream" },
    signal: ctrl.signal,
  });
  check("bot opens the SSE gateway (200 text/event-stream)", sse.status === 200 && (sse.headers.get("content-type") ?? "").includes("text/event-stream"));
  const reader = sse.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const pump = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const event = /^event: (.+)$/m.exec(chunk)?.[1];
          const dataLine = /^data: (.+)$/m.exec(chunk)?.[1];
          if (!event) continue;
          let data = null;
          if (dataLine) {
            try {
              data = JSON.parse(dataLine);
            } catch {
              data = null;
            }
          }
          frames.push({ event, data });
          notifyFrame();
        }
      }
    } catch {
      /* aborted at the end */
    }
  })();
  const waitFor = async (pred, ms = 6000) => {
    const end = Date.now() + ms;
    for (;;) {
      const hit = frames.find(pred);
      if (hit) return hit;
      const left = end - Date.now();
      if (left <= 0) return null;
      await new Promise((resolve) => {
        const t = setTimeout(resolve, Math.min(left, 250));
        frameWaiters.push(() => {
          clearTimeout(t);
          resolve();
        });
      });
    }
  };

  const ready = await waitFor((f) => f.event === "ready", 6000);
  check("bot receives the gateway ready frame", !!ready && (ready.data?.actor === bot.id || ready.data?.bot?.id === bot.id), JSON.stringify(ready?.data ?? null).slice(0, 200));

  const ping = `e2e bot ping ${ts}`;
  await api("POST", "/api/messages", { body: { channelId: "general", text: ping }, cookie: cookieA });
  const createFrame = await waitFor(
    (f) => f.event === "nexus" && f.data?.type === "message.create" && f.data?.data?.message?.text === ping,
    6000,
  );
  check("bot gateway pushes a message.create event without polling", !!createFrame, JSON.stringify(frames.map((f) => f.data?.type ?? f.event)));

  const botSend = await api("POST", "/api/messages", { body: { channelId: "general", text: `e2e pong from bot ${ts}` }, token: bot.token });
  check("bot sends a message with its bearer token", botSend.status === 201 && botSend.data.message?.authorId === bot.id, `status ${botSend.status}`);
  const botDenied = await api("POST", "/api/messages", { body: { channelId: "mod-chat", text: "bot in staff" }, token: bot.token });
  check("bot is denied in a channel it cannot see", botDenied.status === 403, `status ${botDenied.status}`);
  const viewA = await api("GET", "/api/messages?channelId=general", { cookie: cookieA });
  check("A sees the bot's reply in #general", (viewA.data.messages ?? []).some((m) => m.text === `e2e pong from bot ${ts}` && m.authorId === bot.id));

  ctrl.abort();
  await pump.catch(() => {});
  await api("DELETE", `/api/bots?id=${encodeURIComponent(bot.id)}`, { cookie: cookieAdmin }).catch(() => {});
  await stopServer();
}

main()
  .catch(async (e) => {
    failed++;
    failures.push(`crashed: ${e?.stack || e}`);
    console.error("e2e crashed:", e);
    await stopServer();
  })
  .finally(() => {
    console.log(`${passed}/${passed + failed} e2e checks passed`);
    if (failed > 0) {
      console.log("failures:\n" + failures.join("\n"));
      process.exit(1);
    }
    process.exit(0);
  });
