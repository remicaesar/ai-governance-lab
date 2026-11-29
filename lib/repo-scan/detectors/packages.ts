/**
 * The AI-relevant packages the manifest and import detectors recognise, with
 * the subject and category each maps to. A package being present is evidence
 * that code can call the service, never that an AI system is deployed.
 */
import type { FindingCategory } from "../types";

export type PackageHit = { subject: string; category: FindingCategory };

const P = (subject: string): PackageHit => ({ subject, category: "provider" });
const F = (subject: string): PackageHit => ({ subject, category: "framework" });
const V = (subject: string): PackageHit => ({ subject, category: "vector_store" });

const NPM: Record<string, PackageHit> = {
  "@anthropic-ai/sdk": P("anthropic"),
  "@anthropic-ai/bedrock-sdk": P("anthropic"),
  "@anthropic-ai/vertex-sdk": P("anthropic"),
  "@anthropic-ai/claude-agent-sdk": F("claude-agent-sdk"),
  openai: P("openai"),
  "@azure/openai": P("openai"),
  "@google/genai": P("google"),
  "@google/generative-ai": P("google"),
  "@google-cloud/vertexai": P("google"),
  "@mistralai/mistralai": P("mistral"),
  "cohere-ai": P("cohere"),
  ollama: P("ollama"),
  "@aws-sdk/client-bedrock-runtime": P("aws-bedrock"),
  "@huggingface/inference": P("huggingface"),
  "@huggingface/transformers": F("transformers"),
  langchain: F("langchain"),
  "@langchain/langgraph": F("langgraph"),
  llamaindex: F("llamaindex"),
  ai: F("vercel-ai-sdk"),
  "@openai/agents": F("openai-agents"),
  "@mastra/core": F("mastra"),
  "@modelcontextprotocol/sdk": { subject: "mcp-sdk", category: "mcp" },
  pgvector: V("pgvector"),
  "@pinecone-database/pinecone": V("pinecone"),
  chromadb: V("chroma"),
  "@qdrant/js-client-rest": V("qdrant"),
  "weaviate-client": V("weaviate"),
  "weaviate-ts-client": V("weaviate"),
  "@zilliz/milvus2-sdk-node": V("milvus"),
  stripe: { subject: "payments:stripe", category: "tool" },
  pino: { subject: "logging:pino", category: "logging" },
  winston: { subject: "logging:winston", category: "logging" },
  langfuse: { subject: "tracing:langfuse", category: "logging" },
  langsmith: { subject: "tracing:langsmith", category: "logging" },
  "@opentelemetry/api": { subject: "tracing:opentelemetry", category: "logging" },
};

const PY: Record<string, PackageHit> = {
  anthropic: P("anthropic"),
  openai: P("openai"),
  "google-genai": P("google"),
  "google-generativeai": P("google"),
  "google-cloud-aiplatform": P("google"),
  mistralai: P("mistral"),
  cohere: P("cohere"),
  ollama: P("ollama"),
  "huggingface-hub": P("huggingface"),
  transformers: F("transformers"),
  langchain: F("langchain"),
  langgraph: F("langgraph"),
  "llama-index": F("llamaindex"),
  crewai: F("crewai"),
  "pyautogen": F("autogen"),
  "autogen-agentchat": F("autogen"),
  "pydantic-ai": F("pydantic-ai"),
  "openai-agents": F("openai-agents"),
  "claude-agent-sdk": F("claude-agent-sdk"),
  mcp: { subject: "mcp-sdk", category: "mcp" },
  fastmcp: { subject: "mcp-sdk", category: "mcp" },
  pgvector: V("pgvector"),
  "pinecone-client": V("pinecone"),
  pinecone: V("pinecone"),
  chromadb: V("chroma"),
  "qdrant-client": V("qdrant"),
  "weaviate-client": V("weaviate"),
  pymilvus: V("milvus"),
  faiss: V("faiss"),
  "faiss-cpu": V("faiss"),
  stripe: { subject: "payments:stripe", category: "tool" },
  structlog: { subject: "logging:structlog", category: "logging" },
  langfuse: { subject: "tracing:langfuse", category: "logging" },
  langsmith: { subject: "tracing:langsmith", category: "logging" },
};

/** An npm package name (or a module specifier such as "pgvector/pg" or "@langchain/openai"). */
export function npmPackage(spec: string): PackageHit | null {
  const name = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
  if (NPM[name]) return NPM[name];
  if (name.startsWith("@langchain/")) return F("langchain");
  if (name.startsWith("@llamaindex/")) return F("llamaindex");
  if (name.startsWith("@ai-sdk/")) return F("vercel-ai-sdk");
  return null;
}

/** A Python distribution name from a requirements line or pyproject (case-insensitive, - and _ equivalent). */
export function pyPackage(name: string): PackageHit | null {
  const n = name.toLowerCase().replace(/_/g, "-").replace(/\[.*$/, "");
  if (PY[n]) return PY[n];
  if (n.startsWith("langchain")) return F("langchain");
  if (n.startsWith("llama-index")) return F("llamaindex");
  if (n.startsWith("autogen")) return F("autogen");
  return null;
}

/** A Python top-level module from an import statement. */
export function pyModule(mod: string): PackageHit | null {
  const top = mod.split(".")[0].toLowerCase();
  const map: Record<string, string> = { llama_index: "llama-index", google: "", huggingface_hub: "huggingface-hub", qdrant_client: "qdrant-client", pydantic_ai: "pydantic-ai", agents: "" };
  if (top === "google") return /^google\.(genai|generativeai)/.test(mod) ? P("google") : null;
  if (top === "claude_agent_sdk") return F("claude-agent-sdk");
  if (top === "langchain" || top.startsWith("langchain_")) return F("langchain");
  const name = top in map ? map[top] : top.replace(/_/g, "-");
  return name ? pyPackage(name) : null;
}
