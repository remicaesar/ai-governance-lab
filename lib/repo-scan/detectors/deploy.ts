/** Deployment: container files, CI workflows, the provider key names they pass, and model ids named in code or configuration. */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { keyHit } from "./env";
import { codeLines } from "./comments";
import { base, hit, isCode, isConfig } from "./util";

const CONTAINER = (p: string) => /^(?:Dockerfile|Containerfile)(?:\..+)?$/.test(base(p)) || /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/.test(base(p));
const CI = (p: string) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p) || p === ".gitlab-ci.yml" || p === "azure-pipelines.yml" || p === ".circleci/config.yml" || p === "bitbucket-pipelines.yml";

function container(file: ScanFile): DetectorHit[] {
  const i = file.lines.findIndex((l) => /^\s*(?:FROM\s|services\s*:)/i.test(l));
  return [hit(file, { category: "deployment", subject: "container", line: i >= 0 ? i + 1 : 1 })];
}

function ci(file: ScanFile): DetectorHit[] {
  return [hit(file, { category: "deployment", subject: `ci:${/^[A-Za-z0-9_./-]{1,200}$/.test(file.path) ? file.path : "(unusual path)"}`, line: 1 })];
}

const ENV_KEY = /^\s*(?:-\s*)?(?:ENV\s+|ARG\s+|export\s+)?([A-Z][A-Z0-9_]{2,})\s*(?::|=|\s)/;

function ciEnv(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    const m = ENV_KEY.exec(line);
    const h = m ? keyHit(m[1]) : null;
    if (m && h) out.push(hit(file, { category: h.category, subject: h.subject, line: i + 1, evidence: m[1] }));
  });
  return out;
}

const MODEL_ID = /["'`]((?:claude-(?:opus|sonnet|haiku|instant|[0-9])[a-z0-9.-]*)|(?:gpt-(?:[0-9]|4o)[a-z0-9.-]*)|(?:gemini-[0-9][a-z0-9.-]*)|(?:mistral-(?:large|medium|small|tiny)[a-z0-9.-]*)|(?:command-r[a-z0-9.-]*)|(?:text-embedding-[a-z0-9.-]+)|(?:llama-?[0-9][a-z0-9.-]*))["'`]/gi;

function modelId(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    const seen = new Set<string>();
    for (const m of line.matchAll(MODEL_ID)) {
      const id = m[1].toLowerCase();
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(hit(file, { category: "provider", subject: `model:${id}`, line: i + 1 }));
    }
  });
  return out;
}

export const deployDetectors: Detector[] = [
  { id: "deploy.container", version: "1", categories: ["deployment"], matches: CONTAINER, detect: container },
  { id: "deploy.ci", version: "1", categories: ["deployment"], matches: CI, detect: ci },
  { id: "deploy.ci-env", version: "1", categories: ["provider", "vector_store", "tool", "logging"], matches: (p) => CI(p) || CONTAINER(p), detect: ciEnv },
  { id: "deploy.model-id", version: "2", categories: ["provider"], matches: (p) => isCode(p) || isConfig(p), detect: modelId },
];
