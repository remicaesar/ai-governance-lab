/**
 * The deterministic half of the assessment's plan step (§6.3 "Plan"): the
 * scan's findings grouped into candidate AI systems, the questions to answer
 * for each, and the evidence the findings alone give for each signal-map
 * entry. Pure and deterministic: the same findings and files give the same
 * seed, and the model starts from it.
 *
 * A candidate is a deployment unit (the nearest directory holding a manifest
 * such as package.json, pyproject.toml, go.mod or a Dockerfile; the
 * repository root otherwise) with at least one finding that shows AI in use
 * (a model provider, a model, an AI framework, an agent or an MCP server).
 * Every other finding goes to the candidate of its unit, or to the nearest
 * enclosing candidate, or stays unassigned. Rejected findings are left out
 * everywhere, as in the model assist.
 */
import { SIGNAL_MAP, signalMatches } from "@/lib/signal-map";
import type { SignalMapFile } from "@/lib/signal-map/schema";
import { LIMITS, type ReportEvidence } from "./schema";
import { viewLine, type ToolFinding } from "./tools";

export const MANIFESTS = new Set(["package.json", "requirements.txt", "pyproject.toml", "setup.py", "Pipfile", "go.mod", "pom.xml", "build.gradle", "build.gradle.kts", "Cargo.toml", "Gemfile", "composer.json", "Dockerfile"]);
/** Categories whose findings show AI in use, and so start a candidate. */
export const CORE_CATEGORIES = new Set(["provider", "model", "framework", "agent", "mcp"]);

/** The questions §6.3 lists for every candidate. */
export const STANDARD_QUESTIONS = [
  "Where is the model called, through which client, and with which model ids?",
  "What can the model do: which tools and actions can it invoke, and with what effect outside the program?",
  "Who sees or relies on the output (end users, staff, other systems)?",
  "Is there a gate (an approval, a confirmation, a limit or a kill switch) before an action, and is it on every path?",
  "Is there logging or tracing of inputs, outputs and actions, and where does it go?",
  "What data flows into the model (user input, records, documents, personal data), and from where?",
];

export type SeedCandidate = { id: string; unit: string; name: string; findingIds: number[]; providers: string[]; entryIds: string[]; questions: string[] };
export type SeedRow = { candidateId: string; entryId: string; entryTitle: string; state: "observed" | "inferred"; findingIds: number[]; evidence: ReportEvidence[] };
export type SeedPlan = { candidates: SeedCandidate[]; unassignedFindingIds: number[]; evidenceRows: SeedRow[]; notes: string[] };

const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const ancestors = (dir: string): string[] => {
  const out = [dir];
  while (dir) {
    dir = dirOf(dir);
    out.push(dir);
  }
  return out;
};

/** The deployment unit of a file: its nearest ancestor directory holding a manifest, else the root (""). */
export function unitOf(file: string, units: Set<string>): string {
  return ancestors(dirOf(file)).find((d) => units.has(d)) ?? "";
}

export function seedPlan(findings: ToolFinding[], files: string[], map: SignalMapFile = SIGNAL_MAP): SeedPlan {
  const live = findings.filter((f) => f.status !== "rejected").sort((a, b) => a.id - b.id);
  const units = new Set<string>([""]);
  for (const f of files) {
    const base = f.split("/").pop() ?? f;
    if (MANIFESTS.has(base)) units.add(dirOf(f));
  }
  const byUnit = new Map<string, ToolFinding[]>();
  for (const f of live) {
    const u = unitOf(f.filePath, units);
    byUnit.set(u, [...(byUnit.get(u) ?? []), f]);
  }
  const notes: string[] = [];
  let coreUnits = [...byUnit.entries()].filter(([, fs]) => fs.some((f) => CORE_CATEGORIES.has(f.category))).map(([u]) => u);
  coreUnits.sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a < b ? -1 : a > b ? 1 : 0));
  if (coreUnits.length > LIMITS.candidates) {
    notes.push(`${coreUnits.length} deployment units show AI in use; the seed plan keeps the first ${LIMITS.candidates} and their findings, and lists the rest as unassigned.`);
    coreUnits = coreUnits.slice(0, LIMITS.candidates);
  }
  const ids = new Map(coreUnits.map((u, k) => [u, `K${k + 1}`]));
  const owner = (u: string) => ancestors(u).find((a) => ids.has(a));
  const members = new Map<string, ToolFinding[]>();
  const unassigned: number[] = [];
  for (const [u, fs] of byUnit) {
    const o = owner(u);
    if (o === undefined) unassigned.push(...fs.map((f) => f.id));
    else members.set(o, [...(members.get(o) ?? []), ...fs]);
  }
  const candidates: SeedCandidate[] = coreUnits.map((u) => {
    const fs = (members.get(u) ?? []).sort((a, b) => a.id - b.id);
    const entryIds = map.entries.filter((e) => fs.some((f) => e.signals.some((sg) => signalMatches(sg, f)))).map((e) => e.id);
    return {
      id: ids.get(u)!,
      unit: u || ".",
      name: `AI use in ${u || "the repository root"}`,
      findingIds: fs.map((f) => f.id),
      providers: [...new Set(fs.filter((f) => f.category === "provider").map((f) => viewLine(f.subject)))],
      entryIds,
      questions: STANDARD_QUESTIONS,
    };
  });
  const evidenceRows: SeedRow[] = [];
  for (const c of candidates) {
    const fs = (members.get(c.unit === "." ? "" : c.unit) ?? []).sort((a, b) => a.id - b.id);
    for (const e of map.entries) {
      const hit = fs.filter((f) => e.signals.some((sg) => signalMatches(sg, f)));
      if (!hit.length) continue;
      evidenceRows.push({
        candidateId: c.id,
        entryId: e.id,
        entryTitle: e.title,
        state: hit.some((f) => f.basis === "observed") ? "observed" : "inferred",
        findingIds: hit.map((f) => f.id),
        evidence: hit.slice(0, LIMITS.evidencePerItem).map((f) => ({ path: f.filePath, line: Math.max(1, f.lineStart), quote: viewLine(f.evidence).slice(0, LIMITS.quote), findingId: f.id, withheld: false })),
      });
    }
  }
  return { candidates, unassignedFindingIds: unassigned.sort((a, b) => a - b), evidenceRows, notes };
}
