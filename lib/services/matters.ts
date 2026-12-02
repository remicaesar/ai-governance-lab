/**
 * Client matters: one SQLite file per matter, kept apart from the study
 * database and from every other matter.
 *
 * Layout (under the matters directory, see resolveMattersDir()):
 *
 *   <slug>/matter.sqlite   the matter's records (same schema and migrations as
 *                          the study database, but no seed data)
 *   <slug>/files/          working files for the matter (plugin outputs, notes)
 *
 * The matter file describes itself (matter_info row), so a backup or export
 * of one matter is complete on its own, and deleting a matter is deleting its
 * directory. Nothing here reads or writes any other matter or the study
 * database.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { openDatabase, type DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { fullBackup } from "@/lib/services/backup";

export type MatterInfo = typeof s.matterInfo.$inferSelect;
export type MatterSummary = MatterInfo & { sizeBytes: number };

/** Lowercase letters, digits and hyphens; no leading or trailing hyphen; never "study". */
export const MATTER_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
/** "tide" is TIDE's workspace key (lib/db/workspace.ts), so no matter may take it. */
export const RESERVED_SLUGS = new Set(["study", "new", "files", "tide"]);

export function assertSlug(slug: string): string {
  if (typeof slug !== "string" || !MATTER_SLUG_RE.test(slug) || RESERVED_SLUGS.has(slug)) {
    throw new Error("Matter slug must be 1-64 lowercase letters, digits or hyphens (not starting or ending with a hyphen), and not a reserved word.");
  }
  return slug;
}

export { slugify } from "@/lib/slug";

export const matterInputSchema = z.object({
  slug: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1, "Matter name is required.").max(200),
  clientName: z.string().trim().max(200).default(""),
  description: z.string().max(4000).default(""),
  confidentiality: z.enum(["standard", "heightened"]).default("standard"),
  pluginMatterSlug: z.string().trim().max(64).default(""),
  preparedBy: z.string().trim().max(200).default(""),
});
export type MatterInput = z.input<typeof matterInputSchema>;

export function getMatterInfo(db: DB): MatterInfo | null {
  return db.select().from(s.matterInfo).where(eq(s.matterInfo.id, 1)).get() ?? null;
}

/** True when the handle belongs to a client matter file rather than the study database. */
export function isMatterDb(db: DB): boolean {
  return getMatterInfo(db) !== null;
}

/**
 * Registry of matter files in one directory. Connections are opened lazily
 * and cached per slug; delete() closes the connection before removing files.
 */
export class MatterStore {
  private readonly conns = new Map<string, DB>();

  constructor(readonly dir: string) {}

  paths(slug: string) {
    assertSlug(slug);
    const root = path.join(this.dir, slug);
    // Defence in depth: the slug pattern already excludes separators and dots.
    if (path.relative(this.dir, root) !== slug) throw new Error("Invalid matter path.");
    return { root, db: path.join(root, "matter.sqlite"), files: path.join(root, "files") };
  }

  exists(slug: string): boolean {
    try {
      return fs.existsSync(this.paths(slug).db);
    } catch {
      return false;
    }
  }

  /** Opens (and migrates) an existing matter file. Never seeds reference or example data. */
  db(slug: string): DB {
    const cached = this.conns.get(slug);
    if (cached) return cached;
    if (!this.exists(slug)) throw new Error(`No matter "${slug}".`);
    const db = openDatabase(this.paths(slug).db, { seed: false });
    if (!getMatterInfo(db)) {
      db.$client.close();
      throw new Error(`The file for matter "${slug}" has no matter record.`);
    }
    this.conns.set(slug, db);
    return db;
  }

