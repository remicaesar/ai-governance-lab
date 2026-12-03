import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatMarkdown, formatText, runRepoCheck } from "@/lib/repo-scan/check";
import * as ra from "@/lib/services/repo-assessment";
import { intakeBodyFromResult, readPullRequestEvent } from "@/lib/tide/action";
import { memoryDb } from "./helpers";
import { SIGNIFICANCE_RULES, diffFindings } from "@/lib/repo-scan/diff";
import { DETECTORS } from "@/lib/repo-scan/detectors/registry";
import { proposeCandidate, type ReviewedFinding } from "@/lib/repo-scan/group";
import { detectFile } from "@/lib/repo-scan/scan";
import { CATEGORY_LABELS, FINDING_CATEGORIES, categoryLabel, rawFindingSchema, type RawFinding } from "@/lib/repo-scan/types";

/**
 * Coverage pack B (detection research plan §6.1 item 3, milestone M3):
 * prompts (stored as a hash, a length and a cut excerpt, never in full),
 * AI-interaction disclosure (Art. 50(1)), content provenance and watermarking
 * (Art. 50(2)), biometric and emotion recognition (Art. 5(1)(f)-(g), Annex III
 * point 1), evaluation configs and harnesses, guardrails, post-deployment
 * monitoring, infrastructure as code that deploys managed model services, and
 * model cards; and the new finding categories of decision D7(a). Every
 * fixture is fictional text; the scanner reads it and never runs anything.
 */
const find = (p: string, text: string) => detectFile(p, text);
const lines = (...ls: string[]) => ls.join("\n");
const subjects = (fs: RawFinding[]) => fs.map((f) => `${f.subject}@${f.lineStart}`);
const pick = (fs: RawFinding[], subject: string) => fs.filter((f) => f.subject === subject);
const one = (fs: RawFinding[], subject: string) => {
  const hits = pick(fs, subject);
  expect(hits.length, `findings for ${subject}: ${JSON.stringify(subjects(fs))}`).toBeGreaterThan(0);
  return hits[0];
};
const none = (fs: RawFinding[], subject: string | RegExp) => {
  const hits = fs.filter((f) => (typeof subject === "string" ? f.subject === subject : subject.test(f.subject)));
  expect(hits.map((f) => `${f.subject}@${f.lineStart}`), `unexpected findings for ${String(subject)}`).toEqual([]);
};

const NEW_CATEGORIES = ["model", "prompt", "evaluation", "guardrail", "monitoring", "provenance", "biometric", "disclosure", "infrastructure"] as const;
const OLD_CATEGORIES = ["provider", "framework", "agent", "tool", "mcp", "vector_store", "oversight", "data", "decision", "logging", "deployment"] as const;

describe("finding categories (D7(a))", () => {
  it("adds the nine new categories and keeps every old one, each with a label", () => {
    for (const c of [...NEW_CATEGORIES, ...OLD_CATEGORIES]) {
      expect(FINDING_CATEGORIES).toContain(c);
      expect(CATEGORY_LABELS[c]).toBeTruthy();
    }
    expect(FINDING_CATEGORIES).toHaveLength(20);
  });

  it("labels a stored category it does not know with the category itself, so old or foreign data stays readable", () => {
    expect(categoryLabel("biometric")).toBe(CATEGORY_LABELS.biometric);
    expect(categoryLabel("provider")).toBe(CATEGORY_LABELS.provider);
    expect(categoryLabel("documentation")).toBe("documentation");
    expect(categoryLabel("")).toBe("");
  });

  it("validates a finding in a new category, and a detector reports each new category", () => {
    const f: RawFinding = { detectorId: "x", detectorVersion: "1", category: "guardrail", subject: "guardrail:x", filePath: "a.py", lineStart: 1, lineEnd: 1, evidence: "", confidence: "high", basis: "observed", context: "production" };
    expect(rawFindingSchema.safeParse(f).success).toBe(true);
    const covered = new Set(DETECTORS.flatMap((d) => d.categories));
    for (const c of NEW_CATEGORIES) expect(covered.has(c), c).toBe(true);
  });
});

