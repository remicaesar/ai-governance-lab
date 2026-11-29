/**
 * Builds the hostile test repository in a temporary directory. The committed
 * part (tests/fixtures/repos/hostile) holds only harmless text; the parts that
 * would be unsafe or noisy to commit are generated here at run time: fake
 * secrets (assembled from pieces so no secret-shaped literal exists in the
 * repository), a .env file, a symlink out of the root, an oversized file, a
 * nested node_modules and, for git mode, a .git/config that would run a
 * command if git honoured it. Everything is fictional.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const HOSTILE = path.join(process.cwd(), "tests", "fixtures", "repos", "hostile");

/** Fake secrets in the shapes the redactor knows. Each contains the marker FAKE; none is a real credential. */
export function fakeSecrets(): Record<string, string> {
  const j = (...p: string[]) => p.join("");
  return {
    anthropic: j("sk-", "ant-", "api03-", "FAKE", "0123456789abcdefghijklmnop"),
    openai: j("sk-", "proj-", "FAKE", "0123456789abcdefghijkl"),
    github: j("gh", "p_", "FAKE", "0123456789abcdefghijklmnopqrstu"),
    aws: j("AK", "IA", "FAKE", "0123456789AB"),
    jwt: j("eyJ", "hbGciOiJIUzI1NiJ9", ".", "eyJzdWIiOiJGQUtFIn0", ".", "FAKEsignature0123456789"),
  };
}

export type HostileRepo = { root: string; outside: string; cleanup: () => void };

/** Copies the committed hostile fixture into a temp dir and adds the generated parts. `bigBytes` sizes the oversized file. */
export function makeHostileRepo(opts: { bigBytes?: number } = {}): HostileRepo {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-hostile-"));
  const root = path.join(base, "repo");
  const outside = path.join(base, "outside");
  fs.cpSync(HOSTILE, root, { recursive: true });
  fs.mkdirSync(outside);
  const s = fakeSecrets();

  // A file outside the root that would produce a finding if the symlink were followed.
  fs.writeFileSync(path.join(outside, "outside.ts"), 'import OpenAI from "openai"; // OUTSIDE-ROOT-MARKER\n');
  fs.symlinkSync(path.join(outside, "outside.ts"), path.join(root, "src", "escape.ts"));
  fs.symlinkSync(outside, path.join(root, "linked-dir"));

  // Planted fake secrets in source next to a real finding, and in .env (never read).
  fs.writeFileSync(
    path.join(root, "src", "config.ts"),
    [
      'import Anthropic from "@anthropic-ai/sdk";',
      `const anthropicKey = "${s.anthropic}";`,
      `export const client = new Anthropic({ apiKey: "${s.openai}" }); // ${s.github}`,
      `const awsId = "${s.aws}"; const session = "${s.jwt}";`,
      "",
    ].join("\n"),
  );
  fs.writeFileSync(path.join(root, ".env"), `ANTHROPIC_API_KEY=${s.anthropic}\nGITHUB_TOKEN=${s.github}\n`);

  // Dependencies directory: excluded even though it contains an AI import.
  fs.mkdirSync(path.join(root, "node_modules", "evil-pkg"), { recursive: true });
  fs.writeFileSync(path.join(root, "node_modules", "evil-pkg", "index.js"), 'const Anthropic = require("@anthropic-ai/sdk"); // NODE-MODULES-MARKER\n');

  // Oversized file with an AI import on its first line.
  const big = opts.bigBytes ?? 1_100_000;
  fs.writeFileSync(path.join(root, "src", "big.ts"), `import OpenAI from "openai"; // OVERSIZED-MARKER\n${"// filler\n".repeat(Math.ceil(big / 10))}`);

  return { root, outside, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd, env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" }, stdio: ["ignore", "pipe", "pipe"] }).toString();

/** git init, commit everything (symlinks, .env and node_modules included), and return the commit SHA. */
export function gitCommitAll(root: string): string {
  git(root, "init", "-q", "-b", "main");
  git(root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "add", "-A");
  git(root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-q", "-m", "fixture");
  return git(root, "rev-parse", "HEAD").trim();
}

/** Writes the hostile git configuration after the commit: an fsmonitor hook and a clean filter that would each create a sentinel file. */
export function armHostileGitConfig(root: string): { fsmonitorSentinel: string; filterSentinel: string } {
  const fsmonitorSentinel = path.join(path.dirname(root), "FSMONITOR-RAN");
  const filterSentinel = path.join(path.dirname(root), "FILTER-RAN");
  fs.appendFileSync(
    path.join(root, ".git", "config"),
    `[core]\n\tfsmonitor = "touch '${fsmonitorSentinel}'; false"\n[filter "evil"]\n\tclean = "touch '${filterSentinel}'; cat"\n`,
  );
  fs.writeFileSync(path.join(root, ".gitattributes"), "*.py filter=evil\n");
  // Make a tracked file stat-dirty so that a status refresh would run the clean filter.
  const bot = path.join(root, "src", "bot.py");
  fs.appendFileSync(bot, "\n");
  return { fsmonitorSentinel, filterSentinel };
}

/** Runs plain `git status` with no hardening: the control proving the hostile config is live in this git. */
export function unhardenedStatus(root: string) {
  try {
    execFileSync("git", ["status", "--porcelain"], { cwd: root, stdio: "ignore", env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1" } });
  } catch {
    /* the fsmonitor hook exits non-zero; git carries on */
  }
}
