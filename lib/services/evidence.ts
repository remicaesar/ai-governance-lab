/**
 * The evidence register: evidence items recorded for a system (a file in the
 * matter's own `files/` folder, or an external reference), linked to the
 * controls they support. A linked item counts as evidence for an operating
 * control in the gap analysis (lib/services/compliance.ts, hasEvidence).
 *
 * File locations are paths relative to the matter's `files/` folder. Every
 * path is checked before it is stored: it must be relative, contain no `..`
 * segment, and resolve (after following links) to a regular file inside that
 * folder. The study workspace has no `files/` folder, so its evidence items
 * are external references only. Uploads go into `files/uploads/` under a
 * slug-safe name, with size and type limits. Nothing here opens, parses or
 * serves a file's contents.
 *
 * Every write records an audit_log row in the same transaction.
 */
import fs from "node:fs";
import path from "node:path";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/lib/db/open";
import * as s from "@/lib/db/schema";
import { changedFields, inTransaction, recordAudit } from "@/lib/services/audit";
import { enumOr, getSystem, listControlsInScope } from "@/lib/services/compliance";
import { idList, optionalIsoDate } from "@/lib/validation/common";

export const EVIDENCE_KINDS = ["document", "policy", "log", "test_result", "screenshot", "contract", "attestation", "source_code", "other"] as const;
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  document: "Document",
  policy: "Policy or procedure",
  log: "Log or record",
  test_result: "Test or evaluation result",
  screenshot: "Screenshot",
  contract: "Contract or terms",
  attestation: "Attestation or sign-off",
  source_code: "Source code (technical observation)",
  other: "Other",
};

export type EvidenceRow = typeof s.evidenceItems.$inferSelect;
/** An evidence item with the live controls (in the system's scope) it supports. */
export type LinkedEvidence = EvidenceRow & { controlIds: number[] };

/** Upload limits: the size, and the file types accepted (by extension). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const UPLOAD_EXTENSIONS = ["pdf", "docx", "xlsx", "pptx", "odt", "ods", "txt", "md", "csv", "json", "yaml", "yml", "png", "jpg", "jpeg"] as const;
/** Uploads are stored in this sub-folder of the matter's files/ folder. */
export const UPLOAD_DIR = "uploads";

export const evidenceInputSchema = z
  .object({
    kind: enumOr(EVIDENCE_KINDS, "document"),
    title: z.string().trim().min(1, "Give the evidence item a title.").max(500),
    /** A file in the matter's files/ folder (path relative to it), or "". */
    filePath: z.string().trim().max(1000).default(""),
    /** An external reference (a URL, a document management number, a location), or "". */
    externalRef: z.string().trim().max(2000).default(""),
    evidenceDate: optionalIsoDate,
    provider: z.string().trim().max(500).default(""),
    description: z.string().max(4000).default(""),
    controlIds: idList,
  })
  .superRefine((v, ctx) => {
    if (Boolean(v.filePath) === Boolean(v.externalRef))
      ctx.addIssue({ code: "custom", path: ["location"], message: "Give either a file from this matter's files folder or an external reference (one, not both)." });
  });
export type EvidenceInput = z.input<typeof evidenceInputSchema>;

// ---------------------------------------------------------------- the matter's files/ folder

const PATH_ERROR = "The file path must be relative to this matter's files folder, without \"..\" segments.";

/**
 * Checks a path that names a file in the matter's files/ folder and returns it
 * normalised (forward slashes, no "." segments). Throws for an absolute path,
 * a ".." segment, a path that leaves the folder through a link, a missing file
 * or anything that is not a regular file.
 */
export function resolveMatterFile(filesDir: string, rel: string): string {
  if (typeof rel !== "string" || !rel.trim() || rel.includes("\0")) throw new Error(PATH_ERROR);
  const raw = rel.trim();
  if (path.isAbsolute(raw) || path.posix.isAbsolute(raw) || path.win32.isAbsolute(raw) || /^[a-zA-Z]:/.test(raw)) throw new Error(PATH_ERROR);
  const parts = raw.split(/[\\/]+/).filter((p) => p && p !== ".");
  if (!parts.length || parts.some((p) => p === "..")) throw new Error(PATH_ERROR);
  const normalised = parts.join("/");
  const notFound = new Error(`No file "${normalised}" in this matter's files folder.`);
  if (!fs.existsSync(/* turbopackIgnore: true */ filesDir)) throw notFound;
  const root = fs.realpathSync(/* turbopackIgnore: true */ filesDir);
  const abs = path.join(root, ...parts);
  if (!fs.existsSync(/* turbopackIgnore: true */ abs)) throw notFound;
  const real = fs.realpathSync(/* turbopackIgnore: true */ abs);
  const inside = path.relative(root, real);
  if (!inside || inside.startsWith("..") || path.isAbsolute(inside)) throw new Error(PATH_ERROR);
  if (!fs.statSync(/* turbopackIgnore: true */ real).isFile()) throw new Error(`"${normalised}" is not a file.`);
  return normalised;
}

