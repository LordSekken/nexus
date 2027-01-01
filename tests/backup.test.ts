import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createChannel, getStore, resetStore } from "@/lib/store";
import { readUploadBytes, saveUpload } from "@/lib/uploads";

const ROOT = path.resolve(import.meta.dirname, "..");
const DATA_DIR = process.env.NEXUS_DATA_DIR!;

function runTool(script: string, args: string[], backupDir: string) {
  return spawnSync(process.execPath, [path.join(ROOT, "tools", script), ...args], {
    cwd: ROOT,
    env: { ...process.env, NEXUS_DATA_DIR: DATA_DIR, NEXUS_BACKUP_DIR: backupDir },
    encoding: "utf8",
  });
}

/** Drop the in-memory cache so the next getStore() reads data/store.json again (same as a server restart). */
function restartStore() {
  (globalThis as unknown as { __nexusStore?: unknown }).__nexusStore = undefined;
  return getStore();
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");

describe("Batch 13: backup and restore", () => {
  it("backs up the seed server to one zip, survives a restart, and restores it", async () => {
    // Fresh seed server on disk (the seed is the database).
    resetStore(true);
    getStore();
    resetStore(false);
    createChannel("g-nexus", { name: "backup-test", type: "text", actorId: "me" });
    const upload = saveUpload({ name: "backup-pic.png", declaredType: "image/png", bytes: new Uint8Array(PNG), uploaderId: "me", channelId: null });
    const uploadId = upload.attachment.url.split("/").pop()!;

    const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-backup-"));
    const zipPath = path.join(backupDir, "seed-backup.zip");
    const backup = runTool("backup.mjs", ["--out", zipPath], backupDir);
    expect(backup.status, backup.stderr).toBe(0);
    expect(fs.existsSync(zipPath)).toBe(true);
    expect(fs.statSync(zipPath).size).toBeGreaterThan(200);
    expect(backup.stdout).toContain("store.json");
    expect(backup.stdout).toMatch(/[1-9]\d* file\(s\) in data\/uploads/);

    // The zip contains the database, and only data/ paths
    const zipLib = await import("../tools/backup-lib.mjs");
    const entries: Array<{ name: string; data: Buffer }> = zipLib.readZip(fs.readFileSync(zipPath));
    expect(entries.some((e) => e.name === "data/store.json")).toBe(true);
    expect(entries.some((e) => e.name.startsWith("data/uploads/"))).toBe(true);
    expect(entries.every((e) => e.name.startsWith("data/"))).toBe(true);
    const saved = JSON.parse(entries.find((e) => e.name === "data/store.json")!.data.toString("utf8"));
    expect(saved.guilds.some((g: { id: string }) => g.id === "g-nexus")).toBe(true);
    expect(saved.channels.some((c: { name: string }) => c.name === "backup-test")).toBe(true);

    // After the backup: more changes, and the upload file is overwritten
    createChannel("g-nexus", { name: "after-backup", type: "text", actorId: "me" });
    const uploadFile = fs.readdirSync(path.join(DATA_DIR, "uploads")).find((f) => f.startsWith(uploadId))!;
    fs.writeFileSync(path.join(DATA_DIR, "uploads", uploadFile), Buffer.from("damaged"));

    // "Restart" the server: it reads the changed data from disk
    let s = restartStore();
    expect(s.channels.some((c) => c.name === "after-backup")).toBe(true);

    // Restore the backup
    const restore = runTool("restore.mjs", [zipPath], backupDir);
    expect(restore.status, restore.stderr).toBe(0);
    expect(restore.stdout).toContain("restored");
    expect(restore.stdout).toMatch(/database has \d+ member\(s\), \d+ server\(s\)/);
    // a safety copy of the data before the restore is kept
    expect(fs.readdirSync(backupDir).some((f) => f.startsWith("pre-restore-"))).toBe(true);

    // "Restart" again: the seed server is back as it was at backup time
    s = restartStore();
    expect(s.guilds.some((g) => g.id === "g-nexus")).toBe(true);
    expect(s.channels.some((c) => c.name === "backup-test")).toBe(true);
    expect(s.channels.some((c) => c.name === "after-backup")).toBe(false);
    expect(s.members.some((m) => m.id === "kai")).toBe(true);
    expect(s.messages.some((m) => m.id === "m1")).toBe(true);
    // the upload bytes are back to the original PNG
    expect(Buffer.from(readUploadBytes(uploadId) ?? []).equals(PNG)).toBe(true);
  });

  it("restore takes the newest backup when no file is given and refuses non-Nexus zips", () => {
    const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-backup-"));
    resetStore(false);
    const first = runTool("backup.mjs", ["--out", path.join(backupDir, "old.zip")], backupDir);
    expect(first.status, first.stderr).toBe(0);
    const second = runTool("backup.mjs", [], backupDir);
    expect(second.status, second.stderr).toBe(0);
    expect(second.stdout).toMatch(/nexus-backup-.*\.zip/);
    // corrupt the store, then restore with no argument -> newest backup goes back
    fs.writeFileSync(path.join(DATA_DIR, "store.json"), JSON.stringify({ ...getStore(), messages: [] }));
    const restore = runTool("restore.mjs", [], backupDir);
    expect(restore.status, restore.stderr).toBe(0);
    expect(JSON.parse(fs.readFileSync(path.join(DATA_DIR, "store.json"), "utf8")).messages.length).toBeGreaterThan(0);

    // a zip that is not a Nexus backup is refused and leaves data alone
    const notNexus = path.join(backupDir, "other.zip");
    fs.writeFileSync(notNexus, Buffer.from("this is not a zip"));
    const bad = runTool("restore.mjs", [notNexus], backupDir);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("Not a zip");
    const missing = runTool("restore.mjs", [path.join(backupDir, "nope.zip")], backupDir);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("zip not found");
  });
});
