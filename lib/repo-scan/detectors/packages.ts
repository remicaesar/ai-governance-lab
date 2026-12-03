/**
 * The AI-relevant packages the manifest and import detectors recognise, with
 * the subject and category each maps to. A package being present is evidence
 * that code can call the service, never that an AI system is deployed.
 *
 * Since M2 (coverage pack A, detection research plan §6.1 item 2):
 * - classical-ML and deep-learning libraries are `ml:<library>` in the
 *   framework category (scikit-learn, XGBoost, LightGBM, CatBoost,
 *   statsmodels, PyTorch, TensorFlow, Keras, JAX, ONNX Runtime,
 *   sentence-transformers, PEFT, TRL, diffusers);
 * - a provider integration package (`langchain-openai`, `@ai-sdk/anthropic`,
 *   `llama-index-llms-mistralai`, `dev.langchain4j:langchain4j-open-ai`) is
 *   also the provider it calls, beside its framework, so a lookup can return
 *   several hits;
 * - Go modules (go.mod, imports), Java/Kotlin coordinates and packages
 *   (Maven, Gradle, imports), Rust crates (Cargo.toml), Ruby gems (Gemfile)
 *   and PHP Composer packages (composer.json) have their own tables.
 *
 * Since M3 (coverage pack B, §6.1 item 3, decision D7(a)), packages can map to
 * the new categories: classical-ML and deep-learning libraries are filed under
 * `model` (they were `framework` in M2), and there are tables for content
 * provenance and watermarking (`content-provenance:<library>`), biometric and
 * emotion recognition (`biometric:<library or service>`), evaluation
 * harnesses (`eval:<tool>`), guardrails and content safety
 * (`guardrail:<library or service>`) and post-deployment monitoring
 * (`monitoring:<library>`).
 */
import type { FindingCategory } from "../types";

export type PackageHit = { subject: string; category: FindingCategory };

const P = (subject: string): PackageHit => ({ subject, category: "provider" });
const F = (subject: string): PackageHit => ({ subject, category: "framework" });
const V = (subject: string): PackageHit => ({ subject, category: "vector_store" });
/** A classical-ML or deep-learning library the code builds or runs models with (category `model` since M3). */
const ML = (library: string): PackageHit => ({ subject: `ml:${library}`, category: "model" });
const PROV = (library: string): PackageHit => ({ subject: `content-provenance:${library}`, category: "provenance" });
const BIO = (library: string): PackageHit => ({ subject: `biometric:${library}`, category: "biometric" });
const EVAL = (tool: string): PackageHit => ({ subject: `eval:${tool}`, category: "evaluation" });
const GUARD = (library: string): PackageHit => ({ subject: `guardrail:${library}`, category: "guardrail" });
const MON = (library: string): PackageHit => ({ subject: `monitoring:${library}`, category: "monitoring" });