/** True when the path still names a file inside the folder (it may have been moved or deleted since it was recorded). */
export function matterFileExists(filesDir: string | null, rel: string): boolean {
  if (!filesDir) return false;
  try {
    resolveMatterFile(filesDir, rel);
    return true;
  } catch {
    return false;
  }
}

export type MatterFile = { path: string; size: number; modified: string };

/**
 * A read-only listing of the regular files in the matter's files/ folder
 * (sub-folders included, hidden files and links skipped), sorted by path.
 * At most `limit` files are listed.
 */
export function listMatterFiles(filesDir: string | null, limit = 1000): MatterFile[] {
  if (!filesDir || !fs.existsSync(/* turbopackIgnore: true */ filesDir)) return [];
  const out: MatterFile[] = [];
  const walk = (dir: string, prefix: string, depth: number) => {
    if (depth > 8 || out.length >= limit) return;
    for (const e of fs.readdirSync(/* turbopackIgnore: true */ dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= limit) return;
      if (e.name.startsWith(".") || e.isSymbolicLink()) continue;
      const abs = path.join(dir, e.name);
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) walk(abs, rel, depth + 1);
      else if (e.isFile()) {
        const st = fs.statSync(/* turbopackIgnore: true */ abs);
        out.push({ path: rel, size: st.size, modified: st.mtime.toISOString() });
      }
    }
  };
  walk(filesDir, "", 0);
  return out;
}

/**
 * A slug-safe file name: the base name only (any folder part is dropped),
 * lowercase letters, digits and hyphens, and the original extension. Throws
 * for an extension that is not accepted.
 */
export function safeUploadName(original: string): string {
  const base = String(original).split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
  if (!(UPLOAD_EXTENSIONS as readonly string[]).includes(ext)) throw new Error(`Only these file types can be uploaded: ${UPLOAD_EXTENSIONS.join(", ")}.`);
  const stem =
    base
      .slice(0, dot)
      .replace(/ı/g, "i")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80)
      .replace(/-+$/g, "") || "file";
  return `${stem}.${ext}`;
}

/**
 * Saves an uploaded file in the matter's files/uploads/ folder under a
 * slug-safe name, never overwriting an existing file (a "-2", "-3", …
 * suffix is added). Returns the stored path relative to files/.
 */
