/**
 * Dependency manifests: package.json, requirements*.txt, pyproject.toml,
 * Pipfile; since M2 also go.mod, Maven pom.xml, Gradle build files
 * (build.gradle, build.gradle.kts) and Gradle version catalogues
 * (*.versions.toml). Lockfiles are not read.
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeLines } from "./comments";
import { goModule, jvmCoordinate, npmPackage, pyPackage, type PackageHit } from "./packages";
import { base, escapeRe, hit, lineOf } from "./util";

/** One hit per subject per line (a package can stand for a framework and the provider it calls). */
function push(file: ScanFile, out: DetectorHit[], seen: Set<string>, hits: PackageHit[], line: number) {
  for (const p of hits) {
    const key = `${p.subject}|${line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(hit(file, { category: p.category, subject: p.subject, line }));
  }
}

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
  const seen = new Set<string>();
  for (const key of DEP_KEYS) {
    const deps = (json as Record<string, unknown>)[key];
    if (!deps || typeof deps !== "object") continue;
    for (const name of Object.keys(deps as object)) {
      const ps = npmPackage(name);
      if (!ps.length) continue;
      const line = lineOf(file, new RegExp(`"${escapeRe(name)}"\\s*:`));
      if (line) push(file, out, seen, ps, line);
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
    for (const n of names) push(file, out, seen, pyPackage(n), i + 1);
  });
  return out;
}

/**
 * go.mod: each `require` line, in a block or on its own. A dependency marked
 * `// indirect` is left out: the module's own code does not import it.
 */
const GO_REQUIRE = /^\s*(?:require\s+)?([A-Za-z0-9][\w.~-]*(?:\/[\w.~-]+)+)\s+v\S+/;
function gomod(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const seen = new Set<string>();
  let block = false;
  codeLines(file).forEach((line, i) => {
    if (/^\s*require\s*\(/.test(line)) {
      block = true;
      return;
    }
    if (block && /^\s*\)/.test(line)) {
      block = false;
      return;
    }
    if (!block && !/^\s*require\s/.test(line)) return;
    if (/\/\/\s*indirect\b/.test(file.lines[i])) return;
    const m = GO_REQUIRE.exec(line);
    if (m) push(file, out, seen, goModule(m[1]), i + 1);
  });
  return out;
}

/** The text of an XML file with `<!-- … -->` comments blanked to spaces (newlines kept, so lines still count). */
const xmlCode = (text: string) => text.replace(/<!--[\s\S]*?(?:-->|$)/g, (c) => c.replace(/[^\n]/g, " "));
const XML_EL = (name: string) => new RegExp(`<${name}>\\s*([^<\\s]+)\\s*</${name}>`);

/**
 * Maven pom.xml: each <dependency> element's groupId and artifactId, in either
 * order, reported at the artifactId's line. The project's own coordinates,
 * its parent and its plugins are not dependencies and are not read.
 */
function maven(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const seen = new Set<string>();
  let dep: { group?: string; artifact?: string; line?: number } | null = null;
  xmlCode(file.text).split(/\r?\n/).forEach((line, i) => {
    let rest = line;
    while (rest) {
      const open = rest.search(/<dependency>/);
      const close = rest.search(/<\/dependency>/);
      if (dep === null) {
        if (open < 0) return;
        dep = {};
        rest = rest.slice(open + "<dependency>".length);
        continue;
      }
      const inside = close >= 0 ? rest.slice(0, close) : rest;
      const g = XML_EL("groupId").exec(inside);
      const a = XML_EL("artifactId").exec(inside);
      if (g) dep.group = g[1];
      if (a) {
        dep.artifact = a[1];
        dep.line = i + 1;
      }
      if (close < 0) return;
      if (dep.group && dep.artifact && dep.line) push(file, out, seen, jvmCoordinate(dep.group, dep.artifact), dep.line);
      dep = null;
      rest = rest.slice(close + "</dependency>".length);
    }
  });
  return out;
}

/** A quoted Gradle coordinate (`"group:artifact:version"`, `'group:artifact'`, `module = "group:artifact"`). */
const GRADLE_COORD = /["']([A-Za-z0-9_.-]+):([A-Za-z0-9_.-]+)(?::[^"'\s]*)?["']/g;
/** The named form: `group = "…", name = "…"` (Kotlin DSL, version catalogues) or `group: '…', name: '…'` (Groovy). */
const GRADLE_NAMED = /\bgroup\s*[:=]\s*["']([A-Za-z0-9_.-]+)["']\s*,\s*name\s*[:=]\s*["']([A-Za-z0-9_.-]+)["']/g;

/** Gradle build files and version catalogues: dependency coordinates on code lines. */
function gradle(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const seen = new Set<string>();
  codeLines(file).forEach((line, i) => {
    for (const m of line.matchAll(GRADLE_COORD)) push(file, out, seen, jvmCoordinate(m[1], m[2]), i + 1);
    for (const m of line.matchAll(GRADLE_NAMED)) push(file, out, seen, jvmCoordinate(m[1], m[2]), i + 1);
  });
  return out;
}

export const manifestsDetectors: Detector[] = [
  { id: "manifests.npm", version: "2", categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"], matches: (p) => base(p) === "package.json", detect: npm },
  {
    id: "manifests.python",
    version: "2",
    categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"],
    matches: (p) => /^requirements[\w.-]*\.txt$/i.test(base(p)) || base(p) === "pyproject.toml" || base(p) === "Pipfile",
    detect: python,
  },
  { id: "manifests.go", version: "1", categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"], matches: (p) => base(p) === "go.mod", detect: gomod },
  {
    id: "manifests.java",
    version: "1",
    categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"],
    matches: (p) => base(p) === "pom.xml" || /^build\.gradle(?:\.kts)?$/.test(base(p)) || /\.versions\.toml$/.test(base(p)),
    detect: (file) => (base(file.path) === "pom.xml" ? maven(file) : gradle(file)),
  },
];
