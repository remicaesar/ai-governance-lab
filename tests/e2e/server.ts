import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export function e2ePort(): number {
  const raw = process.env.AIGL_E2E_PORT;
  if (!raw) return 3100;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error(`AIGL_E2E_PORT must be a port number from 1024 to 65535, got "${raw}".`);
  return port;
}

/** Set AIGL_E2E_PORT to run two e2e suites side by side (default 3100). */
export const PORT = e2ePort();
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
    env: { ...process.env, AIGL_DATA_DIR: DB_DIR, AIGL_DB_PATH: DB_FILE, AIGL_MATTERS_DIR: path.join(DB_DIR, "matters"), NODE_ENV: "production" },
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

/**
 * Starts the hosted demo the way Railway does (scripts/start-hosted.sh: the
 * config check, migrations, then `next start -H 0.0.0.0 -p $PORT`) with the
 * given hosted variables, and waits for the public health check.
 */
export async function startHostedServer(env: Record<string, string>): Promise<ChildProcess> {
  if (!fs.existsSync(path.join(process.cwd(), ".next", "BUILD_ID"))) throw new Error("Run `npm run build` before the e2e tests.");
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env, PORT: String(PORT), NODE_ENV: "production" };
  // Like Railway, the hosted demo finds its data through AIGL_DATA_DIR alone;
  // inherited overrides (CI sets both) would point it somewhere else.
  delete childEnv.AIGL_DB_PATH;
  delete childEnv.AIGL_MATTERS_DIR;
  const child = spawn("sh", [path.join(process.cwd(), "scripts", "start-hosted.sh")], {
    env: childEnv,
    // The script ends with `exec next start`, so this child becomes the server and stopServer's signal reaches it.
    stdio: "ignore",
  });
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error(`start-hosted.sh exited with ${child.exitCode}`);
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return child;
    } catch {
      /* not up yet */
    }
    await new Promise((res) => setTimeout(res, 300));
  }
  child.kill("SIGTERM");
  throw new Error("the hosted server did not become ready");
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