export function saveMatterUpload(filesDir: string, originalName: string, bytes: Uint8Array): string {
  if (!bytes.byteLength) throw new Error("The file is empty.");
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error(`The file exceeds the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB limit.`);
  const name = safeUploadName(originalName);
  const dir = path.join(filesDir, UPLOAD_DIR);
  fs.mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
  // The uploads folder must itself be inside files/ (not a link out of it).
  const inside = path.relative(fs.realpathSync(/* turbopackIgnore: true */ filesDir), fs.realpathSync(/* turbopackIgnore: true */ dir));
  if (inside !== UPLOAD_DIR) throw new Error("The uploads folder is not inside this matter's files folder.");
  const dot = name.lastIndexOf(".");
  for (let n = 1; n <= 100; n++) {
    const candidate = n === 1 ? name : `${name.slice(0, dot)}-${n}${name.slice(dot)}`;
    try {
      fs.writeFileSync(/* turbopackIgnore: true */ path.join(dir, candidate), bytes, { flag: "wx" });
      return `${UPLOAD_DIR}/${candidate}`;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
  }
  throw new Error("Too many files with this name; rename the file and upload it again.");
}

// ---------------------------------------------------------------- register

/** The evidence items of a system, in the order recorded. */
export function listEvidence(db: DB, systemId: number): LinkedEvidence[] {
  if (!getSystem(db, systemId)) return [];
  const rows = db.select().from(s.evidenceItems).where(eq(s.evidenceItems.systemId, systemId)).orderBy(asc(s.evidenceItems.id)).all();
  if (!rows.length) return [];
  const live = new Set(listControlsInScope(db, systemId).map((x) => x.id));
  const links = db.select().from(s.evidenceControls).where(inArray(s.evidenceControls.evidenceId, rows.map((r) => r.id))).all();
  return rows.map((r) => ({
    ...r,
    controlIds: links
      .filter((l) => l.evidenceId === r.id && live.has(l.controlId))
      .map((l) => l.controlId)
      .sort((a, b) => a - b),
  }));
}

export function getEvidence(db: DB, systemId: number, id: number): LinkedEvidence | null {
  return listEvidence(db, systemId).find((x) => x.id === id) ?? null;
}

/** The reference an evidence item is printed under: E1, E2, … in register order. */
export const evidenceRef = (index: number) => `E${index + 1}`;

/** Where an item is, as printed: "files/<path>" for a matter file, else the external reference. */
export function evidenceLocationText(e: Pick<EvidenceRow, "locationType" | "location">): string {
  return e.locationType === "file" ? `files/${e.location}` : e.location;
}

const LINK_ERROR = "A linked control does not belong to this system or its organisation, or was deleted.";

function allControlLinks(db: DB, evidenceId: number): number[] {
  return db
    .select({ id: s.evidenceControls.controlId })
    .from(s.evidenceControls)
    .where(eq(s.evidenceControls.evidenceId, evidenceId))
    .all()
    .map((r) => r.id)
    .sort((a, b) => a - b);
}

/** Submitted links must be live controls in scope; existing links to controls no longer live are kept (the form cannot show them). */
function resolveControlLinks(db: DB, systemId: number, submitted: number[], existing: number[] = []): number[] {
  const allowed = new Set(listControlsInScope(db, systemId).map((x) => x.id));
  if (submitted.some((id) => !allowed.has(id))) throw new Error(LINK_ERROR);
  return [...new Set([...submitted, ...existing.filter((id) => !allowed.has(id))])].sort((a, b) => a - b);
}

function setControlLinks(db: DB, evidenceId: number, from: number[], to: number[]) {
  const remove = from.filter((x) => !to.includes(x));
  const add = to.filter((x) => !from.includes(x));
  if (remove.length) db.delete(s.evidenceControls).where(and(eq(s.evidenceControls.evidenceId, evidenceId), inArray(s.evidenceControls.controlId, remove))).run();
  if (add.length) db.insert(s.evidenceControls).values(add.map((controlId) => ({ evidenceId, controlId }))).run();
}

/** The stored location of the input: a checked matter file, or the external reference. */
function location(v: z.output<typeof evidenceInputSchema>, filesDir: string | null, current?: EvidenceRow): { locationType: string; location: string } {
  if (!v.filePath) return { locationType: "external", location: v.externalRef };
  // An unchanged file location is not checked again, so a file moved since does not block other edits.
  if (current?.locationType === "file" && current.location === v.filePath) return { locationType: "file", location: current.location };
  if (!filesDir) throw new Error("Files can be linked only in a client matter (it has its own files folder); use an external reference here.");
  return { locationType: "file", location: resolveMatterFile(filesDir, v.filePath) };
}

/** The stored columns of the input other than its location and links. */
const columnsOf = (v: z.output<typeof evidenceInputSchema>) => ({ kind: v.kind, title: v.title, evidenceDate: v.evidenceDate, provider: v.provider, description: v.description });

/** Where an item came from when a service, not the form, records it (M11.3: a repository finding). */
export type EvidenceProvenance = { origin: string; repoScanId: number; repoFindingId: number };

/**
 * Records an evidence item. `filesDir` is the matter's files/ folder, or null
 * in the study workspace. `provenance` is set only by services
 * (recordFindingAsEvidence); a form never sets it.
 */
export function addEvidence(db: DB, systemId: number, input: EvidenceInput, opts: { filesDir: string | null; provenance?: EvidenceProvenance }): LinkedEvidence {
  const parsed = evidenceInputSchema.parse(input);
  const v = columnsOf(parsed);
  if (!getSystem(db, systemId)) throw new Error("Unknown system.");
  const loc = location(parsed, opts.filesDir);
  const links = resolveControlLinks(db, systemId, parsed.controlIds);
  return inTransaction(db, (tx) => {
    const row = tx.insert(s.evidenceItems).values({ ...v, ...loc, ...opts.provenance, systemId }).returning().get();
    setControlLinks(tx, row.id, [], links);
    recordAudit(tx, "evidence", row.id, "create", null, { ...row, controlIds: links });
    return { ...row, controlIds: links };
  });
}

/** Edits an evidence item and its control links. Returns false (and writes nothing) when nothing changed. */
export function updateEvidence(db: DB, systemId: number, id: number, input: EvidenceInput, opts: { filesDir: string | null }): boolean {
  const parsed = evidenceInputSchema.parse(input);
  const v = columnsOf(parsed);
  if (!getEvidence(db, systemId, id)) throw new Error("Unknown evidence item.");
  const raw = db.select().from(s.evidenceItems).where(eq(s.evidenceItems.id, id)).get()!;
  const before = { ...raw, controlIds: allControlLinks(db, id) };
  const loc = location(parsed, opts.filesDir, raw);
  const links = resolveControlLinks(db, systemId, parsed.controlIds, before.controlIds);
  if (!changedFields(before, { ...before, ...v, ...loc, controlIds: links }).length) return false;
  return inTransaction(db, (tx) => {
    const after = tx.update(s.evidenceItems).set({ ...v, ...loc, updatedAt: new Date().toISOString() }).where(eq(s.evidenceItems.id, id)).returning().get();
    setControlLinks(tx, id, before.controlIds, links);
    recordAudit(tx, "evidence", id, "update", before, { ...after, controlIds: links });
    return true;
  });
}

/** Removes an evidence item from the register (the file itself, if any, is left in files/). Returns the number of rows removed. */
export function deleteEvidence(db: DB, systemId: number, id: number): number {
  if (!getEvidence(db, systemId, id)) return 0;
  const raw = db.select().from(s.evidenceItems).where(eq(s.evidenceItems.id, id)).get()!;
  const before = { ...raw, controlIds: allControlLinks(db, id) };
  return inTransaction(db, (tx) => {
    const n = tx.delete(s.evidenceItems).where(eq(s.evidenceItems.id, id)).run().changes;
    recordAudit(tx, "evidence", id, "delete", before, null);
    return n;
  });
}
