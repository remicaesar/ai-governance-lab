/**
 * Environment-variable NAMES in example files (.env.example and friends). A
 * value is never read into a finding: the evidence is the key name alone.
 * Real .env files are secret files and are never opened (../walk.ts).
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import type { PackageHit } from "./packages";
import { base, hit } from "./util";

const KEY_RULES: [RegExp, PackageHit][] = [
  [/^(?:ANTHROPIC|CLAUDE)_/, { subject: "anthropic", category: "provider" }],
  [/^(?:AZURE_)?OPENAI_/, { subject: "openai", category: "provider" }],
  [/^(?:GEMINI_|GOOGLE_GENAI_|GOOGLE_API_KEY$|GOOGLE_GENERATIVE_AI_)/, { subject: "google", category: "provider" }],
  [/^MISTRAL_/, { subject: "mistral", category: "provider" }],
  [/^(?:COHERE|CO)_API_KEY$/, { subject: "cohere", category: "provider" }],
  [/^OLLAMA_/, { subject: "ollama", category: "provider" }],
  [/^(?:HF_TOKEN|HUGGING_?FACE)/, { subject: "huggingface", category: "provider" }],
  [/^(?:AWS_)?BEDROCK_/, { subject: "aws-bedrock", category: "provider" }],
  [/^PINECONE_/, { subject: "pinecone", category: "vector_store" }],
  [/^QDRANT_/, { subject: "qdrant", category: "vector_store" }],
  [/^WEAVIATE_/, { subject: "weaviate", category: "vector_store" }],
  [/^CHROMA_/, { subject: "chroma", category: "vector_store" }],
  [/^STRIPE_/, { subject: "payments:stripe", category: "tool" }],
  [/^(?:LANGSMITH_|LANGCHAIN_API_KEY$|LANGCHAIN_TRACING)/, { subject: "tracing:langsmith", category: "logging" }],
  [/^LANGFUSE_/, { subject: "tracing:langfuse", category: "logging" }],
];

/** The provider or service an environment-variable name points to, or null. */
export function keyHit(key: string): PackageHit | null {
  for (const [re, h] of KEY_RULES) if (re.test(key)) return h;
  return null;
}

const KEY_LINE = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/;
export const EXAMPLE_ENV = /^\.env\.(?:example|sample|template|dist)$/i;

function example(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  file.lines.forEach((line, i) => {
    const m = KEY_LINE.exec(line);
    const h = m ? keyHit(m[1]) : null;
    if (m && h) out.push(hit(file, { category: h.category, subject: h.subject, line: i + 1, evidence: m[1] }));
  });
  return out;
}

export const envDetectors: Detector[] = [{ id: "env.example", version: "1", categories: ["provider", "vector_store", "tool", "logging"], matches: (p) => EXAMPLE_ENV.test(base(p)), detect: example }];
