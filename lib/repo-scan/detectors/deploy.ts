/** Deployment: container files, CI workflows, the provider key names they pass, and model ids named in code or configuration. */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { keyHit } from "./env";
import { codeLines } from "./comments";
import { base, hit, isCode, isConfig } from "./util";

export const CONTAINER = (p: string) => /^(?:Dockerfile|Containerfile)(?:\..+)?$/.test(base(p)) || /^(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/.test(base(p));
export const CI = (p: string) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p) || p === ".gitlab-ci.yml" || p === "azure-pipelines.yml" || p === ".circleci/config.yml" || p === "bitbucket-pipelines.yml";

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

/**
 * Model ids (M2 widened the grammar): Claude, GPT (including gpt-image and
 * gpt-oss), the o-series, DALL-E, Whisper, TTS, OpenAI embeddings, Gemini,
 * Gemma, Mistral's families, Cohere's Command and Embed, Llama, DeepSeek,
 * Qwen, Phi, Grok, and Bedrock's `vendor.model` ids (with a cross-region
 * prefix such as `us.`), each with an optional `:tag` (`llama3.1:8b`,
 * `…-v1:0`). The whole id must match, so `gpt-tokenizer` or `amazon.com` is not one.
 */
const FAMILIES = [
  "claude-(?:opus|sonnet|haiku|instant|[0-9])[a-z0-9.-]*",
  "gpt-(?:[0-9]|4o|image|oss|realtime|audio)[a-z0-9.-]*",
  "chatgpt-4o[a-z0-9.-]*",
  "o[1-9](?:-(?:mini|pro|preview|deep-research)[a-z0-9.-]*|-20[0-9]{2}-[0-9]{2}-[0-9]{2})",
  "dall-e-[23]",
  "(?:whisper|tts)-1(?:-hd)?",
  "text-embedding-[a-z0-9.-]+",
  "gemini-(?:[0-9]|pro|flash|exp|embedding)[a-z0-9.-]*",
  "gemma-?[0-9][a-z0-9.-]*",
  "mistral-(?:large|medium|small|tiny|embed|saba|ocr)[a-z0-9.-]*",
  "open-(?:mistral|mixtral)-[a-z0-9.-]+",
  "(?:codestral|ministral|pixtral|magistral|devstral)-[a-z0-9.-]+",
  "command-r[a-z0-9.+-]*",
  "command-a-[a-z0-9.-]+",
  "embed-(?:english|multilingual)-[a-z0-9.-]+",
  "llama-?[0-9][a-z0-9.-]*",
  "deepseek-(?:chat|reasoner|coder|r1|v[0-9]|llm|math|vl)[a-z0-9.-]*",
  "qwen(?:[0-9][0-9.]*)?-[a-z0-9.-]+",
  "qwq-[a-z0-9.-]+",
  "phi-?[0-9][a-z0-9.-]*",
  "grok-[0-9][a-z0-9.-]*",
];
const BEDROCK = "(?:(?:us|eu|apac|global|us-gov)\\.)?(?:anthropic\\.claude|amazon\\.(?:titan|nova|rerank)|meta\\.llama|mistral\\.(?:mistral|mixtral|pixtral)|cohere\\.(?:command|embed|rerank)|ai21\\.(?:jamba|j2)|deepseek\\.(?:r1|v3)|openai\\.gpt-oss|qwen\\.qwen|writer\\.palmyra)[a-z0-9.-]*";
const MODEL_ID = new RegExp(`^(?:${FAMILIES.join("|")}|${BEDROCK})(?::[a-z0-9.-]+)?$`, "i");
/** An o-series id with no suffix (`o3`) is a model only where the code says so (`model="o3"`, `model: o3`). */
const O_BARE = /^o[1-9]$/i;
const MODEL_CONTEXT = /\bmodel(?:_?(?:id|name))?["']?\s*[:=]\s*$/i;

/** Gateway and eval-tool prefixes before an id: `anthropic:messages:claude-…` (promptfoo), `openai/gpt-4o` (LiteLLM), `bedrock:anthropic.claude-…`. */
const VENDOR_PREFIX = new Set(["openai", "anthropic", "azure", "azureopenai", "bedrock", "vertex", "vertex_ai", "vertexai", "google", "gemini", "mistral", "mistralai", "cohere", "ollama", "groq", "together", "together_ai", "openrouter", "deepseek", "xai", "huggingface", "hf", "fireworks", "fireworks_ai", "perplexity", "replicate", "litellm"]);

/** The model id a string or token names, after any vendor prefix, or null. */
export function modelIdOf(token: string, modelContext: boolean): string | null {
  let s = token.trim();
  for (let k = 0; k < 4; k++) {
    if (MODEL_ID.test(s) || (modelContext && O_BARE.test(s))) return s.toLowerCase();
    const m = /^([A-Za-z][\w-]*)[:/](.+)$/.exec(s);
    if (!m || (k === 0 && !VENDOR_PREFIX.has(m[1].toLowerCase()))) return null;
    s = m[2];
  }
  return null;
}

/** Each quoted string on a line: [start index of its content, content]. Quotes inside are not allowed, so `"use 'gpt-4o' here"` yields `gpt-4o`. */
const QUOTED = /(["'`])([^"'`\n]{1,200})(?=\1)/g;
/** An unquoted YAML value or list item that is a single token (`model: gemini-2.5-flash`, `- anthropic:messages:claude-haiku-4-5`); prose values are not read. */
const BARE_VALUE = /^(\s*(?:-\s+)?(?:["']?[A-Za-z_][\w.-]{0,120}["']?\s*:\s+)?)([^\s"'`,[\]{}()#]{2,200}?)[.;]?\s*$/;
/** Keys on a configuration line: `"key":`, `key:` followed by space or the end, `key =`. */
const CONFIG_KEYS = /["']([A-Za-z_][\w.-]{0,120})["']\s*:|(?:^|[\s{,-])([A-Za-z_][\w.-]{0,120})\s*:(?=\s|$)|(?:^|[\s{,])([A-Za-z_][\w.-]{0,120})\s*=(?!=)/g;
/** Words of a key that make its value display text, not configuration: `model_badge`, `heroTitle`, `ai_label`. */
const DISPLAY_KEY_WORDS = new Set(["badge", "label", "title", "subtitle", "description", "desc", "text", "copy", "tagline", "hero", "headline", "heading", "subhead", "caption", "alt", "placeholder", "tooltip", "message", "banner", "marketing", "blurb"]);
const keyWords = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[_.-]+/);

/** The keys of a configuration line, in order, each with the index where it ends (read once per line). */
const keysOf = (line: string) => [...line.matchAll(CONFIG_KEYS)].map((m) => ({ end: (m.index ?? 0) + m[0].length, key: (m[1] ?? m[2] ?? m[3])! }));

/** The key governing position `at` (the last key ending at or before it), or null for a list item or bare value. */
function keyBefore(keys: { end: number; key: string }[], at: number): string | null {
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].end <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo ? keys[lo - 1].key : null;
}

const isIac = (p: string) => /\.(?:tf|tfvars|hcl)$/i.test(p);

/**
 * Model ids in code (a whole string literal, optionally after a vendor
 * prefix) and in configuration and Terraform (also an unquoted YAML value or
 * list item). In configuration a value under a display-text key
 * (`"model_badge": "gpt-4o"` in marketing copy) does not count.
 */
function modelId(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  const config = isConfig(file.path) || isIac(file.path);
  codeLines(file).forEach((line, i) => {
    const seen = new Set<string>();
    const keys = config ? keysOf(line) : [];
    const consider = (token: string, at: number) => {
      const key = config ? keyBefore(keys, at) : null;
      if (key !== null && keyWords(key).some((w) => DISPLAY_KEY_WORDS.has(w))) return;
      const before = line.slice(0, Math.max(0, at - 1));
      const context = config ? key !== null && /model/i.test(key) : MODEL_CONTEXT.test(before);
      const id = modelIdOf(token, context);
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push(hit(file, { category: "provider", subject: `model:${id}`, line: i + 1 }));
    };
    for (const m of line.matchAll(QUOTED)) consider(m[2], (m.index ?? 0) + 1);
    const bare = config ? BARE_VALUE.exec(line) : null;
    if (bare) consider(bare[2], bare[1].length);
  });
  return out;
}

export const deployDetectors: Detector[] = [
  { id: "deploy.container", version: "1", categories: ["deployment"], matches: CONTAINER, detect: container },
  { id: "deploy.ci", version: "1", categories: ["deployment"], matches: CI, detect: ci },
  { id: "deploy.ci-env", version: "1", categories: ["provider", "vector_store", "tool", "logging"], matches: (p) => CI(p) || CONTAINER(p), detect: ciEnv },
  { id: "deploy.model-id", version: "3", categories: ["provider"], matches: (p) => isCode(p) || isConfig(p) || isIac(p), detect: modelId },
];