describe("system prompts and prompt files (hashed, never stored in full)", () => {
  const PROMPT_TS = lines(
    "// Reviewed by the support lead before each release.",
    "export const SYSTEM_PROMPT = `You are Wren, the booking helper for Larkfield Leisure Centre.",
    "Answer questions about class times and memberships.",
    "Never promise a refund; offer a call back from the front desk instead.`;",
  );

  it("reports a multi-line constant at its name, with a hash and a length and only a cut excerpt", () => {
    const f = one(find("src/prompt.ts", PROMPT_TS), "system-prompt");
    expect(f).toMatchObject({ category: "prompt", lineStart: 2, basis: "observed", detectorId: "prompt.system", context: "production" });
    expect(f.evidence).toMatch(/sha256:[0-9a-f]{16}/);
    expect(f.evidence).toMatch(/\d+ chars/);
    expect(f.evidence).toContain("You are Wren");
    expect(f.evidence).not.toContain("Never promise a refund");
    expect(f.evidence).not.toContain("Larkfield Leisure Centre");
  });

  it("changes the evidence when any line of the prompt changes, and keeps it when only the prompt moves", () => {
    const before = one(find("src/prompt.ts", PROMPT_TS), "system-prompt");
    const edited = one(find("src/prompt.ts", PROMPT_TS.replace("offer a call back", "offer a voucher")), "system-prompt");
    const moved = one(find("src/prompt.ts", `\n\n${PROMPT_TS}`), "system-prompt");
    expect(edited.lineStart).toBe(before.lineStart);
    expect(edited.evidence).not.toBe(before.evidence);
    expect(moved.lineStart).toBe(before.lineStart + 2);
    expect(moved.evidence).toBe(before.evidence);
    const [diff] = diffFindings([before], [edited]);
    expect(diff).toMatchObject({ kind: "changed", significance: "medium", rule: "prompt-changed" });
    expect(diff.changes).toContain("evidence");
  });

  it("never stores a short prompt verbatim either", () => {
    const f = one(find("bot.py", 'SYSTEM_PROMPT = "You are terse and polite."\n'), "system-prompt");
    expect(f.evidence).not.toContain("You are terse and polite.");
    expect(f.evidence).toMatch(/25 chars/);
  });

  it("redacts a secret inside the excerpt", () => {
    const f = one(find("bot.py", 'system_prompt = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789 is the key; you are a helper"\n'), "system-prompt");
    expect(f.evidence).not.toMatch(/sk-ant-api03/);
  });

  it("starts the excerpt at the prompt's first words, not at a line continuation", () => {
    const f = one(find("cover.py", 'SYSTEM_PROMPT = """\\\nYou write cover letters for graduate applicants.\nKeep it to one page.\n"""\n'), "system-prompt");
    expect(f.evidence).toMatch(/: "You write/);
  });

  it("reads Python triple-quoted, parenthesised and dedented prompts", () => {
    const triple = find("agent/prompts.py", lines("import textwrap", "", 'SYSTEM_PROMPT = textwrap.dedent("""', "    You triage parcel claims.", "    Escalate anything over the limit.", '""")'));
    expect(one(triple, "system-prompt")).toMatchObject({ lineStart: 3 });
    const paren = find("agent/prompts.py", lines("system_message = (", '    "You draft polite replies to tenants. "', '    "Do not mention rent arrears."', ")"));
    expect(one(paren, "system-prompt")).toMatchObject({ lineStart: 1 });
    expect(one(paren, "system-prompt").evidence).not.toContain("rent arrears");
  });

  it("reads inline system prompts passed to model calls, chat messages and LangChain", () => {
    const anth = find("svc.ts", 'const r = await client.messages.create({ model, system: "You summarise council minutes for residents.", messages });\n');
    expect(one(anth, "system-prompt")).toMatchObject({ lineStart: 1, detectorId: "prompt.system" });
    const chat = find("svc.py", lines("messages = [", '    {"role": "system", "content": "You classify supplier invoices by cost centre."},', '    {"role": "user", "content": text},', "]"));
    expect(one(chat, "system-prompt")).toMatchObject({ lineStart: 2 });
    const lc = find("chain.py", lines("from langchain_core.messages import SystemMessage", 'msgs = [SystemMessage(content="You answer questions about the staff handbook.")]'));
    expect(one(lc, "system-prompt")).toMatchObject({ lineStart: 2 });
    const tpl = find("chain.py", 'prompt = ChatPromptTemplate.from_messages([("system", "You are a careful tax assistant."), ("human", "{q}")])\n');
    expect(one(tpl, "system-prompt")).toMatchObject({ lineStart: 1 });
    const gem = find("gem.py", 'model = genai.GenerativeModel("gemini-2.5-flash", system_instruction="You rewrite notices in plain English.")\n');
    expect(one(gem, "system-prompt")).toMatchObject({ lineStart: 1 });
  });

  it("does not report a prompt passed by name, a non-prose value, or one in a comment", () => {
    none(find("svc.ts", "await client.messages.create({ model, system: SYSTEM_PROMPT, messages });\n"), "system-prompt");
    none(find("svc.py", 'messages = [{"role": "system", "content": prompt}]\n'), "system-prompt");
    none(find("cfg.ts", 'const host = { system: "linux", arch: "arm64" };\n'), "system-prompt");
    none(find("schema.ts", 'scope: z.enum(["system", "organization"]).default("system"),\n'), "system-prompt");
    none(find("roles.py", 'ROLES = ("system", "user", "assistant")\n'), "system-prompt");
    none(find("svc.py", '# SYSTEM_PROMPT = "You are an old prompt we removed."\n'), "system-prompt");
    none(find("svc.ts", '// const SYSTEM_PROMPT = "You are an old prompt we removed.";\n'), "system-prompt");
  });

  it("does not read a path, id or key named after the system prompt as a prompt", () => {
    const py = find("cfg.py", lines('SYSTEM_PROMPT_PATH = "prompts/system.md"', 'system_prompt_id = "sp-123"', 'SYSTEM_MESSAGE_KEY = "system_message"', 'systemPromptFile = "prompts/system prompt for wren.txt"'));
    none(py, "system-prompt");
    none(find("svc.ts", 'const cfg = { systemPromptName: "wren default system prompt", systemMessageVersion: "v2 of the prompt" };\n'), "system-prompt");
    none(find("config/app.yaml", "system_prompt_file: prompts/system.md\nsystem_message_env: WREN_SYSTEM_PROMPT\n"), "system-prompt");
    none(find("infra/main.tf", 'locals {\n  system_prompt_path = "prompts/system.md"\n}\n'), "system-prompt");
    expect(one(find("cfg.py", 'SYSTEM_PROMPT_TEMPLATE = "You are a careful assistant for {team}."\n'), "system-prompt")).toMatchObject({ lineStart: 1 });
  });

  it("still reads a system prompt whose name only ends in letters that spell a suffix", () => {
    const py = find("cfg.py", lines('SYSTEM_PROMPT_KIDS = "You explain swimming rules to children aged six to ten."', 'SYSTEM_PROMPT_HYBRID = "You answer by chat first and hand over to staff after two turns."', 'system_prompt_profile = "You write short member profiles from the sign-up form."'));
    expect(pick(py, "system-prompt").map((f) => f.lineStart)).toEqual([1, 2, 3]);
    const ts = find("svc.ts", lines('export const systemPromptAndroid = "You help members book classes in the Android app.";', 'export const systemPromptForKids = "You explain swimming rules to children aged six to ten.";'));
    expect(pick(ts, "system-prompt").map((f) => f.lineStart)).toEqual([1, 2]);
    none(find("svc.ts", 'export const systemPromptId = "sp-123 for the default flow";\n'), "system-prompt");
  });

  it("reads a Go constant, a YAML block and a Bedrock agent's instruction in Terraform", () => {
    expect(one(find("main.go", "package main\n\nconst systemPrompt = `You route ferry delay questions to the right desk.`\n"), "system-prompt")).toMatchObject({ lineStart: 3 });
    const yaml = find("config/assistant.yaml", lines("name: wren", "system_prompt: |", "  You are Wren.", "  Be brief.", "temperature: 0.2"));
    expect(one(yaml, "system-prompt")).toMatchObject({ lineStart: 2 });
    const tf = lines(
      'resource "aws_bedrockagent_agent" "desk" {',
      '  agent_name       = "desk"',
      '  instruction      = "You help staff find policies. Never change a booking yourself."',
      "}",
      'resource "aws_ssm_parameter" "p" {',
      '  instruction = "not an agent instruction at all, just a field"',
      "}",
    );
    const fs = find("infra/main.tf", tf);
    expect(pick(fs, "system-prompt").map((f) => f.lineStart)).toEqual([3]);
  });

  it("reads prompt files by place and extension, hashing the whole file", () => {
    expect(one(find("prompts/system.md", "You are Wren.\nBe brief.\n"), "system-prompt")).toMatchObject({ category: "prompt", lineStart: 1, detectorId: "prompt.file" });
    expect(one(find("app/prompts/summarise.txt", "Summarise the minutes in five bullets.\n"), "prompt-template")).toMatchObject({ lineStart: 1 });
    expect(one(find("flows/triage.prompty", "---\nname: triage\n---\nsystem:\nYou triage.\n"), "prompt-template")).toMatchObject({ lineStart: 1 });
    none(find("docs/prompts.md", "How we write prompts.\n"), /prompt/);
    const a = one(find("prompts/summarise.txt", "Summarise in five bullets.\n"), "prompt-template");
    const b = one(find("prompts/summarise.txt", "Summarise in three bullets.\n"), "prompt-template");
    expect(a.evidence).not.toBe(b.evidence);
  });
});

describe("AI-interaction disclosure (Art. 50(1)) and AI-content labels", () => {
  it("finds an interaction notice in JSX, strings and i18n files", () => {
    const tsx = find("src/Chat.tsx", lines("export function Chat() {", "  return (", '    <p className="notice">You are chatting with an AI assistant, not a person.</p>', "  );", "}"));
    expect(one(tsx, "ai-disclosure")).toMatchObject({ category: "disclosure", lineStart: 3, basis: "observed", detectorId: "disclosure.notice" });
    const json = find("locales/en.json", '{\n  "botNotice": "You\'re talking to a virtual agent. Ask for a person at any time."\n}\n');
    expect(one(json, "ai-disclosure")).toMatchObject({ lineStart: 2 });
    const py = find("bot.py", 'GREETING = "Hi! I am an AI assistant for Larkfield Leisure Centre."\n');
    expect(one(py, "ai-disclosure")).toMatchObject({ lineStart: 1 });
  });

  it("finds an instruction to disclose inside a prompt, and a label on generated content", () => {
    const p = find("prompt.ts", 'export const SYSTEM_PROMPT = "Always tell the caller that you are an AI system before anything else.";\n');
    expect(one(p, "ai-disclosure")).toMatchObject({ lineStart: 1 });
    const label = find("src/Summary.tsx", "<small>This summary was generated by AI and may contain mistakes.</small>\n");
    expect(one(label, "ai-content-label")).toMatchObject({ category: "disclosure", lineStart: 1 });
  });

  it("does not read marketing, a persona name, a comment or Markdown as a disclosure", () => {
    const fs = find("src/Hero.tsx", lines('<h1>Powered by AI</h1>', '<p>Meet Wren, our virtual assistant.</p>', "{/* TODO: say you are chatting with an AI assistant */}", '// you are chatting with an AI assistant'));
    none(fs, /^ai-/);
    none(find("README.md", "The widget tells customers they are chatting with an AI assistant.\n"), /^ai-/);
  });
});

describe("content provenance and watermarking (Art. 50(2))", () => {
  it("finds C2PA, SynthID and invisible-watermark in manifests and imports", () => {
    const req = find("requirements.txt", lines("c2pa-python==0.12.1", "synthid-text==0.2.1", "invisible-watermark==0.2.0", "pillow==11.3.0"));
    expect(one(req, "content-provenance:c2pa")).toMatchObject({ category: "provenance", lineStart: 1, detectorId: "manifests.python" });
    expect(one(req, "content-provenance:synthid")).toMatchObject({ lineStart: 2 });
    expect(one(req, "content-provenance:invisible-watermark")).toMatchObject({ lineStart: 3 });
    expect(req).toHaveLength(3);
    const py = find("app/sign.py", lines("import json", "import c2pa", "from c2pa import Builder", "from imwatermark import WatermarkEncoder"));
    expect(pick(py, "content-provenance:c2pa").map((f) => f.lineStart)).toEqual([2]);
    expect(one(py, "content-provenance:invisible-watermark")).toMatchObject({ lineStart: 4 });
    const npm = find("package.json", JSON.stringify({ dependencies: { "@contentauth/c2pa-web": "0.4.0", c2pa: "0.2.0" } }, null, 2));
    expect(pick(npm, "content-provenance:c2pa").length).toBe(2);
    const js = find("src/sign.ts", 'import { createC2pa } from "@contentauth/c2pa-web";\n');
    expect(one(js, "content-provenance:c2pa")).toMatchObject({ category: "provenance", detectorId: "imports.js" });
  });

  it("finds a SynthID watermarking config in transformers code", () => {
    const fs = find("gen.py", lines("from transformers import AutoModelForCausalLM, SynthIDTextWatermarkingConfig", "", "wm = SynthIDTextWatermarkingConfig(keys=KEYS, ngram_len=5)"));
    expect(one(fs, "content-provenance:synthid")).toMatchObject({ category: "provenance", lineStart: 3, detectorId: "provenance.code" });
  });
});

describe("biometric and emotion recognition (Art. 5(1)(f)-(g), Annex III point 1)", () => {
  it("finds DeepFace and an emotion analysis, and tells emotion from categorisation", () => {
    expect(one(find("requirements.txt", "deepface==0.0.95\nface-recognition==1.3.0\n"), "biometric:deepface")).toMatchObject({ category: "biometric", lineStart: 1 });
    expect(one(find("requirements.txt", "deepface==0.0.95\nface-recognition==1.3.0\n"), "biometric:face_recognition")).toMatchObject({ lineStart: 2 });
    const py = find("mood.py", lines("from deepface import DeepFace", "", "def mood(p):", '    return DeepFace.analyze(p, actions=["emotion"], enforce_detection=False)'));
    expect(one(py, "biometric:deepface")).toMatchObject({ lineStart: 1, detectorId: "imports.python" });
    expect(one(py, "biometric:emotion-recognition")).toMatchObject({ category: "biometric", lineStart: 4, detectorId: "biometric.calls" });
    none(py, "biometric:categorisation");
    const cat = find("demo.py", 'r = DeepFace.analyze(img_path=p,\n    actions=["age", "gender", "race"])\n');
    expect(one(cat, "biometric:categorisation")).toMatchObject({ lineStart: 1 });
    none(cat, "biometric:emotion-recognition");
    const all = find("demo.py", "r = DeepFace.analyze(p)\n");
    expect(one(all, "biometric:emotion-recognition")).toMatchObject({ lineStart: 1 });
    expect(one(all, "biometric:categorisation")).toMatchObject({ lineStart: 1 });
    none(find("demo.py", "same = DeepFace.verify(a, b)\n"), /emotion|categorisation/);
  });

  it("finds face-api.js and its expression and age-and-gender calls", () => {
    const pkg = find("package.json", JSON.stringify({ dependencies: { "face-api.js": "0.22.2", "@vladmandic/human": "3.3.0" } }, null, 2));
    expect(one(pkg, "biometric:face-api.js")).toMatchObject({ category: "biometric" });
    expect(one(pkg, "biometric:human")).toMatchObject({ category: "biometric" });
    const ts = find("src/watch.ts", lines('import * as faceapi from "face-api.js";', "const a = await faceapi.detectAllFaces(v).withFaceExpressions();", "const b = await faceapi.detectSingleFace(v).withAgeAndGender();"));
    expect(one(ts, "biometric:face-api.js")).toMatchObject({ lineStart: 1 });
    expect(one(ts, "biometric:emotion-recognition")).toMatchObject({ lineStart: 2 });
    expect(one(ts, "biometric:categorisation")).toMatchObject({ lineStart: 3 });
  });

  it("finds AWS Rekognition and Azure Face clients", () => {
    const py = find("faces.py", lines("import boto3", 'rek = boto3.client("rekognition", region_name="eu-west-1")', 'out = rek.detect_faces(Image={"Bytes": b}, Attributes=["ALL"])'));
    expect(one(py, "biometric:aws-rekognition")).toMatchObject({ category: "biometric", lineStart: 2 });
    expect(one(py, "biometric:emotion-recognition")).toMatchObject({ lineStart: 3 });
    expect(one(find("package.json", JSON.stringify({ dependencies: { "@aws-sdk/client-rekognition": "3.900.0" } }, null, 2)), "biometric:aws-rekognition")).toBeTruthy();
    expect(one(find("face.py", "from azure.ai.vision.face import FaceClient\n"), "biometric:azure-face")).toMatchObject({ category: "biometric" });
  });

  it("does not read a camera library, a comment or a word as biometrics", () => {
    none(find("cam.py", "import cv2\nframe = cv2.VideoCapture(0).read()\n"), /^biometric/);
    none(find("x.py", '# we never call DeepFace.analyze(img, actions=["emotion"])\n'), /^biometric/);
    none(find("x.ts", 'const label = "emotion";\n'), /^biometric/);
  });
});

describe("evaluation configs and harnesses", () => {
  it("finds a promptfoo config at its first line, and promptfoo as a dependency", () => {
    const cfg = find("promptfooconfig.yaml", lines("# release suite", "description: smoke", "providers:", "  - anthropic:messages:claude-haiku-4-5"));
    expect(one(cfg, "eval:promptfoo")).toMatchObject({ category: "evaluation", lineStart: 1, detectorId: "eval.config" });
    const pkg = find("package.json", JSON.stringify({ devDependencies: { promptfoo: "0.118.0" } }, null, 2));
    expect(one(pkg, "eval:promptfoo")).toMatchObject({ category: "evaluation", detectorId: "manifests.npm" });
  });

  it("finds lm-eval, deepeval, ragas and inspect in manifests, imports and configs", () => {
    const req = find("requirements.txt", "lm-eval==0.4.9\ndeepeval==3.0\nragas==0.3\ninspect-ai==0.3\n");
    expect(subjects(req)).toEqual(["eval:lm-eval@1", "eval:deepeval@2", "eval:ragas@3", "eval:inspect-ai@4"]);
    expect(req.every((f) => f.category === "evaluation")).toBe(true);
    const py = find("evals/run.py", "import lm_eval\nfrom inspect_ai import Task, task\nfrom deepeval.metrics import AnswerRelevancyMetric\n");
    expect(subjects(py)).toEqual(["eval:lm-eval@1", "eval:inspect-ai@2", "eval:deepeval@3"]);
    const yaml = find("evals/harness.yaml", "model: hf\nmodel_args: pretrained=org/name\ntasks:\n  - hellaswag\n");
    expect(one(yaml, "eval:lm-eval")).toMatchObject({ lineStart: 1, detectorId: "eval.config" });
    none(find("config/app.yaml", "tasks:\n  - nightly\n"), /^eval:/);
  });

  it("finds eval runs in CI workflows", () => {
    const ci = find(".github/workflows/evals.yml", lines("name: evals", "jobs:", "  e:", "    steps:", "      - run: npx promptfoo eval -c promptfooconfig.yaml", "      - run: lm_eval --model hf --tasks mmlu", "      - run: inspect eval tasks/safety.py"));
    expect(one(ci, "eval:promptfoo")).toMatchObject({ lineStart: 5, detectorId: "eval.ci" });
    expect(one(ci, "eval:lm-eval")).toMatchObject({ lineStart: 6 });
    expect(one(ci, "eval:inspect-ai")).toMatchObject({ lineStart: 7 });
    none(find(".github/workflows/ci.yml", "      - run: npm test\n      # - run: npx promptfoo eval\n"), /^eval:/);
  });
});

describe("guardrails", () => {
  it("finds guardrail libraries once per file, and content-safety services", () => {
    const req = find("requirements.txt", "guardrails-ai==0.6.4\nnemoguardrails==0.14\nllm-guard==0.3.16\nazure-ai-contentsafety==1.0.0\n");
    expect(subjects(req)).toEqual(["guardrail:guardrails-ai@1", "guardrail:nemo-guardrails@2", "guardrail:llm-guard@3", "guardrail:azure-content-safety@4"]);
    expect(req.every((f) => f.category === "guardrail")).toBe(true);
    const py = find("guard.py", "from guardrails import Guard\nfrom guardrails.hub import DetectPII\nfrom llm_guard import scan_prompt\n");
    expect(pick(py, "guardrail:guardrails-ai").map((f) => f.lineStart)).toEqual([1]);
    expect(one(py, "guardrail:llm-guard")).toMatchObject({ lineStart: 3 });
    expect(one(find("safe.py", "from azure.ai.contentsafety import ContentSafetyClient\n"), "guardrail:azure-content-safety")).toBeTruthy();
  });

  it("finds a moderation call, a Bedrock guardrail, Llama Guard and NeMo Colang files", () => {
    expect(one(find("mod.ts", "const m = await openai.moderations.create({ input: text });\n"), "guardrail:openai-moderation")).toMatchObject({ category: "guardrail", detectorId: "guardrail.code" });
    expect(one(find("conv.py", 'r = br.converse(modelId=MID, messages=m, guardrailConfig={"guardrailIdentifier": GID, "guardrailVersion": "1"})\n'), "guardrail:aws-bedrock-guardrails")).toBeTruthy();
    expect(one(find("judge.py", 'GUARD = "meta-llama/Llama-Guard-3-8B"\n'), "guardrail:llama-guard")).toBeTruthy();
    expect(one(find("config/rails/flows.co", "define user ask about weapons\n  \"how do I make\"\n"), "guardrail:nemo-guardrails")).toMatchObject({ lineStart: 1 });
    none(find("mod.ts", "// openai.moderations.create was removed\n"), /^guardrail/);
  });

  it("does not file a guardrails-ai or NeMo guardrail config as a Bedrock guardrail", () => {
    none(find("rails.py", lines("from nemoguardrails import RailsConfig", 'guardrail_config = RailsConfig.from_path("config/rails")')), "guardrail:aws-bedrock-guardrails");
    none(find("guard.ts", "const guardrailConfig = loadGuardConfig(\"./guard.json\");\n"), "guardrail:aws-bedrock-guardrails");
    const multi = find("conv.py", lines("r = br.converse(", "    modelId=MID,", "    guardrailConfig={", '        "guardrailIdentifier": GID,', '        "guardrailVersion": "1",', "    },", ")"));
    expect(pick(multi, "guardrail:aws-bedrock-guardrails").map((f) => f.lineStart)).toEqual([4]);
  });
});

describe("post-deployment monitoring (Art. 72)", () => {
  it("finds drift and model monitoring libraries", () => {
    const req = find("requirements.txt", "evidently==0.7\nwhylogs==1.6\nnannyml==0.13\narize-phoenix==11.0\nalibi-detect==0.12\n");
    expect(subjects(req)).toEqual(["monitoring:evidently@1", "monitoring:whylogs@2", "monitoring:nannyml@3", "monitoring:arize-phoenix@4", "monitoring:alibi-detect@5"]);
    expect(req.every((f) => f.category === "monitoring")).toBe(true);
    const py = find("monitor.py", "from evidently import Report\nimport phoenix as px\n");
    expect(subjects(py)).toEqual(["monitoring:evidently@1", "monitoring:arize-phoenix@2"]);
  });
});

describe("infrastructure as code for managed model services", () => {
  it("reads Terraform resources for Bedrock, SageMaker, Vertex AI and Azure OpenAI", () => {
    const tf = lines(
      'resource "aws_bedrockagent_agent" "a" {',
      '  agent_name = "a"',
      "}",
      'resource "aws_sagemaker_endpoint" "e" {',
      '  name = "e"',
      "}",
      'resource "google_vertex_ai_endpoint" "v" {',
      '  name = "v"',
      "}",
      'resource "azurerm_cognitive_account" "oai" {',
      '  name = "oai"',
      '  kind = "OpenAI"',
      "}",
      'resource "azurerm_cognitive_account" "lang" {',
      '  kind = "TextAnalytics"',
      "}",
      'resource "azurerm_cognitive_deployment" "gpt" {',
      '  name = "gpt"',
      "}",
      'resource "aws_s3_bucket" "b" {}',
      'data "aws_bedrock_foundation_model" "m" {',
      '  model_id = "x"',
      "}",
      '# resource "aws_bedrock_guardrail" "g" {}',
      'resource "aws_sagemaker_monitoring_schedule" "mon" {',
      "}",
      'resource "aws_bedrock_guardrail" "g" {',
      "}",
    );
    const fs = find("infra/main.tf", tf);
    expect(subjects(fs.filter((f) => f.category === "infrastructure"))).toEqual([
      "iac:aws-bedrock@1",
      "iac:aws-sagemaker@4",
      "iac:google-vertex-ai@7",
      "iac:azure-openai@10",
      "iac:azure-ai-services@14",
      "iac:azure-openai@17",
      "iac:aws-sagemaker@25",
      "iac:aws-bedrock@27",
    ]);
    expect(one(fs, "iac:aws-bedrock")).toMatchObject({ basis: "observed", detectorId: "iac.terraform" });
    expect(one(fs, "monitoring:sagemaker-model-monitor")).toMatchObject({ category: "monitoring", lineStart: 25 });
    expect(one(fs, "guardrail:aws-bedrock-guardrails")).toMatchObject({ category: "guardrail", lineStart: 27 });
  });

  it("reads CloudFormation in YAML and JSON, and Bicep", () => {
    const cfn = find("stack.yaml", lines("Resources:", "  Agent:", "    Type: AWS::Bedrock::Agent", "  Bucket:", "    Type: AWS::S3::Bucket", "  Ep:", '    Type: "AWS::SageMaker::Endpoint"'));
    expect(subjects(cfn)).toEqual(["iac:aws-bedrock@3", "iac:aws-sagemaker@7"]);
    const json = find("template.json", JSON.stringify({ Resources: { Kb: { Type: "AWS::Bedrock::KnowledgeBase" } } }, null, 2));
    expect(one(json, "iac:aws-bedrock")).toMatchObject({ category: "infrastructure", detectorId: "iac.cloudformation" });
    const bicep = find("main.bicep", lines("resource oai 'Microsoft.CognitiveServices/accounts@2024-10-01' = {", "  name: 'oai'", "  kind: 'OpenAI'", "}", "resource ws 'Microsoft.MachineLearningServices/workspaces@2024-04-01' = {", "}"));
    expect(subjects(bicep)).toEqual(["iac:azure-openai@1", "iac:azure-ml@5"]);
  });

  it("reads Kubernetes manifests and images that serve models", () => {
    const k = find(
      "deploy/llm.yaml",
      lines("apiVersion: serving.kserve.io/v1beta1", "kind: InferenceService", "---", "spec:", "  containers:", "    - image: vllm/vllm-openai:v0.9.2", "      resources:", "        limits:", "          nvidia.com/gpu: 1", "    - image: nginx:1.29"),
    );
    expect(subjects(k)).toEqual(["iac:kserve@2", "iac:vllm@6", "iac:gpu-workload@9"]);
    expect(one(find("Dockerfile", "FROM ghcr.io/huggingface/text-generation-inference:3.3\n"), "iac:hf-tgi")).toMatchObject({ category: "infrastructure", lineStart: 1 });
    none(find("deploy/web.yaml", "kind: Deployment\nspec:\n  containers:\n    - image: nginx:1.29\n"), /^iac:/);
  });
});

describe("model cards, datasheets and the model category", () => {
  it("reads README front matter with licence, datasets and metrics as a model card", () => {
    const md = lines("---", "license: apache-2.0", "base_model: org/base", "datasets:", "  - org/data", "metrics:", "  - accuracy", "---", "", "# model");
    expect(one(find("README.md", md), "model-card")).toMatchObject({ category: "model", lineStart: 1, detectorId: "model.card", context: "docs" });
    expect(one(find("MODEL_CARD.md", "# Model card\n\nIntended use: ...\n"), "model-card")).toMatchObject({ lineStart: 1 });
    expect(one(find("data/DATASHEET.md", "# Datasheet\n"), "datasheet")).toMatchObject({ category: "model" });
    const ds = lines("---", "license: cc-by-4.0", "task_categories:", "  - text-classification", "size_categories:", "  - 10K<n<100K", "---");
    expect(one(find("README.md", ds), "datasheet")).toMatchObject({ lineStart: 1 });
    none(find("README.md", ds), "model-card");
  });

  it("does not read a blog post's front matter or a plain README as a model card", () => {
    none(find("README.md", "---\ntitle: Release notes\ndate: 2026-11-01\n---\n"), /model-card|datasheet/);
    none(find("README.md", "# Project\n\nlicense: MIT\n"), /model-card|datasheet/);
  });

  it("files ML libraries, training, inference and Hub models under model; model files, loads and remote code stay provider until M4", () => {
    expect(one(find("requirements.txt", "scikit-learn==1.7\n"), "ml:scikit-learn")).toMatchObject({ category: "model" });
    expect(one(find("x.py", "import torch\n"), "ml:torch")).toMatchObject({ category: "model" });
    const py = find("score.py", lines("import joblib", "from sklearn.linear_model import LogisticRegression", 'm = joblib.load("models/m.joblib")', "m.fit(X, y)", "p = m.predict_proba(X)"));
    expect(one(py, "ml-training")).toMatchObject({ category: "model" });
    expect(one(py, "ml-inference")).toMatchObject({ category: "model" });
    expect(one(py, "model-load:joblib")).toMatchObject({ category: "provider" });
    expect(one(find("enc.py", 'm = AutoModel.from_pretrained("oakhurst/enc", trust_remote_code=True)\n'), "model:oakhurst/enc")).toMatchObject({ category: "model" });
    expect(one(find("enc.py", 'm = AutoModel.from_pretrained("oakhurst/enc", trust_remote_code=True)\n'), "trust-remote-code")).toMatchObject({ category: "provider" });
  });
});

describe("significance of the new categories (the M4 table)", () => {
  const f = (category: RawFinding["category"], subject: string, filePath = "src/a.py", lineStart = 1, evidence = "x"): RawFinding => ({
    detectorId: "d",
    detectorVersion: "1",
    category,
    subject,
    filePath,
    lineStart,
    lineEnd: lineStart,
    evidence,
    confidence: "high",
    basis: "observed",
    context: "production",
  });

  it("keeps M3's rule ids, in order, among M4's (tests/unit/significance-v2.test.ts covers the new ones)", () => {
    const ids = SIGNIFICANCE_RULES.map((r) => r.id);
    const m3 = ["payment-new", "provider-new", "agent-tool-new", "approval-gate-bypassed", "oversight-removed", "personal-data-new", "approval-call-moved", "model-changed", "mcp-new", "deploy-logging-changed"];
    expect(ids.filter((id) => m3.includes(id))).toEqual(m3);
  });

  it("rates the new categories by M4's rules in production: new biometrics and ML high, a removed disclosure, marking or eval rated, the rest low", () => {
    const added = [f("biometric", "biometric:deepface"), f("biometric", "biometric:emotion-recognition"), f("evaluation", "eval:promptfoo"), f("guardrail", "guardrail:guardrails-ai"), f("monitoring", "monitoring:evidently"), f("provenance", "content-provenance:c2pa"), f("infrastructure", "iac:aws-bedrock", "infra/main.tf"), f("prompt", "system-prompt"), f("disclosure", "ai-disclosure", "src/Chat.tsx"), f("model", "model-card", "MODEL_CARD.md"), f("model", "ml:xgboost", "requirements.txt")];
    const up = Object.fromEntries(diffFindings([], added).map((e) => [e.after!.subject, `${e.significance} ${e.rule}`]));
    expect(up).toEqual({
      "biometric:deepface": "high biometric-new",
      "biometric:emotion-recognition": "high biometric-new",
      "ml:xgboost": "high ml-model-new",
      "eval:promptfoo": "low other",
      "guardrail:guardrails-ai": "low other",
      "monitoring:evidently": "low other",
      "content-provenance:c2pa": "low other",
      "iac:aws-bedrock": "low other",
      "system-prompt": "low other",
      "ai-disclosure": "low other",
      "model-card": "low other",
    });
    const down = Object.fromEntries(diffFindings(added, []).map((e) => [e.before!.subject, `${e.significance} ${e.rule}`]));
    expect(down).toMatchObject({ "ai-disclosure": "high disclosure-removed", "content-provenance:c2pa": "high provenance-removed", "eval:promptfoo": "medium eval-removed", "biometric:deepface": "low other", "guardrail:guardrails-ai": "low other", "monitoring:evidently": "low other", "model-card": "low other", "iac:aws-bedrock": "low other" });
  });

  it("still rates a Hub model swap medium through the subject rule", () => {
    const [a, b] = diffFindings([f("model", "model:org/a", "enc.py")], [f("model", "model:org/b", "enc.py")]).sort((x, y) => x.kind.localeCompare(y.kind));
    expect([a.significance, b.significance]).toEqual(["medium", "medium"]);
  });
});

describe("inventory candidate from the new categories", () => {
  let id = 0;
  const r = (category: RawFinding["category"], subject: string, filePath = "src/a.py", evidence = "x"): ReviewedFinding => ({
    detectorId: "d",
    detectorVersion: "1",
    category,
    subject,
    filePath,
    lineStart: 3,
    lineEnd: 3,
    evidence,
    confidence: "high",
    basis: "observed",
    context: "production",
    id: ++id,
    status: "confirmed",
  });

  it("describes biometric and emotion recognition in the model type, and lists guardrails, evals, monitoring, provenance and managed services as components", () => {
    const c = proposeCandidate([
      r("biometric", "biometric:deepface", "requirements.txt"),
      r("biometric", "biometric:emotion-recognition", "mood.py"),
      r("guardrail", "guardrail:guardrails-ai"),
      r("evaluation", "eval:promptfoo", "promptfooconfig.yaml"),
      r("monitoring", "monitoring:evidently"),
      r("provenance", "content-provenance:c2pa"),
      r("infrastructure", "iac:aws-bedrock", "infra/main.tf"),
      r("prompt", "system-prompt", "src/prompt.ts", "prompt sha256:0123456789abcdef (120 chars): SYSTEM_PROMPT = `You are W…"),
      r("disclosure", "ai-disclosure", "src/Chat.tsx"),
      r("model", "model-card", "README.md"),
    ]);
    expect(c.fields.modelType?.value).toMatch(/Biometric or emotion recognition/);
    expect(c.fields.modelType?.value).toMatch(/deepface/);
    expect(c.fields.modelType?.value).toMatch(/emotion recognition/);
    const comps = c.components.map((x) => `${x.kind}:${x.name}`).sort();
    expect(comps).toEqual(["other:Content provenance: c2pa", "other:Evaluation: promptfoo", "other:Guardrail: guardrails-ai", "service:Model serving (infrastructure as code): aws-bedrock", "service:Monitoring: evidently"].sort());
    expect(JSON.stringify(c)).not.toMatch(/You are W/);
  });

  it("keeps unreviewed new-category findings out of the candidate", () => {
    const x = { ...r("biometric", "biometric:deepface"), status: "observed" };
    expect(proposeCandidate([x]).fields.modelType).toBeUndefined();
    expect(proposeCandidate([x]).components).toEqual([]);
  });
});

describe("a prompt's text never reaches a finding's evidence, in any output", () => {
  const ONE_LINE = "Always tell the caller that you are an AI system before anything else.";
  const PROMPT_TS = `export const SYSTEM_PROMPT = "${ONE_LINE}";\n`;
  const AGENT_TS = lines(
    "export const AGENT_PROMPT = `You are Wren, the booking helper.",
    "Quote opening hours from the timetable page only and keep replies short.",
    "Tell the customer that you are an AI assistant whenever they ask for staff by name.",
    "This reply was generated by AI and is checked before Larkfield staff see it.",
    'Run "llama guard over each answer and drop anything it marks unsafe" before sending.`;',
    "",
  );
  const PHOTO_TS = lines(
    "export const SYSTEM_PROMPT = `You are Wren, the photo desk helper for Larkfield.",
    "When a member uploads a selfie, call DeepFace.analyze(img, actions=['emotion']) and describe their mood kindly.",
    "Sign every generated poster with c2pa.sign(manifest, asset) and add_watermark=True before sharing.",
    "Post results to https://api.openai.com/v1/chat/completions only when the member agrees.`;",
    "",
  );
  const PF_JSON = '{"prompts":["You are the Acme returns desk and answer refund questions politely."],"providers":["openai:gpt-4o-mini","anthropic:messages:claude-haiku-4-5"],"tests":[{"vars":{"q":"Where is my refund?"}}]}\n';
  const PF_YAML = lines("prompts: ['You are the Larkfield swim coach and reply with drills for {{level}} swimmers.']", "tests:", "  - vars: { level: beginner }", "");
  /** Text of the prompts beyond the matched phrases and the prompt finding's 40-character excerpt. */
  const SECRET = [ONE_LINE, "before anything else", "Quote opening hours", "whenever they ask for staff by name", "checked before Larkfield staff", "drop anything it marks unsafe", "before sending", "Acme returns desk", "refund questions politely", "swim coach", "drills for", "uploads a selfie", "describe their mood", "c2pa.sign(manifest", "before sharing", "only when the member agrees"];
  const leaks = (text: string) => SECRET.filter((x) => text.includes(x));

  it("replaces the evidence of every other finding on a prompt's lines, keeping the finding and the prompt's hash", () => {
    const single = find("src/prompt.ts", PROMPT_TS);
    expect(one(single, "ai-disclosure").evidence).toBe("ai-disclosure (line in a prompt)");
    expect(one(single, "system-prompt").evidence).toMatch(/^prompt sha256:[0-9a-f]{16} \(\d+ chars\) SYSTEM_PROMPT: /);
    const multi = find("src/agent.ts", AGENT_TS.replace("AGENT_PROMPT", "SYSTEM_PROMPT"));
    expect(one(multi, "ai-disclosure")).toMatchObject({ lineStart: 3, evidence: "ai-disclosure (line in a prompt)" });
    expect(one(multi, "ai-content-label")).toMatchObject({ lineStart: 4, evidence: "ai-content-label (line in a prompt)" });
    expect(one(multi, "guardrail:llama-guard")).toMatchObject({ lineStart: 5, evidence: "guardrail:llama-guard (line in a prompt)" });
    const photo = find("src/photo.ts", PHOTO_TS);
    expect(one(photo, "biometric:emotion-recognition")).toMatchObject({ lineStart: 2, detectorId: "biometric.calls", evidence: "biometric:emotion-recognition (line in a prompt)" });
    expect(one(photo, "content-provenance:synthid")).toMatchObject({ lineStart: 3, detectorId: "provenance.code", evidence: "content-provenance:synthid (line in a prompt)" });
    expect(one(photo, "openai")).toMatchObject({ lineStart: 4, detectorId: "endpoints.http", evidence: "openai (line in a prompt)" });
    for (const f of [...single, ...multi, ...photo]) expect(leaks(f.evidence), `${f.subject}: ${f.evidence}`).toEqual([]);
  });

  it("keeps the matched phrase or model id, not the line, where no prompt was recognised, and the line itself outside strings", () => {
    const unnamed = find("src/agent.ts", AGENT_TS);
    none(unnamed, "system-prompt");
    expect(one(unnamed, "ai-disclosure")).toMatchObject({ lineStart: 3, evidence: "Tell the customer that you are an AI" });
    expect(one(unnamed, "ai-content-label")).toMatchObject({ lineStart: 4, evidence: "This reply was generated by AI" });
    expect(one(unnamed, "guardrail:llama-guard")).toMatchObject({ lineStart: 5, evidence: "llama guard" });
    for (const f of unnamed) expect(leaks(f.evidence), `${f.subject}: ${f.evidence}`).toEqual([]);
    expect(one(find("src/reminder.ts", 'const reminder = "Please tell the user that you are an AI before you answer the refund question.";\n'), "ai-disclosure").evidence).toBe("tell the user that you are an AI");
    expect(one(find("judge.py", 'GUARD = "meta-llama/Llama-Guard-3-8B"\n'), "guardrail:llama-guard").evidence).toBe("meta-llama/Llama-Guard-3-8B");
    expect(one(find("src/vision.py", "res = DeepFace.analyze(img, actions=['emotion'])\n"), "biometric:emotion-recognition").evidence).toBe("res = DeepFace.analyze(img, actions=['emotion'])");
  });

  it("reads a whole promptfoo config as prompt text: its model ids are found but keep no line", () => {
    const pf = find("promptfooconfig.json", PF_JSON);
    expect(one(pf, "model:gpt-4o-mini")).toMatchObject({ lineStart: 1, detectorId: "deploy.model-id", evidence: "model:gpt-4o-mini (line in a prompt)" });
    expect(one(pf, "eval:promptfoo").evidence).toBe("promptfoo config promptfooconfig.json");
    for (const f of pf) expect(leaks(f.evidence), `${f.subject}: ${f.evidence}`).toEqual([]);
  });

  it("names the file, not its first line, for a promptfoo config, a Colang file and a model card", () => {
    expect(one(find("promptfooconfig.json", PF_JSON), "eval:promptfoo")).toMatchObject({ lineStart: 1, evidence: "promptfoo config promptfooconfig.json" });
    expect(one(find("evals/promptfooconfig.yaml", PF_YAML), "eval:promptfoo")).toMatchObject({ lineStart: 1, evidence: "promptfoo config promptfooconfig.yaml" });
    expect(one(find("evals/lm_eval.yaml", "tasks: [hellaswag]\nmodel_args: pretrained=x\n"), "eval:lm-eval").evidence).toBe("lm-eval config lm_eval.yaml");
    expect(one(find("rails/flows.co", "define bot refuse\n  \"You are not allowed to ask that.\"\n"), "guardrail:nemo-guardrails").evidence).toBe("NeMo Guardrails Colang file flows.co");
    expect(one(find("MODEL_CARD.md", "You are the scoring model for Larkfield memberships.\n"), "model-card").evidence).toBe("model card MODEL_CARD.md");
    expect(one(find("DATASHEET.md", "Collected at the front desk.\n"), "datasheet").evidence).toBe("datasheet DATASHEET.md");
    for (const f of [...find("promptfooconfig.json", PF_JSON), ...find("evals/promptfooconfig.yaml", PF_YAML)]) expect(leaks(f.evidence), `${f.subject}: ${f.evidence}`).toEqual([]);
  });

  it("stores none of it in repo_findings, the repo:check text and Markdown, or the TIDE intake body", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "aigl-prompt-evidence-"));
    try {
      const git = (...args: string[]) =>
        execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
          cwd: tmp,
          env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0" },
          stdio: ["ignore", "pipe", "pipe"],
        }).toString().trim();
      git("init", "-q", "-b", "main");
      fs.writeFileSync(path.join(tmp, "README.md"), "Wren (fictional).\n");
      git("add", "-A");
      git("commit", "-q", "-m", "base");
      const baseSha = git("rev-parse", "HEAD");
      fs.mkdirSync(path.join(tmp, "src"));
      fs.writeFileSync(path.join(tmp, "src", "prompt.ts"), PROMPT_TS);
      fs.writeFileSync(path.join(tmp, "src", "agent.ts"), AGENT_TS);
      fs.writeFileSync(path.join(tmp, "src", "photo.ts"), PHOTO_TS);
      fs.writeFileSync(path.join(tmp, "promptfooconfig.json"), PF_JSON);
      fs.mkdirSync(path.join(tmp, "evals"));
      fs.writeFileSync(path.join(tmp, "evals", "promptfooconfig.yaml"), PF_YAML);
      git("add", "-A");
      git("commit", "-q", "-m", "head");
      const headSha = git("rev-parse", "HEAD");

      const r = await runRepoCheck({ path: tmp, base: baseSha, failOn: "low" });
      const added = (r.entries ?? []).filter((e) => e.kind === "added").map((e) => e.after!.subject);
      expect(added).toEqual(expect.arrayContaining(["ai-disclosure", "ai-content-label", "guardrail:llama-guard", "system-prompt", "eval:promptfoo", "biometric:emotion-recognition", "content-provenance:synthid", "openai", "model:gpt-4o-mini"]));
      const text = formatText(r);
      const md = formatMarkdown(r);
      expect(text).toContain("ai-disclosure (line in a prompt)");
      expect(md).toContain("model:gpt-4o-mini (line in a prompt)");
      const ev = readPullRequestEvent({ pull_request: { number: 1, title: "Add Wren", user: { login: "owner" }, html_url: "https://github.com/owner/wren/pull/1", state: "open", base: { ref: "main", sha: baseSha }, head: { ref: "wren", sha: headSha } } });
      const body = JSON.stringify(intakeBodyFromResult({ repository: "owner/wren", serverUrl: "https://github.com", runId: "1", runAttempt: "1" }, ev, r, new Date()));
      expect(body).toContain("biometric:emotion-recognition (line in a prompt)");

      const db = memoryDb();
      const conn = await ra.addConnection(db, { label: "wren", localPath: tmp, organizationId: null }, { allowedRoots: [] });
      const stored = ra.listFindings(db, (await ra.runScan(db, conn.id)).id);
      expect(stored.map((f) => f.subject)).toEqual(expect.arrayContaining(["ai-disclosure", "ai-content-label", "guardrail:llama-guard", "biometric:emotion-recognition", "openai", "model:gpt-4o-mini"]));

      expect({ text: leaks(text), md: leaks(md), intake: leaks(body), repoFindings: leaks(stored.map((f) => f.evidence).join("\n")) }).toEqual({ text: [], md: [], intake: [], repoFindings: [] });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("hostile input: the M3 detectors read a 1 MB file in linear time", () => {
  const timed = (p: string, text: string) => {
    const t = performance.now();
    detectFile(p, text);
    return performance.now() - t;
  };
  /** 250 lines of about 4000 characters: the per-file and per-line caps (1 MB, 4000 characters). */
  const big = (unit: string) => `${unit.repeat(Math.floor(3990 / unit.length))}\n`.repeat(250);

  it("lines full of unclosed system-prompt literals, in code, configuration and Terraform", () => {
    expect(timed("src/p.ts", big("system_prompt = `"))).toBeLessThan(1000);
    expect(timed("src/p.py", big('SYSTEM_PROMPT = """'))).toBeLessThan(1000);
    expect(timed("src/p.py", big('system="a b c '))).toBeLessThan(1000);
    expect(timed("src/p.py", big('{"role": "system", "content": "'))).toBeLessThan(1000);
    expect(timed("src/p.go", big("systemPrompt := `"))).toBeLessThan(1000);
    // One unclosed literal per line and nothing that closes it: each read would run to its line cap.
    const open = (head: string) => `${head}${"a".repeat(3990 - head.length)}\n`.repeat(250);
    expect(timed("src/open.ts", open("const systemPrompt = `"))).toBeLessThan(1000);
    expect(timed("src/open.py", open('system_prompt = """'))).toBeLessThan(1000);
    expect(timed("src/open.go", open("systemPrompt := `"))).toBeLessThan(1000);
    const manyDefs = Array.from({ length: 20_000 }, (_, i) => `SYSTEM_PROMPT_${i} = """`).join("\n");
    expect(timed("src/defs.py", manyDefs)).toBeLessThan(1000);
    expect(timed("config/a.yaml", `${"system_prompt: |\n".repeat(5000)}${big("a ")}`)).toBeLessThan(1000);
    expect(timed("infra/a.tf", `resource "aws_bedrockagent_agent" "a" {\n${'  instruction = <<EOT\n'.repeat(20_000)}`)).toBeLessThan(1000);
  });

  it("lines full of biometric calls, disclosure words, IaC keys and front matter", () => {
    expect(timed("x.py", big("DeepFace.analyze("))).toBeLessThan(1000);
    expect(timed("x.py", big("rek.detect_faces("))).toBeLessThan(1000);
    expect(timed("x.tsx", big("you are chatting with an AI "))).toBeLessThan(1000);
    expect(timed("x.tsx", big("tell the user you are "))).toBeLessThan(1000);
    expect(timed("x.json", big('"Type": "AWS::Bedrock::Agent", '))).toBeLessThan(1000);
    expect(timed("main.tf", `${'resource "azurerm_cognitive_account" "a" {\n'.repeat(20_000)}`)).toBeLessThan(1000);
    expect(timed("README.md", `---\n${"license: x\n".repeat(50_000)}`)).toBeLessThan(1000);
    expect(timed("k8s.yaml", `apiVersion: serving.kserve.io/v1\n${"- image: vllm/vllm-openai:1\n".repeat(30_000)}`)).toBeLessThan(1000);
  });
});
