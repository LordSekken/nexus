import { afterEach, beforeEach, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { NextRequest } from "next/server";
import { resetStore, getStore } from "@/lib/store";
import { subscribe } from "@/lib/events";
import { getVapidKeys } from "@/lib/push";

import { GET as keyGET } from "@/app/api/push/key/route";
import { POST as subPOST, DELETE as subDELETE } from "@/app/api/push/subscribe/route";
import { POST as messagesPOST } from "@/app/api/messages/route";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

async function call(handler: Handler, path: string, options: { method?: string; body?: unknown; user?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) headers["x-nexus-user"] = options.user;
  const req = new NextRequest(`http://127.0.0.1:3002${path}`, {
    method: options.method ?? "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const res = await handler(req, { params: Promise.resolve({}) });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data } as { status: number; data: any };
}

type Received = { url: string; headers: http.IncomingHttpHeaders; body: Buffer };

async function fakePushServer(status = 201) {
  const received: Received[] = [];
  let reply = status;
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      received.push({ url: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks) });
      res.writeHead(reply);
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    endpoint: (name: string) => `http://127.0.0.1:${port}/push/${name}`,
    received,
    setStatus: (s: number) => {
      reply = s;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** A browser-side subscription: P-256 key pair + 16-byte auth secret. */
function clientKeys() {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    ecdh,
    publicKey: ecdh.getPublicKey().toString("base64url"),
    auth: crypto.randomBytes(16).toString("base64url"),
    authBytes: Buffer.alloc(0),
  };
}

/** Decrypt an aes128gcm Web Push body with the browser's private key (RFC 8291). */
function decrypt(body: Buffer, privateKey: crypto.ECDH, uaPublic: Buffer, auth: Buffer): string {
  const salt = body.subarray(0, 16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const ct = body.subarray(21 + idlen);
  const shared = privateKey.computeSecret(asPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "utf8"), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, auth, keyInfo, 32));
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const tag = ct.subarray(ct.length - 16);
  const data = ct.subarray(0, ct.length - 16);
  const decipher = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(tag);
  const out = Buffer.concat([decipher.update(data), decipher.final()]);
  // strip the 0x02 last-record delimiter
  return out.subarray(0, out.length - 1).toString("utf8");
}

async function waitFor<T>(fn: () => T | undefined, ms = 3000): Promise<T | undefined> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 25));
  }
  return fn();
}

