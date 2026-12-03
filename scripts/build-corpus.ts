/**
 * npm run corpus:build — cuts the provision-level corpus (docs/CORPUS.md)
 * from the source cache into data/corpus/<source id>.json.
 *
 *   npm run corpus:build                     build every corpus in data/corpus/manifest.json
 *   npm run corpus:build -- --check          rebuild in memory and compare with the committed files; writes nothing
 *   npm run corpus:build -- --cache <dir>    read the cache from <dir> (default: the data directory's cache/)
 *
 * Each corpus is cut from the reading its committed file records, or from
 * the newest successful reading of its text record that the repository ships
 * (data/seed/source-checks.json) when that one is newer and its text differs
 * (corpusReading). The cached text for that reading (<cache>/sources/<id>/text/<document hash>.txt, written by
 * `npm run sources:refresh`) must exist and hash to the reading's document
 * hash. It also writes a gzip snapshot of that text to
 * tests/fixtures/corpus/<text record>.txt.gz, so the content-integrity test
 * can rebuild the corpus from the exact text in CI, where there is no cache.
 * Opens no network connection and never changes a status.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import sourcesFile from "@/data/seed/sources.json";
import { buildCorpus, corpusJson, type CorpusTextInput } from "@/lib/corpus/build";
import { CORPUS_MANIFEST, corpusReading } from "@/lib/corpus/manifest";
import { corpusFileSchema } from "@/lib/corpus/schema";
import { resolveDataLocation } from "@/lib/db/data-dir";
import { sourceCacheDir } from "@/lib/services/source-checks";

export type CorpusCliOptions = { check: boolean; cache: string | null };

export function parseArgs(argv: string[]): CorpusCliOptions {
  const o: CorpusCliOptions = { check: false, cache: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--check") o.check = true;
    else if (a === "--cache") o.cache = argv[++i] ?? null;
    else if (a.startsWith("--cache=")) o.cache = a.slice(8);
    else throw new Error(`Unknown option ${a}`);
  }
  if (o.cache === "") throw new Error("--cache needs a folder");
  return o;
}

/** Where the snapshot of a corpus's source text is kept for the tests. */
export function snapshotPath(fixturesDir: string, textFrom: string): string {
  return path.join(fixturesDir, `${textFrom}.txt.gz`);
}

export function buildAll(opts: { cacheDir: string; outDir: string; fixturesDir: string; check: boolean; log?: (l: string) => void }): { ok: boolean; files: string[] } {
  const log = opts.log ?? (() => {});
  let ok = true;
  const files: string[] = [];
  for (const entry of CORPUS_MANIFEST.corpora) {
    const out = path.join(opts.outDir, `${entry.sourceId}.json`);
    // Only the reading the committed file records is read back, so a file written before the chunk schema grew still names its reading.
    const committed = fs.existsSync(out) ? corpusFileSchema.shape.textFrom.parse((JSON.parse(fs.readFileSync(out, "utf8")) as { textFrom?: unknown }).textFrom) : null;
    const recorded = committed?.sourceId === entry.textFrom ? { sourceId: committed.sourceId, endpoint: committed.endpoint, checkedAt: committed.checkedAt, documentHash: committed.documentHash } : null;
    const reading = corpusReading(entry.textFrom, recorded);
    if (!reading) throw new Error(`No committed corpus records a reading of ${entry.textFrom}, and data/seed/source-checks.json ships no successful one: run \`npm run sources:refresh -- --ids ${entry.textFrom}\`, then \`npm run sources:export-checks\`.`);
    const dir = sourceCacheDir(opts.cacheDir, entry.textFrom);
    const file = dir ? path.join(dir, "text", `${reading.documentHash}.txt`) : null;
    if (!file || !fs.existsSync(file)) {
      throw new Error(`The cached text of ${entry.textFrom} for reading ${reading.checkedAt} (${reading.documentHash}) is not in ${opts.cacheDir}: run \`npm run sources:refresh -- --ids ${entry.textFrom}\` with this data directory, or pass --cache <folder>.`);
    }
    const textRecord = (sourcesFile.sources as CorpusTextInput["textRecord"][]).find((s) => s.id === entry.textFrom);
    if (!textRecord) throw new Error(`${entry.textFrom} is not in data/seed/sources.json.`);
    const text = fs.readFileSync(file, "utf8");
    const corpus = buildCorpus(entry, { text, reading, textRecord });
    const snapshot = snapshotPath(opts.fixturesDir, entry.textFrom);
    const snapshotSame = fs.existsSync(snapshot) && zlib.gunzipSync(fs.readFileSync(snapshot)).toString("utf8") === text;
    const json = corpusJson(corpus);
    files.push(out);
    if (opts.check) {
      const same = fs.existsSync(out) && fs.readFileSync(out, "utf8") === json && snapshotSame;
      if (!same) ok = false;
      log(`${same ? "unchanged" : "DIFFERS  "} ${path.relative(process.cwd(), out)} (${corpus.chunks.length} chunks from ${entry.textFrom} ${reading.documentHash.slice(0, 12)})`);
    } else {
      fs.mkdirSync(opts.outDir, { recursive: true });
      fs.writeFileSync(out, json, "utf8");
      if (!snapshotSame) {
        fs.mkdirSync(opts.fixturesDir, { recursive: true });
        fs.writeFileSync(snapshot, zlib.gzipSync(text, { level: 9 }));
      }
      log(`wrote ${path.relative(process.cwd(), out)} (${corpus.chunks.length} chunks from ${entry.textFrom} ${reading.documentHash.slice(0, 12)})`);
    }
  }
  return { ok, files };
}

if (process.argv[1] && /build-corpus\.ts$/.test(process.argv[1])) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const cacheDir = opts.cache ? path.resolve(opts.cache) : resolveDataLocation().cacheDir;
    console.log(`cache: ${cacheDir}`);
    const r = buildAll({ cacheDir, outDir: path.join(process.cwd(), "data", "corpus"), fixturesDir: path.join(process.cwd(), "tests", "fixtures", "corpus"), check: opts.check, log: (l) => console.log(l) });
    if (opts.check && !r.ok) {
      console.error("The committed corpus differs from a rebuild: run `npm run corpus:build` and commit the result.");
      process.exitCode = 1;
    }
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  }
}
