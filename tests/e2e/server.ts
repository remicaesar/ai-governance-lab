import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const PORT = 3100;
export const BASE = `http://127.0.0.1:${PORT}`;
export const DB_DIR = path.join(process.cwd(), "tests", ".tmp");
export const DB_FILE = path.join(DB_DIR, "e2e.sqlite");

export function resetDb() {
  fs.rmSync(DB_DIR, { recursive: true, force: true });
  fs.mkdirSync(DB_DIR, { recursive: true });
}

export async function startServer(): Promise<ChildProcess> {
  if (!fs.existsSync(path.join(process.cwd(), ".next", "BUILD_ID"))) throw new Error("Run `npm run build` before the e2e tests.");
  const child = spawn(path.join(process.cwd(), "node_modules", ".bin", "next"), ["start", "-H", "127.0.0.1", "-p", String(PORT)], {
    env: { ...process.env, AIGL_DB_PATH: DB_FILE, AIGL_MATTERS_DIR: path.join(DB_DIR, "matters"), NODE_ENV: "production" },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${BASE}/dashboard`);
      if (r.ok) return child;
    } catch {
      /* not up yet */
    }
    await new Promise((res) => setTimeout(res, 300));
  }
  child.kill("SIGTERM");
  throw new Error("next start did not become ready");
}

export async function stopServer(child: ChildProcess | undefined) {
  if (!child || child.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
    child.kill("SIGTERM");
    setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5000);
  });
}
