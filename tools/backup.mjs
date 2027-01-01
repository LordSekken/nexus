// Backup everything Nexus keeps on disk into one zip: the database (data/store.json),
// push keys and uploaded files (data/uploads). No dependencies.
//   npm run backup                 -> backups/nexus-backup-<date>-<time>.zip
//   npm run backup -- --out x.zip  -> write to x.zip
// Restore with `npm run restore` (see docs/backup.md).
import fs from "node:fs";
import path from "node:path";
import { createZip, stamp, walkFiles } from "./backup-lib.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA_DIR = process.env.NEXUS_DATA_DIR || path.join(ROOT, "data");
const BACKUP_DIR = process.env.NEXUS_BACKUP_DIR || path.join(ROOT, "backups");

function argValue(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : null;
}

function main() {
  const store = path.join(DATA_DIR, "store.json");
  if (!fs.existsSync(store)) {
    console.error(`backup: no database at ${store}. Start Nexus once first, or set NEXUS_DATA_DIR.`);
    process.exit(1);
  }
  const files = walkFiles(DATA_DIR, fs, path);
  const entries = files.map(({ rel, full }) => ({
    name: `data/${rel}`,
    data: fs.readFileSync(full),
    mtime: fs.statSync(full).mtime,
  }));
  const zip = createZip(entries);
  const outArg = argValue("--out");
  const out = outArg ? path.resolve(outArg) : path.join(BACKUP_DIR, `nexus-backup-${stamp()}.zip`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, zip);
  const uploads = entries.filter((e) => e.name.startsWith("data/uploads/")).length;
  console.log(`backup: wrote ${out}`);
  console.log(`backup: ${entries.length} file(s) (store.json, push keys, ${uploads} file(s) in data/uploads), ${(zip.length / 1024).toFixed(1)} KB`);
  console.log("backup: restore with  npm run restore  (or: npm run restore -- <zip file>)");
}

main();
