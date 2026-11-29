/** Dependency manifests: package.json, requirements*.txt, pyproject.toml, Pipfile. */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { npmPackage, pyPackage, type PackageHit } from "./packages";
import { base, escapeRe, hit, lineOf } from "./util";

const DEP_KEYS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

function npm(file: ScanFile): DetectorHit[] {
  let json: unknown;
  try {
    json = JSON.parse(file.text);
  } catch {
    return [];
  }
  if (!json || typeof json !== "object") return [];
  const out: DetectorHit[] = [];
  for (const key of DEP_KEYS) {
    const deps = (json as Record<string, unknown>)[key];
    if (!deps || typeof deps !== "object") continue;
    for (const name of Object.keys(deps as object)) {
      const p = npmPackage(name);
      if (!p) continue;
      const line = lineOf(file, new RegExp(`"${escapeRe(name)}"\\s*:`));
      if (line) out.push(hit(file, { category: p.category, subject: p.subject, line }));
    }
  }
  return out;
}

const REQ_LINE = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(?:[<>=!~;@ ]|$)/;
const PY_QUOTED = /["']([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(?:[<>=!~;@ ][^"']*)?["']/g;
const PY_KEY = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*=\s*["{]/;

function python(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const isReq = /\.txt$/i.test(file.path);
  file.lines.forEach((raw, i) => {
    const line = raw.replace(/\s#.*$/, "");
    if (/^\s*#/.test(line)) return;
    const names: string[] = [];
    if (isReq) {
      const m = REQ_LINE.exec(line);
      if (m) names.push(m[1]);
    } else {
      for (const m of line.matchAll(PY_QUOTED)) names.push(m[1]);
      const k = PY_KEY.exec(line);
      if (k) names.push(k[1]);
    }
    const seen = new Set<string>();
    for (const n of names) {
      const p: PackageHit | null = pyPackage(n);
      if (!p || seen.has(p.subject)) continue;
      seen.add(p.subject);
      out.push(hit(file, { category: p.category, subject: p.subject, line: i + 1 }));
    }
  });
  return out;
}

export const manifestsDetectors: Detector[] = [
  { id: "manifests.npm", version: "1", categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"], matches: (p) => base(p) === "package.json", detect: npm },
  {
    id: "manifests.python",
    version: "1",
    categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"],
    matches: (p) => /^requirements[\w.-]*\.txt$/i.test(base(p)) || base(p) === "pyproject.toml" || base(p) === "Pipfile",
    detect: python,
  },
];
