// Restore a backup zip made by `npm run backup` back into data/.
//   npm run restore                  -> newest zip in backups/
//   npm run restore -- <zip file>    -> that zip
// Before it writes, the current data is saved to backups/pre-restore-<date>-<time>.zip.
// Stop Nexus first (or restart it after) so it loads the restored data from disk.
import fs from "node:fs";
import path from "node:path";
import { createZip, readZip, stamp, walkFiles } from "./backup-lib.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA_DIR = process.env.NEXUS_DATA_DIR || path.join(ROOT, "data");
const BACKUP_DIR = process.env.NEXUS_BACKUP_DIR || path.join(ROOT, "backups");

function newestBackup() {
  if (!fs.existsSync(BACKUP_DIR)) return null;
  const zips = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.toLowerCase().endsWith(".zip") && !f.startsWith("pre-restore-"))
    .map((f) => ({ f, t: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return zips[0] ? path.join(BACKUP_DIR, zips[0].f) : null;
}

function main() {
  const arg = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const zipPath = arg ? path.resolve(arg) : newestBackup();
  if (!zipPath) {
    console.error(`restore: no backup zip given and none found in ${BACKUP_DIR}. Run  npm run backup  first.`);
    process.exit(1);
  }
  if (!fs.existsSync(zipPath)) {
    console.error(`restore: zip not found: ${zipPath}`);
    process.exit(1);
  }
  let entries;
  try {
    entries = readZip(fs.readFileSync(zipPath));
  } catch (e) {
    console.error(`restore: ${e.message}`);
    process.exit(1);
  }
  const dataEntries = entries.filter((e) => e.name.startsWith("data/") && !e.name.endsWith("/"));
  if (!dataEntries.some((e) => e.name === "data/store.json")) {
    console.error("restore: this zip does not contain data/store.json. It is not a Nexus backup.");
    process.exit(1);
  }
  for (const e of dataEntries) {
    const rel = e.name.slice("data/".length);
    if (!rel || rel.split("/").includes("..") || path.isAbsolute(rel)) {
      console.error(`restore: unsafe path in zip: ${e.name}`);
      process.exit(1);
    }
  }

  // Safety copy of what is on disk now, so a wrong restore can be undone.
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const current = walkFiles(DATA_DIR, fs, path);
  if (current.length > 0 && !process.argv.includes("--no-safety")) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const safeZip = path.join(BACKUP_DIR, `pre-restore-${stamp()}.zip`);
    fs.writeFileSync(safeZip, createZip(current.map(({ rel, full }) => ({ name: `data/${rel}`, data: fs.readFileSync(full) }))));
    console.log(`restore: saved current data to ${safeZip}`);
  }

  let bytes = 0;
  for (const e of dataEntries) {
    const dest = path.join(DATA_DIR, ...e.name.slice("data/".length).split("/"));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, e.data);
    bytes += e.data.length;
  }
  const store = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "store.json"), "utf8"));
  console.log(`restore: restored ${dataEntries.length} file(s) (${(bytes / 1024).toFixed(1)} KB) from ${zipPath}`);
  console.log(
    `restore: database has ${(store.members ?? []).length} member(s), ${(store.guilds ?? []).length} server(s), ${(store.messages ?? []).length} message(s)`,
  );
  console.log("restore: restart Nexus now so it loads the restored data (close the server window, then run npm run check or npm start).");
  console.log("restore: the older uploads that are not in the zip stay in data/uploads; they are harmless.");
}

main();
