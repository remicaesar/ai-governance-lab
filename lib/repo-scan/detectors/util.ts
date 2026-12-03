/** Small helpers shared by the detectors. */
import type { DetectorHit, FindingCategory, ScanFile } from "../types";

export const base = (p: string) => p.split("/").pop() ?? p;
export const JS_CODE = /\.(?:[cm]?[jt]sx?)$/i;
export const PY_CODE = /\.py$/i;
export const isCode = (p: string) => JS_CODE.test(p) || PY_CODE.test(p) || /\.(?:go|rb|java|kt|cs|rs|php)$/i.test(p);
export const isConfig = (p: string) => /\.(?:json|ya?ml|toml|ini|cfg)$/i.test(p);

export type HitInput = { category: FindingCategory; subject: string; line: number; confidence?: DetectorHit["confidence"]; basis?: DetectorHit["basis"]; evidence?: string; promptLines?: [number, number] };

/** A hit at a 1-based line; the evidence defaults to that line (the scanner redacts and cuts it, and replaces it when the line is prompt text). */
export function hit(file: ScanFile, h: HitInput): DetectorHit {
  return {
    category: h.category,
    subject: h.subject,
    lineStart: h.line,
    confidence: h.confidence ?? "high",
    basis: h.basis ?? "observed",
    evidence: h.evidence ?? file.lines[h.line - 1] ?? "",
    ...(h.promptLines ? { promptLines: h.promptLines } : {}),
  };
}

/** The 1-based line of the first line matching `re` at or after `from` (1-based), or 0. */
export function lineOf(file: ScanFile, re: RegExp, from = 1): number {
  for (let i = from - 1; i < file.lines.length; i++) if (re.test(file.lines[i])) return i + 1;
  return 0;
}

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
