/**
 * Calls server actions the way a browser form does: with a real FormData
 * built from the form's field names, against databases in a temporary
 * directory. The Next.js request APIs are replaced by small stand-ins, so the
 * action's own parsing, validation, workspace resolution and database write
 * all run for real.
 *
 * Each action test file declares, before importing any action:
 *
 *   vi.mock("server-only", () => ({}));
 *   vi.mock("next/cache", async () => (await import("./harness")).nextCacheMock);
 *   vi.mock("next/headers", async () => (await import("./harness")).nextHeadersMock);
 *   vi.mock("next/navigation", async () => (await import("./harness")).nextNavigationMock);
 *
 * and calls withTempData() at the top level, so that getDb() and the matter
 * store open files under a fresh temporary directory, never the user's data.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, vi } from "vitest";
import type { ActionResult } from "@/app/actions/util";

export class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super(`NEXT_REDIRECT ${url}`);
  }
}

class NotFoundSignal extends Error {}

const cookieJar = new Map<string, string>();

export const nextCacheMock = { revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn(), refresh: vi.fn() };

export const nextHeadersMock = {
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    set: (name: string, value: string) => void cookieJar.set(name, value),
    delete: (name: string) => void cookieJar.delete(name),
  }),
  headers: async () => new Headers(),
};

export const nextNavigationMock = {
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
  permanentRedirect: (url: string) => {
    throw new RedirectSignal(url);
  },
  notFound: () => {
    throw new NotFoundSignal("NEXT_NOT_FOUND");
  },
};

/** A form's fields; an array is a field sent once per value (ticked checkboxes sharing a name). */
export type FormFields = Record<string, string | number | (string | number)[]>;

/** Builds the FormData a submitted form would send. */
export function formData(fields: FormFields): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) fd.append(k, String(x));
  return fd;
}

export type Outcome = { kind: "result"; result: ActionResult } | { kind: "redirect"; url: string };

/** Submits fields to an action with the useActionState signature; a redirect is reported, not thrown. */
export async function submit(action: (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>, fields: FormFields): Promise<Outcome> {
  try {
    return { kind: "result", result: await action(null, formData(fields)) };
  } catch (e) {
    if (e instanceof RedirectSignal) return { kind: "redirect", url: e.url };
    throw e;
  }
}

/**
 * Points the study database and the matters directory at a fresh temporary
 * directory for this test file, and removes it afterwards.
 */
export function withTempData(): { dir: () => string } {
  let dir = "";
  const saved = { db: process.env.AIGL_DB_PATH, matters: process.env.AIGL_MATTERS_DIR, data: process.env.AIGL_DATA_DIR };
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-actions-"));
    process.env.AIGL_DATA_DIR = dir;
    process.env.AIGL_DB_PATH = path.join(dir, "aigl.sqlite");
    process.env.AIGL_MATTERS_DIR = path.join(dir, "matters");
  });
  afterAll(() => {
    const g = globalThis as unknown as { __aiglDb?: { $client: { close(): void } }; __aiglTide?: { $client: { close(): void } }; __aiglMatters?: { closeAll(): void } };
    g.__aiglDb?.$client.close();
    g.__aiglTide?.$client.close();
    g.__aiglMatters?.closeAll();
    delete g.__aiglDb;
    delete g.__aiglTide;
    delete g.__aiglMatters;
    for (const [k, v] of [["AIGL_DB_PATH", saved.db], ["AIGL_MATTERS_DIR", saved.matters], ["AIGL_DATA_DIR", saved.data]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { dir: () => dir };
}
