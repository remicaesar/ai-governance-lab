/**
 * The provision-level corpus (docs/CORPUS.md): the manifest people edit
 * (data/corpus/manifest.json) and the corpus files `npm run corpus:build`
 * generates from it (data/corpus/<source id>.json, never edited by hand).
 *
 * A corpus file holds verbatim text and hashes, never a verification status:
 * statuses are read live from the Library (lib/corpus/index.ts,
 * lib/services/corpus.ts).
 */
import { z } from "zod";

export const CORPUS_FORMAT = "aigl-corpus/1";
export const CORPUS_MANIFEST_FORMAT = "aigl-corpus-manifest/1";

const sha = z.string().regex(/^[0-9a-f]{64}$/);
const sourceId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);

export const corpusManifestEntrySchema = z
  .object({
    /** The Library record the chunks belong to: their status is this record's (deriveProvisionBasis). */
    sourceId,
    /** The short instrument name used before a reference ("AI Act Art. 12(2)"). */
    instrument: z.string().min(1),
    /** The open-licence record whose cached text the chunks are cut from (a consolidated text, or the record itself). */
    textFrom: sourceId,
    /** The records to cite as the legal source (the Official Journal texts), in order. */
    citeAs: z.array(sourceId).min(1),
    /** Top-level provisions to cut ("Art. 12", "Annex IV"), in priority order; priority 1 first. */
    provisions: z
      .array(z.object({ provision: z.string().regex(/^(?:Art\. \d+[a-z]{0,2}|Annex [IVXLC]+)$/), priority: z.number().int().min(1).max(9) }).strict())
      .min(1),
  })
  .strict();

export const corpusManifestSchema = z
  .object({
    format: z.literal(CORPUS_MANIFEST_FORMAT),
    note: z.string().optional(),
    corpora: z.array(corpusManifestEntrySchema).min(1),
  })
  .strict();

export type CorpusManifestEntry = z.infer<typeof corpusManifestEntrySchema>;

export const CHUNK_LEVELS = ["introductory-words", "paragraph", "point", "annex-point", "annex-part"] as const;

export const corpusChunkSchema = z
  .object({
    /** `<sourceId>#<reference>`. */
    chunkId: z.string().min(1),
    /** Canonical reference, as the Library parses it ("Art. 12(2)", "Annex IV point 2(a)"). */
    reference: z.string().min(1),
    /** The enclosing chunk's reference (a point's paragraph); null at the top. */
    parent: z.string().nullable(),
    level: z.enum(CHUNK_LEVELS),
    /** The manifest priority of the provision the chunk belongs to. */
    priority: z.number().int().min(1),
    /** Chapter, section and article (or annex) headings, verbatim, outermost first. */
    heading: z.array(z.string().min(1)).min(1),
    /** Verbatim lines of the cached normalised text, consolidation markers removed. */
    text: z.string().min(1),
    /** SHA-256 of `text`. */
    sha256: sha,
    /** The provision hash `npm run sources:refresh` records for this reference on the same text (SHA-256 of extractProvision's excerpt, which keeps marker lines); null when it cannot locate the reference. */
    refreshHash: sha.nullable(),
    /** Consolidation markers covering the chunk ("B" original text, "M1" first amending act, ..., "C1" first corrigendum, ...). */
    markers: z.array(z.string().regex(/^(?:B|M\d+|C\d+)$/)).min(1),
    /** The amending acts the M markers stand for, from the consolidated text's "Amended by" table. */
    amendedBy: z.array(z.string().min(1)),
    /** The corrigenda the C markers stand for, from the consolidated text's "Corrected by" table. */
    correctedBy: z.array(z.string().min(1)),
  })
  .strict();

export const corpusFileSchema = z
  .object({
    format: z.literal(CORPUS_FORMAT),
    generatedBy: z.string().min(1),
    sourceId,
    instrument: z.string().min(1),
    citeAs: z.array(sourceId).min(1),
    textFrom: z
      .object({
        sourceId,
        celex: z.string().nullable(),
        /** The consolidation date from a consolidated CELEX number (0YYYYXNNNN-YYYYMMDD); null for an OJ text. */
        consolidationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
        endpoint: z.string().min(1),
        checkedAt: z.string().min(1),
        /** SHA-256 of the cached normalised text the chunks were cut from (the reading's document hash). */
        documentHash: sha,
      })
      .strict(),
    licence: z.object({ class: z.literal("open"), attribution: z.string().min(1) }).strict(),
    /** How to read a chunk's status: never stored here. */
    statusNote: z.string().min(1),
    /** Paragraphs or points an amending act deleted (a "▼M1 —————" marker in the consolidated text). */
    deletions: z.array(z.object({ reference: z.string().min(1), marker: z.string(), amendedBy: z.string().min(1) }).strict()),
    chunks: z.array(corpusChunkSchema).min(1),
  })
  .strict();

export type CorpusFile = z.infer<typeof corpusFileSchema>;
export type CorpusChunk = z.infer<typeof corpusChunkSchema>;
