/**
 * The context of a finding (detection research plan §6.1.1, M1): whether the
 * file it is in is production code, a test, a test fixture or documentation.
 * Decided from the path alone, by conventions common across languages, so it
 * is deterministic, needs no file contents and can be recomputed for a
 * finding stored before contexts existed.
 *
 * - fixture: a directory named fixtures, fixture, __fixtures__ or testdata
 *   (Go), anywhere in the path;
 * - test: a directory named test, tests, __tests__, __mocks__, spec, specs or
 *   e2e; or a test file by name: *.test.*, *.spec.*, *_test.go, *_test.py,
 *   test_*.py, conftest.py, *_spec.rb, and FooTest / FooTests / FooIT in Java,
 *   Kotlin, C#, Scala and Swift;
 * - docs: a top-level directory (the first path segment) named docs, doc,
 *   documentation or examples (not example, which is the usual Java package
 *   com.example); deeper down such a folder is usually source or a route
 *   (app/docs/... in a Next.js App Router project), so it stays production; or
 *   a Markdown, MDX, reStructuredText or AsciiDoc file, README, CHANGELOG;
 * - production: everything else.
 *
 * The first that applies wins, in that order: a fixture under tests/ is a
 * fixture, a test under examples/ is a test. Matching is on whole path
 * segments, so src/contest.ts or latest/ are production.
 *
 * Inferred, not observed: a path convention says what a file is for, not
 * whether it ships. A significance rule uses it to keep test, fixture and
 * documentation changes out of the "new" and "removed" rules (lib/repo-scan/diff.ts).
 */
export const FINDING_CONTEXTS = ["production", "test", "fixture", "docs"] as const;
export type FindingContext = (typeof FINDING_CONTEXTS)[number];
export const CONTEXT_LABELS: Record<FindingContext, string> = { production: "production", test: "test", fixture: "test fixture", docs: "documentation" };

const FIXTURE_DIRS = new Set(["fixtures", "fixture", "__fixtures__", "testdata"]);
const TEST_DIRS = new Set(["test", "tests", "__tests__", "__mocks__", "spec", "specs", "e2e"]);
const DOCS_DIRS = new Set(["docs", "doc", "documentation", "examples"]);

const TEST_FILE = [
  /\.(?:test|spec)\.[^./]+$/i, // agent.test.ts, agent.spec.tsx, agent.test.py
  /_test\.(?:go|py)$/i, // handler_test.go, generate_test.py
  /^test_[^/]*\.py$/i, // test_generate.py
  /^conftest\.py$/i,
  /_spec\.rb$/i,
  /^[A-Z]\w*(?:Tests?|IT)\.(?:java|kt|kts|cs|scala|swift)$/, // AgentTest.java (case-sensitive: Contest.java is not a test)
];
const DOCS_FILE = [/\.(?:md|mdx|markdown|rst|adoc)$/i, /^(?:readme|changelog)(?:\.[^/]*)?$/i];

/** The context of a root-relative POSIX path. */
export function contextOf(path: string): FindingContext {
  const parts = path.split("/").filter(Boolean);
  const name = parts.pop() ?? "";
  const dirs = parts.map((p) => p.toLowerCase());
  if (dirs.some((d) => FIXTURE_DIRS.has(d))) return "fixture";
  if (dirs.some((d) => TEST_DIRS.has(d)) || TEST_FILE.some((re) => re.test(name))) return "test";
  if (DOCS_DIRS.has(dirs[0] ?? "") || DOCS_FILE.some((re) => re.test(name))) return "docs";
  return "production";
}

/** A finding's context: the one it carries, else the one its path gives (a finding stored before M1 has none). */
export function contextOfFinding(f: { filePath: string; context?: string | null }): FindingContext {
  return f.context && (FINDING_CONTEXTS as readonly string[]).includes(f.context) ? (f.context as FindingContext) : contextOf(f.filePath);
}