/** The categories a package can map to, for the detectors' declarations. */
export const PACKAGE_CATEGORIES = ["provider", "model", "framework", "mcp", "vector_store", "tool", "logging", "provenance", "biometric", "evaluation", "guardrail", "monitoring"] as const;
/** M3 categories: a manifest or import detector reports one of these once per file and subject (a second import of the same library in a file adds nothing). */
export const ONCE_PER_FILE = new Set<string>(["provenance", "biometric", "evaluation", "guardrail", "monitoring"]);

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
  "@xenova/transformers": F("transformers"),
  "onnxruntime-node": ML("onnxruntime"),
  "onnxruntime-web": ML("onnxruntime"),
  "onnxruntime-common": ML("onnxruntime"),
  // M3: content provenance, biometrics, evals, guardrails.
  c2pa: PROV("c2pa"),
  "c2pa-node": PROV("c2pa"),
  "c2pa-wasm": PROV("c2pa"),
  "@contentauth/c2pa-web": PROV("c2pa"),
  "@contentauth/c2pa-node": PROV("c2pa"),
  "@contentauth/c2pa-js": PROV("c2pa"),
  "face-api.js": BIO("face-api.js"),
  "@vladmandic/face-api": BIO("face-api.js"),
  "@vladmandic/human": BIO("human"),
  "@aws-sdk/client-rekognition": BIO("aws-rekognition"),
  "@azure-rest/ai-vision-face": BIO("azure-face"),
  hume: BIO("hume"),
  promptfoo: EVAL("promptfoo"),
  autoevals: EVAL("autoevals"),
  evalite: EVAL("evalite"),
  "@azure-rest/ai-content-safety": GUARD("azure-content-safety"),
  "@openai/guardrails": GUARD("openai-guardrails"),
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
  "scikit-learn": ML("scikit-learn"),
  sklearn: ML("scikit-learn"),
  xgboost: ML("xgboost"),
  lightgbm: ML("lightgbm"),
  catboost: ML("catboost"),
  statsmodels: ML("statsmodels"),
  torch: ML("torch"),
  torchvision: ML("torch"),
  torchaudio: ML("torch"),
  lightning: ML("lightning"),
  "pytorch-lightning": ML("lightning"),
  tensorflow: ML("tensorflow"),
  "tensorflow-cpu": ML("tensorflow"),
  "tensorflow-gpu": ML("tensorflow"),
  "tensorflow-macos": ML("tensorflow"),
  "tf-keras": ML("tensorflow"),
  keras: ML("keras"),
  jax: ML("jax"),
  flax: ML("jax"),
  onnxruntime: ML("onnxruntime"),
  "onnxruntime-gpu": ML("onnxruntime"),
  "sentence-transformers": ML("sentence-transformers"),
  peft: ML("peft"),
  trl: ML("trl"),
  diffusers: ML("diffusers"),
  // M3: content provenance and watermarking.
  c2pa: PROV("c2pa"),
  "c2pa-python": PROV("c2pa"),
  "synthid-text": PROV("synthid"),
  "invisible-watermark": PROV("invisible-watermark"),
  imwatermark: PROV("invisible-watermark"),
  trustmark: PROV("trustmark"),
  audioseal: PROV("audioseal"),
  // M3: biometric and emotion recognition.
  deepface: BIO("deepface"),
  "face-recognition": BIO("face_recognition"),
  insightface: BIO("insightface"),
  "facenet-pytorch": BIO("facenet-pytorch"),
  fer: BIO("fer"),
  "py-feat": BIO("py-feat"),
  "retina-face": BIO("retinaface"),
  retinaface: BIO("retinaface"),
  "azure-ai-vision-face": BIO("azure-face"),
  "azure-cognitiveservices-vision-face": BIO("azure-face"),
  hume: BIO("hume"),
  // M3: evaluation harnesses and red-teaming tools.
  "lm-eval": EVAL("lm-eval"),
  deepeval: EVAL("deepeval"),
  ragas: EVAL("ragas"),
  "inspect-ai": EVAL("inspect-ai"),
  "trulens-eval": EVAL("trulens"),
  trulens: EVAL("trulens"),
  lighteval: EVAL("lighteval"),
  "crfm-helm": EVAL("helm"),
  promptfoo: EVAL("promptfoo"),
  autoevals: EVAL("autoevals"),
  "giskard": EVAL("giskard"),
  garak: EVAL("garak"),
  pyrit: EVAL("pyrit"),
  // M3: guardrails and content safety.
  "guardrails-ai": GUARD("guardrails-ai"),
  nemoguardrails: GUARD("nemo-guardrails"),
  "llm-guard": GUARD("llm-guard"),
  llamafirewall: GUARD("llamafirewall"),
  "openai-guardrails": GUARD("openai-guardrails"),
  "presidio-analyzer": GUARD("presidio"),
  "presidio-anonymizer": GUARD("presidio"),
  "azure-ai-contentsafety": GUARD("azure-content-safety"),
  // M3: post-deployment monitoring and drift detection.
  evidently: MON("evidently"),
  whylogs: MON("whylogs"),
  nannyml: MON("nannyml"),
  "arize-phoenix": MON("arize-phoenix"),
  arize: MON("arize"),
  "alibi-detect": MON("alibi-detect"),
  deepchecks: MON("deepchecks"),
  "fiddler-client": MON("fiddler"),
};