describe("Web push (VAPID + aes128gcm, no paid service)", () => {
  let push: Awaited<ReturnType<typeof fakePushServer>>;

  beforeEach(async () => {
    resetStore();
    push = await fakePushServer();
  });

  afterEach(async () => {
    await push.close();
  });

  it("saves a generated VAPID key pair in the data folder and serves the public key", async () => {
    const first = await call(keyGET as unknown as Handler, "/api/push/key", { method: "GET" });
    expect(first.status).toBe(200);
    expect(first.data.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    const second = await call(keyGET as unknown as Handler, "/api/push/key", { method: "GET" });
    expect(second.data.publicKey).toBe(first.data.publicKey);
    const fs = await import("node:fs");
    const path = await import("node:path");
    const file = path.join(process.env.NEXUS_DATA_DIR!, "push-keys.json");
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(saved.publicKey).toBe(first.data.publicKey);
    expect(saved.privateKey).toContain("BEGIN PRIVATE KEY");
  });

  it("subscribes a device, pushes a mention while the app is closed, and encrypts it for that device", async () => {
    const keys = clientKeys();
    const endpoint = push.endpoint("juno-1");
    const sub = await call(subPOST as unknown as Handler, "/api/push/subscribe", {
      body: { endpoint, keys: { p256dh: keys.publicKey, auth: keys.auth } },
      user: "juno",
    });
    expect(sub.status).toBe(200);
    expect(sub.data.subscriptions).toBe(1);

    // kai mentions juno in #general; juno has no open event stream -> push is sent
    const msg = await call(messagesPOST as unknown as Handler, "/api/messages", {
      body: { channelId: "general", text: "hey <@juno> push test" },
      user: "kai",
    });
    expect(msg.status).toBe(201);
    const got = await waitFor(() => push.received[0]);
    expect(got).toBeTruthy();
    const headers = got!.headers;
    expect(String(headers.authorization)).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[A-Za-z0-9_-]{87}$/);
    expect(String(headers["content-encoding"])).toBe("aes128gcm");
    expect(Number(headers.ttl)).toBeGreaterThan(0);
    // The VAPID JWT is signed by the server key and names the push service as audience
    const jwt = String(headers.authorization).match(/t=([^,]+)/)![1];
    const [h, p, sig] = jwt.split(".");
    const claims = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(claims.aud).toBe(`http://127.0.0.1:${new URL(endpoint).port}`);
    expect(claims.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
    const verifyKey = crypto.createPublicKey({ key: getPublicJwk(), format: "jwk" });
    const valid = crypto.verify("sha256", Buffer.from(`${h}.${p}`), { key: verifyKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
    expect(valid).toBe(true);

    // The device can decrypt the payload with its private key
    const plain = decrypt(got!.body, keys.ecdh, Buffer.from(keys.publicKey, "base64url"), Buffer.from(keys.auth, "base64url"));
    const payload = JSON.parse(plain);
    expect(payload.title).toContain("#general");
    expect(payload.body).toContain("push test");
    expect(payload.url).toBe("/#general");
    expect(payload.tag).toBeTruthy();
  });

  it("does not push while the user has the app open (live event stream)", async () => {
    const keys = clientKeys();
    await call(subPOST as unknown as Handler, "/api/push/subscribe", {
      body: { endpoint: push.endpoint("juno-open"), keys: { p256dh: keys.publicKey, auth: keys.auth } },
      user: "juno",
    });
    const off = subscribe("juno", () => {});
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "open app <@juno>" }, user: "kai" });
    await new Promise((r) => setTimeout(r, 400));
    expect(push.received.length).toBe(0);
    off();
    // after the app closes (stream ends), the next mention pushes
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "general", text: "closed app <@juno>" }, user: "kai" });
    const got = await waitFor(() => push.received[0]);
    expect(got).toBeTruthy();
  });

  it("pushes direct messages too, and removes dead subscriptions (410 Gone)", async () => {
    const keys = clientKeys();
    const dmKeys = clientKeys();
    await call(subPOST as unknown as Handler, "/api/push/subscribe", {
      body: { endpoint: push.endpoint("juno-dm"), keys: { p256dh: dmKeys.publicKey, auth: dmKeys.auth } },
      user: "juno",
    });
    await call(subPOST as unknown as Handler, "/api/push/subscribe", {
      body: { endpoint: push.endpoint("juno-dm-2"), keys: { p256dh: keys.publicKey, auth: keys.auth } },
      user: "juno",
    });
    expect(getStore().pushSubscriptions.filter((p) => p.userId === "juno")).toHaveLength(2);
    // kai sends a DM to juno (seed channel dm-kai has me+kai; juno is not in it, so use group: create via /api/messages on a new DM not needed -
    // use the seeded dm-juno channel: me <-> juno, sender "me" writes to juno)
    const dm = await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "dm-juno", text: "dm push test" }, user: "me" });
    expect(dm.status).toBe(201);
    const got = await waitFor(() => push.received[0]);
    expect(got).toBeTruthy();
    const firstPlain = JSON.parse(decrypt(got!.body, dmKeys.ecdh, Buffer.from(dmKeys.publicKey, "base64url"), Buffer.from(dmKeys.auth, "base64url")));
    expect(firstPlain.body).toContain("dm push test");
    expect(firstPlain.url).toBe("/#dm-juno");

    // push service now says the subscription is gone -> removed after the next send
    push.setStatus(410);
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "dm-juno", text: "second dm" }, user: "me" });
    const gone = await waitFor(() => (getStore().pushSubscriptions.some((p) => p.endpoint.endsWith("juno-dm")) ? undefined : true));
    expect(gone).toBe(true);
    expect(getStore().pushSubscriptions.filter((p) => p.userId === "juno")).toHaveLength(0);
    // and a fresh DM with no subscriptions makes no request
    const before = push.received.length;
    await call(messagesPOST as unknown as Handler, "/api/messages", { body: { channelId: "dm-juno", text: "third dm" }, user: "me" });
    await new Promise((r) => setTimeout(r, 300));
    expect(push.received.length).toBe(before);
  });

  it("validates subscriptions and can unsubscribe", async () => {
    const keys = clientKeys();
    const bad = await call(subPOST as unknown as Handler, "/api/push/subscribe", {
      body: { endpoint: "http://example.com/push", keys: { p256dh: keys.publicKey, auth: keys.auth } },
      user: "juno",
    });
    expect(bad.status).toBe(400);
    const badKeys = await call(subPOST as unknown as Handler, "/api/push/subscribe", {
      body: { endpoint: push.endpoint("x"), keys: { p256dh: "short", auth: keys.auth } },
      user: "juno",
    });
    expect(badKeys.status).toBe(400);
    const missing = await call(subPOST as unknown as Handler, "/api/push/subscribe", { body: {}, user: "juno" });
    expect(missing.status).toBe(400);

    const endpoint = push.endpoint("juno-remove");
    const ok = await call(subPOST as unknown as Handler, "/api/push/subscribe", {
      body: { endpoint, keys: { p256dh: keys.publicKey, auth: keys.auth } },
      user: "juno",
    });
    expect(ok.data.subscriptions).toBe(1);
    // re-subscribing the same endpoint replaces it (no duplicate)
    const again = await call(subPOST as unknown as Handler, "/api/push/subscribe", {
      body: { endpoint, keys: { p256dh: keys.publicKey, auth: keys.auth } },
      user: "juno",
    });
    expect(again.data.subscriptions).toBe(1);
    // another user's subscription is separate
    await call(subPOST as unknown as Handler, "/api/push/subscribe", {
      body: { endpoint: push.endpoint("kai-1"), keys: { p256dh: keys.publicKey, auth: keys.auth } },
      user: "kai",
    });
    const removed = await call(subDELETE as unknown as Handler, "/api/push/subscribe", { method: "DELETE", body: { endpoint }, user: "juno" });
    expect(removed.status).toBe(200);
    expect(removed.data.subscriptions).toBe(0);
    expect(getStore().pushSubscriptions.filter((p) => p.userId === "kai")).toHaveLength(1);
    noteAuthNotLeaked(removed.data);
  });
});

function noteAuthNotLeaked(data: unknown) {
  expect(JSON.stringify(data)).not.toContain("p256dh");
  expect(JSON.stringify(data)).not.toContain("auth");
}

/** Rebuild the server's raw public key as a JWK for signature checking. */
function getPublicJwk(): crypto.JsonWebKey {
  // The VAPID public key is served as base64url uncompressed point; convert to JWK.
  const raw = Buffer.from(getVapidKeys().publicKey, "base64url");
  return { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33, 65).toString("base64url") };
}