  create(input: MatterInput): { info: MatterInfo; db: DB } {
    const v = matterInputSchema.parse(input);
    const slug = assertSlug(v.slug);
    const p = this.paths(slug);
    if (fs.existsSync(p.root)) throw new Error(`A matter with slug "${slug}" already exists.`);
    fs.mkdirSync(p.files, { recursive: true });
    const db = openDatabase(p.db, { seed: false });
    const info = db
      .insert(s.matterInfo)
      .values({ id: 1, ...v, slug, pluginMatterSlug: v.pluginMatterSlug || slug })
      .returning()
      .get();
    this.conns.set(slug, db);
    return { info, db };
  }

  list(): MatterSummary[] {
    if (!fs.existsSync(this.dir)) return [];
    const out: MatterSummary[] = [];
    for (const entry of fs.readdirSync(this.dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !MATTER_SLUG_RE.test(entry.name) || RESERVED_SLUGS.has(entry.name)) continue;
      if (!this.exists(entry.name)) continue;
      const info = getMatterInfo(this.db(entry.name));
      if (!info) continue;
      out.push({ ...info, sizeBytes: this.sizeOf(entry.name) });
    }
    return out.sort((a, b) => a.slug.localeCompare(b.slug));
  }

  sizeOf(slug: string): number {
    const p = this.paths(slug);
    let total = 0;
    // The matters directory is user data, chosen at run time: keep it out of build tracing.
    for (const f of [p.db, `${p.db}-wal`, `${p.db}-shm`]) if (fs.existsSync(/* turbopackIgnore: true */ f)) total += fs.statSync(/* turbopackIgnore: true */ f).size;
    return total;
  }

  update(slug: string, input: Partial<Omit<MatterInput, "slug">>) {
    const db = this.db(slug);
    const current = getMatterInfo(db)!;
    const v = matterInputSchema.parse({ ...current, ...input, slug });
    db.update(s.matterInfo).set({ name: v.name, clientName: v.clientName, description: v.description, confidentiality: v.confidentiality, pluginMatterSlug: v.pluginMatterSlug || slug, preparedBy: v.preparedBy }).where(eq(s.matterInfo.id, 1)).run();
  }

  setStatus(slug: string, status: "open" | "closed") {
    this.db(slug)
      .update(s.matterInfo)
      .set({ status, closedAt: status === "closed" ? new Date().toISOString() : null })
      .where(eq(s.matterInfo.id, 1))
      .run();
  }

  /** Consistent copy of one matter file (SQLite online backup). */
  async backup(slug: string, destFile: string): Promise<string> {
    const db = this.db(slug);
    fs.mkdirSync(path.dirname(destFile), { recursive: true });
    await db.$client.backup(destFile);
    return destFile;
  }

  /** The matter file as bytes, via a temporary online backup (for downloads). */
  async backupBytes(slug: string): Promise<Buffer> {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-matter-"));
    try {
      const file = await this.backup(slug, path.join(tmp, "matter.sqlite"));
      return fs.readFileSync(file);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  /** JSON export of every table in this matter's file — and nothing else. */
  exportJson(slug: string) {
    const db = this.db(slug);
    return { ...fullBackup(db), format: "ai-governance-lab/matter-export@1", matter: getMatterInfo(db) };
  }

  /** Permanently deletes one matter's directory. The confirmation must repeat the slug. */
  delete(slug: string, confirmation: string) {
    assertSlug(slug);
    if (confirmation !== slug) throw new Error("Type the matter slug exactly to confirm deletion.");
    if (!this.exists(slug)) throw new Error(`No matter "${slug}".`);
    this.closeConnection(slug);
    fs.rmSync(this.paths(slug).root, { recursive: true, force: true });
  }

  /** Opens every matter file, which applies any pending migrations to each. */
  migrateAll(): string[] {
    return this.list().map((m) => m.slug);
  }

  closeConnection(slug: string) {
    const db = this.conns.get(slug);
    if (db) {
      db.$client.close();
      this.conns.delete(slug);
    }
  }

  closeAll() {
    for (const slug of [...this.conns.keys()]) this.closeConnection(slug);
  }
}