/**
 * The provider a framework's integration package calls, from the part of its
 * name after the framework (`openai` in `langchain-openai`, `google-genai` in
 * `@langchain/google-genai`, `bedrock-converse` in `llama-index-llms-bedrock-converse`).
 * Only Google's model packages are the google provider (`google`,
 * `google-genai`, `google-vertexai`, `google-vertex`, `gemini…`, `vertex…`);
 * other `google-…` integrations (community, firestore, cloud-sql-pg and the
 * like) are data or tool integrations and stay the framework alone.
 */
const INTEGRATION: [RegExp, string][] = [
  [/^(?:azure-)?open-?ai\b/, "openai"],
  [/^azure$/, "openai"],
  [/^anthropic\b/, "anthropic"],
  [/^(?:google(?:-(?:genai|vertexai|vertex)(?:-|$)|$)|gemini(?:-|$)|vertex(?:ai)?(?:-|$))/, "google"],
  [/^mistral/, "mistral"],
  [/^cohere\b/, "cohere"],
  [/^ollama\b/, "ollama"],
  [/^(?:aws|amazon-bedrock|bedrock)\b/, "aws-bedrock"],
  [/^hugging-?face\b/, "huggingface"],
];
function integration(rest: string): PackageHit[] {
  const r = rest.toLowerCase().replace(/_/g, "-");
  for (const [re, subject] of INTEGRATION) if (re.test(r)) return [P(subject)];
  return [];
}

/** The packages an npm package name (or a module specifier such as "pgvector/pg" or "@langchain/openai") stands for: none, one, or a framework and the provider its integration calls. */
export function npmPackage(spec: string): PackageHit[] {
  const name = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
  if (NPM[name]) return [NPM[name]];
  const scoped = (scope: string, framework: PackageHit) => (name.startsWith(scope) ? [framework, ...integration(name.slice(scope.length))] : null);
  const hits = scoped("@langchain/", F("langchain")) ?? scoped("@llamaindex/", F("llamaindex")) ?? scoped("@ai-sdk/", F("vercel-ai-sdk"));
  if (hits) return hits;
  if (name.startsWith("@tensorflow/tfjs")) return [ML("tensorflow")];
  return [];
}

