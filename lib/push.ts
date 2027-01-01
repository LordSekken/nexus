import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Web Push (RFC 8030 + RFC 8291 aes128gcm + VAPID RFC 8292) with Node's built-in crypto.
 * No paid service and no extra packages: the VAPID key pair is generated on first use and
 * saved in <data dir>/push-keys.json.
 */

export type VapidKeys = { publicKey: string; privateKey: string };

function keysFile(): string {
  const dir = process.env.NEXUS_DATA_DIR || path.join(process.cwd(), "data");
  return path.join(dir, "push-keys.json");
}

let cache: VapidKeys | null = null;

export function getVapidKeys(): VapidKeys {
  if (cache && !process.env.NEXUS_DATA_DIR) return cache;
  const file = keysFile();
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as VapidKeys;
    if (raw.publicKey && raw.privateKey) {
      cache = raw;
      return raw;
    }
  } catch {
    /* generate below */
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  const rawPub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]).toString("base64url");
  const keys: VapidKeys = {
    publicKey: rawPub,
    privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(keys, null, 2), { mode: 0o600 });
  } catch {
    /* read-only disk: keys live in memory for this process */
  }
  cache = keys;
  return keys;
}

function vapidHeader(endpoint: string, keys: VapidKeys): string {
  const aud = new URL(endpoint).origin;
  const header = Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:admin@nexus.local" }),
  ).toString("base64url");
  const sig = crypto
    .sign("sha256", Buffer.from(`${header}.${payload}`), { key: keys.privateKey, dsaEncoding: "ieee-p1363" })
    .toString("base64url");
  return `vapid t=${header}.${payload}.${sig}, k=${keys.publicKey}`;
}

/** Encrypt a payload for one subscription (aes128gcm, single record up to 3993 bytes). */
export function encryptPayload(plaintext: string, p256dh: string, auth: string): Buffer {
  const uaPublic = Buffer.from(p256dh, "base64url");
  if (uaPublic.length !== 65) throw new Error("p256dh must be a 65-byte uncompressed P-256 key");
  const authSecret = Buffer.from(auth, "base64url");
  if (authSecret.length !== 16) throw new Error("auth must be 16 bytes");
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "utf8"), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, authSecret, keyInfo, 32));
  const salt = crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const body = Buffer.concat([Buffer.from(plaintext, "utf8"), Buffer.from([2])]);
  const ct = Buffer.concat([cipher.update(body), cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096, 0);
  const header = Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic]);
  return Buffer.concat([header, ct]);
}

export type PushResult = { ok: boolean; status: number; gone: boolean };

/** Send one Web Push message. 404/410 means the subscription is dead and should be removed. */
export async function sendWebPush(
  subscription: { endpoint: string; p256dh: string; auth: string },
  plaintext: string,
  options: { ttl?: number; urgent?: boolean } = {},
): Promise<PushResult> {
  const keys = getVapidKeys();
  const body = encryptPayload(plaintext, subscription.p256dh, subscription.auth);
  const res = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: vapidHeader(subscription.endpoint, keys),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(options.ttl ?? 600),
      Urgency: options.urgent ? "high" : "normal",
    },
    body: new Uint8Array(body),
    signal: AbortSignal.timeout(8000),
  });
  return { ok: res.status >= 200 && res.status < 300, status: res.status, gone: res.status === 404 || res.status === 410 };
}
