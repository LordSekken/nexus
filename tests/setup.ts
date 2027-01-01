import os from "node:os";
import path from "node:path";
import fs from "node:fs";

const dir = path.join(os.tmpdir(), `nexus-test-${process.pid}`);
fs.mkdirSync(dir, { recursive: true });
process.env.NEXUS_DATA_DIR = dir;