/** The packages a Python distribution name from a requirements line or pyproject stands for (case-insensitive, - and _ equivalent). */
export function pyPackage(name: string): PackageHit[] {
  const n = name.toLowerCase().replace(/_/g, "-").replace(/\[.*$/, "");
  if (PY[n]) return [PY[n]];
  if (n.startsWith("langchain")) return [F("langchain"), ...(n.startsWith("langchain-") ? integration(n.slice("langchain-".length)) : [])];
  if (n.startsWith("llama-index")) return [F("llamaindex"), ...(/^llama-index-(?:llms|embeddings)-/.test(n) ? integration(n.replace(/^llama-index-(?:llms|embeddings)-/, "")) : [])];
  if (n.startsWith("autogen")) return [F("autogen")];
  return [];
}

/** The packages a Python module from an import statement stands for. */
export function pyModule(mod: string): PackageHit[] {
  const top = mod.split(".")[0].toLowerCase();
  const map: Record<string, string> = { llama_index: "llama-index", google: "", huggingface_hub: "huggingface-hub", qdrant_client: "qdrant-client", pydantic_ai: "pydantic-ai", agents: "", sklearn: "scikit-learn", pytorch_lightning: "pytorch-lightning", guardrails: "guardrails-ai", phoenix: "arize-phoenix", feat: "py-feat" };
  if (top === "azure") return /^azure\.ai\.contentsafety\b/.test(mod) ? [GUARD("azure-content-safety")] : /^azure\.(?:ai\.vision\.face|cognitiveservices\.vision\.face)\b/.test(mod) ? [BIO("azure-face")] : [];
  if (top === "google") return /^google\.(genai|generativeai)/.test(mod) ? [P("google")] : [];
  if (top === "claude_agent_sdk") return [F("claude-agent-sdk")];
  if (top === "langchain") return [F("langchain")];
  if (top.startsWith("langchain_")) return [F("langchain"), ...integration(top.slice("langchain_".length))];
  if (top === "llama_index") {
    const m = /^llama_index\.(?:llms|embeddings)\.(\w+)/i.exec(mod);
    return [F("llamaindex"), ...(m ? integration(m[1]) : [])];
  }
  const name = top in map ? map[top] : top.replace(/_/g, "-");
  return name ? pyPackage(name) : [];
}

/** Go modules (go.mod and import paths), matched by module path or a path under it. */
const GO: [string, PackageHit][] = [
  ["github.com/anthropics/anthropic-sdk-go", P("anthropic")],
  ["github.com/liushuangls/go-anthropic", P("anthropic")],
  ["github.com/openai/openai-go", P("openai")],
  ["github.com/sashabaranov/go-openai", P("openai")],
  ["github.com/azure/azure-sdk-for-go/sdk/ai/azopenai", P("openai")],
  ["google.golang.org/genai", P("google")],
  ["github.com/google/generative-ai-go", P("google")],
  ["cloud.google.com/go/vertexai", P("google")],
  ["cloud.google.com/go/aiplatform", P("google")],
  ["github.com/aws/aws-sdk-go-v2/service/bedrockruntime", P("aws-bedrock")],
  ["github.com/aws/aws-sdk-go-v2/service/bedrockagentruntime", P("aws-bedrock")],
  ["github.com/cohere-ai/cohere-go", P("cohere")],
  ["github.com/ollama/ollama", P("ollama")],
  ["github.com/tmc/langchaingo", F("langchaingo")],
  ["github.com/firebase/genkit/go", F("genkit")],
  ["github.com/mark3labs/mcp-go", { subject: "mcp-sdk", category: "mcp" }],
  ["github.com/modelcontextprotocol/go-sdk", { subject: "mcp-sdk", category: "mcp" }],
  ["github.com/pgvector/pgvector-go", V("pgvector")],
  ["github.com/pinecone-io/go-pinecone", V("pinecone")],
  ["github.com/qdrant/go-client", V("qdrant")],
  ["github.com/weaviate/weaviate-go-client", V("weaviate")],
  ["github.com/milvus-io/milvus-sdk-go", V("milvus")],
  ["github.com/stripe/stripe-go", { subject: "payments:stripe", category: "tool" }],
  ["go.opentelemetry.io/otel", { subject: "tracing:opentelemetry", category: "logging" }],
  ["github.com/yalue/onnxruntime_go", ML("onnxruntime")],
  ["gorgonia.org/gorgonia", ML("gorgonia")],
  ["github.com/aws/aws-sdk-go-v2/service/rekognition", BIO("aws-rekognition")],
];

/** A Go module or import path (case-insensitive: module paths are lower-case in practice). */
export function goModule(path: string): PackageHit[] {
  const p = path.toLowerCase();
  for (const [mod, h] of GO) if (p === mod || p.startsWith(`${mod}/`)) return [h];
  return [];
}

/**
 * Java and Kotlin (JVM): Maven/Gradle coordinates (`group:artifact`) and the
 * package prefixes their imports use. An artifact pattern ending in `*` is a
 * prefix. LangChain4j and Spring AI modules are also the provider they call.
 */
const JVM_COORDS: [string, string, PackageHit][] = [
  ["com.anthropic", "anthropic-java*", P("anthropic")],
  ["com.openai", "openai-java*", P("openai")],
  ["com.theokanning.openai-gpt3-java", "*", P("openai")],
  ["com.azure", "azure-ai-openai*", P("openai")],
  ["com.google.genai", "google-genai*", P("google")],
  ["com.google.cloud", "google-cloud-vertexai*", P("google")],
  ["com.google.cloud", "google-cloud-aiplatform*", P("google")],
  ["software.amazon.awssdk", "bedrockruntime", P("aws-bedrock")],
  ["software.amazon.awssdk", "bedrockagentruntime", P("aws-bedrock")],
  ["com.cohere", "cohere-java*", P("cohere")],
  ["dev.langchain4j", "*", F("langchain4j")],
  ["org.springframework.ai", "*", F("spring-ai")],
  ["io.modelcontextprotocol.sdk", "*", { subject: "mcp-sdk", category: "mcp" }],
  ["io.pinecone", "pinecone-client*", V("pinecone")],
  ["io.qdrant", "client", V("qdrant")],
  ["io.weaviate", "client*", V("weaviate")],
  ["io.milvus", "milvus-sdk-java*", V("milvus")],
  ["com.pgvector", "pgvector", V("pgvector")],
  ["com.stripe", "stripe-java*", { subject: "payments:stripe", category: "tool" }],
  ["io.opentelemetry", "opentelemetry-api", { subject: "tracing:opentelemetry", category: "logging" }],
  ["ai.djl", "*", ML("djl")],
  ["ai.djl.pytorch", "*", ML("djl")],
  ["ai.djl.huggingface", "*", ML("djl")],
  ["org.tensorflow", "*", ML("tensorflow")],
  ["com.microsoft.onnxruntime", "*", ML("onnxruntime")],
  ["ml.dmlc", "xgboost4j*", ML("xgboost")],
  ["com.microsoft.ml.lightgbm", "*", ML("lightgbm")],
  ["org.deeplearning4j", "*", ML("deeplearning4j")],
  ["com.github.haifengl", "smile-*", ML("smile")],
  ["nz.ac.waikato.cms.weka", "*", ML("weka")],
  ["org.tribuo", "*", ML("tribuo")],
];
const jvmProvider = (framework: string, artifact: string): PackageHit[] =>
  framework === "langchain4j" ? integration(artifact.replace(/^langchain4j-/, "").replace(/-spring-boot-starter$/, "").replace(/^(?:google-ai|vertex-ai)-gemini/, "google")) : framework === "spring-ai" ? integration(artifact.replace(/^spring-ai-(?:starter-model-|starter-)?/, "").replace(/-spring-boot-starter$/, "").replace(/^vertex-ai/, "vertex")) : [];

/** The packages a Maven/Gradle coordinate stands for. */
export function jvmCoordinate(group: string, artifact: string): PackageHit[] {
  const g = group.toLowerCase();
  const a = artifact.toLowerCase();
  for (const [cg, ca, h] of JVM_COORDS) {
    if (g !== cg) continue;
    if (ca === "*" || ca === a || (ca.endsWith("*") && a.startsWith(ca.slice(0, -1)))) return [h, ...(h.category === "framework" ? jvmProvider(h.subject, a) : [])];
  }
  return [];
}

const JVM_PACKAGES: [string, PackageHit][] = [
  ["com.anthropic", P("anthropic")],
  ["com.openai", P("openai")],
  ["com.theokanning.openai", P("openai")],
  ["com.azure.ai.openai", P("openai")],
  ["com.google.genai", P("google")],
  ["com.google.cloud.vertexai", P("google")],
  ["com.google.cloud.aiplatform", P("google")],
  ["software.amazon.awssdk.services.bedrockruntime", P("aws-bedrock")],
  ["software.amazon.awssdk.services.bedrockagentruntime", P("aws-bedrock")],
  ["com.cohere", P("cohere")],
  ["dev.langchain4j", F("langchain4j")],
  ["org.springframework.ai", F("spring-ai")],
  ["io.modelcontextprotocol", { subject: "mcp-sdk", category: "mcp" }],
  ["io.pinecone", V("pinecone")],
  ["io.qdrant.client", V("qdrant")],
  ["io.weaviate.client", V("weaviate")],
  ["io.milvus", V("milvus")],
  ["com.pgvector", V("pgvector")],
  ["com.stripe", { subject: "payments:stripe", category: "tool" }],
  ["io.opentelemetry.api", { subject: "tracing:opentelemetry", category: "logging" }],
  ["ai.djl", ML("djl")],
  ["org.tensorflow", ML("tensorflow")],
  ["ai.onnxruntime", ML("onnxruntime")],
  ["ml.dmlc.xgboost4j", ML("xgboost")],
  ["com.microsoft.ml.lightgbm", ML("lightgbm")],
  ["org.deeplearning4j", ML("deeplearning4j")],
  ["org.nd4j", ML("deeplearning4j")],
  ["smile", ML("smile")],
  ["weka", ML("weka")],
  ["org.tribuo", ML("tribuo")],
];

/** The packages a Java or Kotlin import (a dotted package or class name) stands for. */
export function jvmImport(name: string): PackageHit[] {
  for (const [pkg, h] of JVM_PACKAGES) {
    if (name !== pkg && !name.startsWith(`${pkg}.`)) continue;
    if (h.category !== "framework") return [h];
    // dev.langchain4j.model.openai.OpenAiChatModel, org.springframework.ai.anthropic.AnthropicChatModel
    const rest = name.slice(pkg.length + 1).split(".");
    const sub = h.subject === "langchain4j" ? (rest[0] === "model" ? rest[1] : "") : h.subject === "spring-ai" ? rest[0] : "";
    return [h, ...(sub ? integration(sub.replace(/^googleai$/, "google").replace(/^vertexai$/, "vertex").replace(/^mistralai$/, "mistral")) : [])];
  }
  return [];
}

/** Rust crates (Cargo.toml), by crate name (- and _ equivalent). */
const RUST: Record<string, PackageHit> = {
  "async-openai": P("openai"),
  "openai-api-rs": P("openai"),
  anthropic: P("anthropic"),
  "anthropic-sdk": P("anthropic"),
  "ollama-rs": P("ollama"),
  "aws-sdk-bedrockruntime": P("aws-bedrock"),
  "hf-hub": P("huggingface"),
  "rig-core": F("rig"),
  rmcp: { subject: "mcp-sdk", category: "mcp" },
  "qdrant-client": V("qdrant"),
  pgvector: V("pgvector"),
  "async-stripe": { subject: "payments:stripe", category: "tool" },
  ort: ML("onnxruntime"),
  "candle-core": ML("candle"),
  "candle-nn": ML("candle"),
  "candle-transformers": ML("candle"),
  tch: ML("torch"),
  linfa: ML("linfa"),
  smartcore: ML("smartcore"),
  burn: ML("burn"),
  c2pa: PROV("c2pa"),
};

/** The packages a Rust crate stands for (`linfa-…` sub-crates are linfa). */
export function rustCrate(name: string): PackageHit[] {
  const n = name.toLowerCase().replace(/_/g, "-");
  if (Object.hasOwn(RUST, n)) return [RUST[n]];
  if (n.startsWith("linfa-")) return [ML("linfa")];
  return [];
}

/** Ruby gems (Gemfile). */
const RUBY: Record<string, PackageHit> = {
  "ruby-openai": P("openai"),
  openai: P("openai"),
  anthropic: P("anthropic"),
  "gemini-ai": P("google"),
  "cohere-ruby": P("cohere"),
  "ollama-ai": P("ollama"),
  "aws-sdk-bedrockruntime": P("aws-bedrock"),
  langchainrb: F("langchain"),
  ruby_llm: F("ruby-llm"),
  mcp: { subject: "mcp-sdk", category: "mcp" },
  neighbor: V("pgvector"),
  pgvector: V("pgvector"),
  "qdrant-ruby": V("qdrant"),
  pinecone: V("pinecone"),
  stripe: { subject: "payments:stripe", category: "tool" },
  rumale: ML("rumale"),
  "torch-rb": ML("torch"),
  onnxruntime: ML("onnxruntime"),
  xgb: ML("xgboost"),
  lightgbm: ML("lightgbm"),
};

/** The packages a Ruby gem stands for. */
export const rubyGem = (name: string): PackageHit[] => (Object.hasOwn(RUBY, name.toLowerCase()) ? [RUBY[name.toLowerCase()]] : []);

/** PHP Composer packages (composer.json), by `vendor/package`. */
const COMPOSER: Record<string, PackageHit> = {
  "openai-php/client": P("openai"),
  "openai-php/laravel": P("openai"),
  "anthropic-ai/sdk": P("anthropic"),
  "mozex/anthropic-php": P("anthropic"),
  "google-gemini-php/client": P("google"),
  "theodo-group/llphant": F("llphant"),
  "prism-php/prism": F("prism"),
  "php-mcp/server": { subject: "mcp-sdk", category: "mcp" },
  "pgvector/pgvector": V("pgvector"),
  "stripe/stripe-php": { subject: "payments:stripe", category: "tool" },
  "php-ai/php-ml": ML("php-ml"),
  "rubix/ml": ML("rubix"),
};

/** The packages a Composer package name stands for. */
export const composerPackage = (name: string): PackageHit[] => (Object.hasOwn(COMPOSER, name.toLowerCase()) ? [COMPOSER[name.toLowerCase()]] : []);
