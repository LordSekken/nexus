// Generates the PWA icons (purple rounded square with a white N).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y, size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
function inRounded(x, y, size, r) {
  const nx = Math.min(x, size - 1 - x), ny = Math.min(y, size - 1 - y);
  if (nx >= r || ny >= r) return true;
  const dx = r - nx, dy = r - ny;
  return dx * dx + dy * dy <= r * r;
}
function inN(x, y, size) {
  // N made from two vertical bars and a diagonal, in a centred box
  const bx = size * 0.3, by = size * 0.28, bw = size * 0.4, bh = size * 0.44;
  if (x < bx || x > bx + bw || y < by || y > by + bh) return false;
  const u = (x - bx) / bw, v = (y - by) / bh;
  const bar = bw * 0.18;
  if (x < bx + bar || x > bx + bw - bar) return true;
  // diagonal from bottom-left to top-right: x = bx + bar + (1 - v) * (bw - 2*bar) ... thickness
  const line = bx + bar + (1 - v) * (bw - 2 * bar);
  return Math.abs(x - (line + (1 - v) * 0)) <= bar * 0.62;
}
function make(size, maskable) {
  const pad = maskable ? size * 0.12 : 0;
  return png(size, (x, y) => {
    const scale = size - 2 * pad;
    const lx = x - pad, ly = y - pad;
    if (maskable) {
      // full-bleed background for maskable icons
      if (inN(lx, ly, scale)) return [255, 255, 255, 255];
      return [88, 101, 242, 255];
    }
    const r = size * 0.22;
    if (!inRounded(x, y, size, r)) return [0, 0, 0, 0];
    if (inN(lx, ly, scale)) return [255, 255, 255, 255];
    // subtle vertical shade
    const t = y / size;
    return [88, 101 - Math.round(8 * t), 242 - Math.round(10 * t), 255];
  });
}
const dir = path.resolve("public/icons");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "icon-192.png"), make(192, false));
fs.writeFileSync(path.join(dir, "icon-512.png"), make(512, false));
fs.writeFileSync(path.join(dir, "maskable-512.png"), make(512, true));
console.log("icons written");
