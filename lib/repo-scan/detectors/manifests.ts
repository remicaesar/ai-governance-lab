/**
 * Dependency manifests: package.json, requirements*.txt, pyproject.toml,
 * Pipfile; since M2 also go.mod, Maven pom.xml, Gradle build files
 * (build.gradle, build.gradle.kts), Gradle version catalogues
 * (*.versions.toml), Cargo.toml, Gemfile, composer.json, conda
 * environment.yml and setup.cfg. Each is read as text, by file name and
 * content only: nothing is executed or resolved. Lockfiles are not read.
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeLines } from "./comments";
import { composerPackage, goModule, jvmCoordinate, npmPackage, pyPackage, rubyGem, rustCrate, type PackageHit } from "./packages";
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

const NPM_KEYS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
const COMPOSER_KEYS = ["require", "require-dev"];

/** A JSON manifest (package.json, composer.json): the package names under the dependency keys. */
function jsonDeps(file: ScanFile, keys: string[], lookup: (name: string) => PackageHit[]): DetectorHit[] {
  let json: unknown;
  try {
    json = JSON.parse(file.text);
  } catch {
    return [];
  }
  if (!json || typeof json !== "object") return [];
  const out: DetectorHit[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    const deps = (json as Record<string, unknown>)[key];
    if (!deps || typeof deps !== "object") continue;
    for (const name of Object.keys(deps as object)) {
      const ps = lookup(name);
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

/** requirements*.txt, pyproject.toml and Pipfile. */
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
 * setup.cfg: the requirements of `install_requires` in [options] and of
 * every key in [options.extras_require], on the key's line or on its
 * indented continuation lines.
 */
function setupCfg(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  let section = "";
  let reqs = false;
  codeLines(file).forEach((line, i) => {
    if (/^\s*;/.test(line)) return;
    const header = /^\s*\[([^\]]+)\]/.exec(line);
    if (header) {
      section = header[1].trim().toLowerCase();
      reqs = false;
      return;
    }
    let value: string | null = null;
    if (/^\S/.test(line)) {
      const kv = /^([\w.-]+)\s*[=:]\s*(.*)$/.exec(line);
      reqs = !!kv && ((section === "options" && kv[1].toLowerCase() === "install_requires") || section === "options.extras_require");
      value = reqs && kv ? kv[2] : null;
    } else if (reqs) value = line;
    const m = value ? REQ_LINE.exec(value) : null;
    if (m) push(file, out, new Set(), pyPackage(m[1]), i + 1);
  });
  return out;
}

/** conda's names for packages whose PyPI name differs. */
const CONDA_ALIAS: Record<string, string> = { pytorch: "torch", "py-xgboost": "xgboost" };
/** A conda or pip list item: `- scikit-learn=1.6`, `- conda-forge::xgboost>=2`, `- torch==2.8`. */
const CONDA_ITEM = /^\s*-\s*(?:[\w.-]+::)?([A-Za-z0-9][A-Za-z0-9._-]*)/;

/** conda environment.yml: the items of the top-level `dependencies:` list, including its nested `pip:` list, mapped with the Python table. */
function conda(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const seen = new Set<string>();
  let deps = false;
  codeLines(file).forEach((line, i) => {
    if (/^\S/.test(line)) {
      deps = /^dependencies\s*:/.test(line);
      return;
    }
    const m = deps ? CONDA_ITEM.exec(line) : null;
    if (!m) return;
    const name = m[1].toLowerCase();
    push(file, out, seen, pyPackage(Object.hasOwn(CONDA_ALIAS, name) ? CONDA_ALIAS[name] : name), i + 1);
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

/** A Cargo dependency table: [dependencies], [dev-dependencies], [build-dependencies], [workspace.dependencies], [target.'…'.dependencies]. */
const CARGO_SECTION = /^\s*\[\s*(?:[^\]]*\.)?(?:dev-|build-)?dependencies\s*\]/;
/** A table for one crate: [dependencies.serde], [dev-dependencies.tch]. */
const CARGO_CRATE_TABLE = /^\s*\[\s*(?:[^\]]*\.)?(?:dev-|build-)?dependencies\.([A-Za-z0-9_-]+)\s*\]/;

/** Cargo.toml: each crate key in a dependency table, and each [dependencies.<crate>] table. */
function cargo(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const seen = new Set<string>();
  let deps = false;
  codeLines(file).forEach((line, i) => {
    if (/^\s*\[/.test(line)) {
      const table = CARGO_CRATE_TABLE.exec(line);
      if (table) push(file, out, seen, rustCrate(table[1]), i + 1);
      deps = !table && CARGO_SECTION.test(line);
      return;
    }
    const m = deps ? /^\s*([A-Za-z0-9_-]+)\s*=/.exec(line) : null;
    if (m) push(file, out, seen, rustCrate(m[1]), i + 1);
  });
  return out;
}

/** Gemfile: each `gem "name"` line. */
function gemfile(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const seen = new Set<string>();
  codeLines(file).forEach((line, i) => {
    const m = /^\s*gem\s*\(?\s*["']([A-Za-z0-9_.-]+)["']/.exec(line);
    if (m) push(file, out, seen, rubyGem(m[1]), i + 1);
  });
  return out;
}

export const manifestsDetectors: Detector[] = [
  { id: "manifests.npm", version: "2", categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"], matches: (p) => base(p) === "package.json", detect: (file) => jsonDeps(file, NPM_KEYS, npmPackage) },
  {
    id: "manifests.python",
    version: "3",
    categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"],
    matches: (p) => /^requirements[\w.-]*\.txt$/i.test(base(p)) || ["pyproject.toml", "Pipfile", "setup.cfg"].includes(base(p)) || /^environment\.ya?ml$/.test(base(p)),
    detect: (file) => (base(file.path) === "setup.cfg" ? setupCfg(file) : /^environment\.ya?ml$/.test(base(file.path)) ? conda(file) : python(file)),
  },
  { id: "manifests.go", version: "1", categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"], matches: (p) => base(p) === "go.mod", detect: gomod },
  {
    id: "manifests.java",
    version: "1",
    categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"],
    matches: (p) => base(p) === "pom.xml" || /^build\.gradle(?:\.kts)?$/.test(base(p)) || /\.versions\.toml$/.test(base(p)),
    detect: (file) => (base(file.path) === "pom.xml" ? maven(file) : gradle(file)),
  },
  { id: "manifests.rust", version: "1", categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"], matches: (p) => base(p) === "Cargo.toml", detect: cargo },
  { id: "manifests.ruby", version: "1", categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"], matches: (p) => base(p) === "Gemfile", detect: gemfile },
  { id: "manifests.php", version: "1", categories: ["provider", "framework", "mcp", "vector_store", "tool", "logging"], matches: (p) => base(p) === "composer.json", detect: (file) => jsonDeps(file, COMPOSER_KEYS, composerPackage) },
];
