/**
 * From reviewed findings to a candidate inventory record. Deterministic, and
 * built from CONFIRMED findings only: an unreviewed, rejected or
 * needs-clarification finding never shapes the candidate. M11.1 proposes one
 * candidate system per scan.
 *
 * Only technical fields are proposed. The business purpose, jurisdiction, EU
 * nexus, intended users, the organisation's role and everything else that
 * depends on facts outside the code are left for the reviewer: the scan
 * cannot know them, and guessing them would overclaim.
 *
 * `verified` on a proposed field means every finding behind it is confirmed
 * AND was a literal match (basis "observed"); a field resting on a heuristic
 * (an approval gate inferred from a function name, the autonomy level) is
 * proposed with verified false.
 *
 * Since M3 the model type also names biometric and emotion recognition, and
 * guardrails, evaluation, monitoring, content provenance and managed model
 * services declared in infrastructure as code become components. Prompts,
 * AI disclosures and model cards are not proposed as fields: they are
 * evidence for the reviewer, and a prompt's text is never copied (a prompt
 * finding carries only its hash and a short excerpt).
 */
import type { RawFinding } from "./types";

export type ReviewedFinding = RawFinding & { id: number; status: string };

export const CANDIDATE_FIELDS = ["provider", "modelType", "toolsAndActions", "approvalGates", "autonomyLevel", "dataCategories", "subProcessors"] as const;
export type CandidateField = (typeof CANDIDATE_FIELDS)[number];
export type ProposedField = { value: string; findingIds: number[]; verified: boolean };
export type ComponentKind = "model" | "agent" | "tool" | "service" | "dataset" | "other";
export type ProposedComponent = { name: string; kind: ComponentKind; supplier: string; description: string; findingIds: number[] };
export type CandidateProposal = { fields: Partial<Record<CandidateField, ProposedField>>; components: ProposedComponent[]; findingIds: number[] };

export const VENDORS: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  mistral: "Mistral AI",
  cohere: "Cohere",
  ollama: "Ollama (self-hosted models)",
  "aws-bedrock": "AWS Bedrock",
  huggingface: "Hugging Face",
};
/** Vendors whose hosted models are general-purpose AI models supplied by another provider. */
const GPAI_VENDORS = new Set(["anthropic", "openai", "google", "mistral", "cohere", "aws-bedrock"]);
export const HOSTED_VECTOR = new Set(["pinecone", "qdrant", "weaviate", "chroma", "milvus"]);

/**
 * The vendor whose API serves a model id, or "" when the id does not say
 * (an open-weights family, or a Hugging Face Hub id `org/name`, which is
 * downloaded and run where the code runs, not called through a provider API).
 * A Bedrock id (`anthropic.claude-…`, `us.amazon.nova-…`) is AWS Bedrock.
 */
export const modelVendor = (id: string) =>
  id.includes("/")
    ? ""
    : /^(?:(?:us|eu|apac|global|us-gov)\.)?(?:anthropic|amazon|meta|mistral|cohere|ai21|deepseek|qwen|openai|writer)\./.test(id)
      ? "aws-bedrock"
      : /^claude-/.test(id)
        ? "anthropic"
        : /^(?:gpt-|chatgpt-|text-embedding-|o[1-9](?:-|$)|dall-e-|whisper-|tts-)/.test(id)
          ? "openai"
          : /^gemini-/.test(id)
            ? "google"
            : /^(?:mistral-|codestral|ministral|pixtral|magistral|devstral|open-mistral|open-mixtral)/.test(id)
              ? "mistral"
              : /^(?:command-|embed-(?:english|multilingual))/.test(id)
                ? "cohere"
                : "";
const isHubModel = (subject: string) => subject.startsWith("model:") && subject.includes("/");
const loc = (f: ReviewedFinding) => `${f.filePath}:${f.lineStart}`;
const uniq = <T>(xs: T[]) => [...new Set(xs)];
const ids = (fs: ReviewedFinding[]) => uniq(fs.map((f) => f.id)).sort((a, b) => a - b);
const observedOnly = (fs: ReviewedFinding[]) => fs.length > 0 && fs.every((f) => f.basis === "observed");
const after = (subject: string, prefix: string) => subject.slice(prefix.length);

export function proposeCandidate(all: ReviewedFinding[]): CandidateProposal {
  const confirmed = all.filter((f) => f.status === "confirmed");
  const by = (pred: (f: ReviewedFinding) => boolean) => confirmed.filter(pred);
  const fields: CandidateProposal["fields"] = {};
  const set = (k: CandidateField, value: string, fs: ReviewedFinding[], verified = observedOnly(fs)) => {
    if (value.trim() && fs.length) fields[k] = { value, findingIds: ids(fs), verified };
  };

  const vendorFs = by((f) => f.category === "provider" && !f.subject.startsWith("model:") && f.subject in VENDORS);
  const allModelFs = by((f) => f.subject.startsWith("model:"));
  const hubFs = allModelFs.filter((f) => isHubModel(f.subject));
  const modelFs = allModelFs.filter((f) => !isHubModel(f.subject));
  const vendors = uniq([...vendorFs.map((f) => f.subject), ...modelFs.map((f) => modelVendor(after(f.subject, "model:"))).filter(Boolean)]);
  const vendorNames = vendors.map((v) => VENDORS[v] ?? v);
  set("provider", vendorNames.length ? `${vendorNames.join("; ")} (third-party model provider; from repository scan)` : "", [...vendorFs, ...modelFs]);

  // Model type (M2): a provider API, Hugging Face Hub weights and classical or deep-learning models are described separately, never all as an API-served LLM.
  const types: { text: string; fs: ReviewedFinding[] }[] = [];
  const models = uniq(modelFs.map((f) => after(f.subject, "model:")));
  if (models.length) types.push({ text: `Large language model accessed through a provider API: ${models.join(", ")}`, fs: [...modelFs, ...vendorFs] });
  else if (vendorFs.length) types.push({ text: "Large language model accessed through a provider API (model id not found in code)", fs: vendorFs });
  const hubModels = uniq(hubFs.map((f) => after(f.subject, "model:")));
  if (hubModels.length) types.push({ text: `Model from the Hugging Face Hub, downloaded and run by the code: ${hubModels.join(", ")}`, fs: hubFs });
  const mlFs = by((f) => f.subject.startsWith("ml:"));
  const artifactFs = by((f) => f.subject === "model-artifact");
  const libs = uniq(mlFs.map((f) => after(f.subject, "ml:")));
  if (libs.length) types.push({ text: `Machine-learning model built or run in the code with ${libs.join(", ")}${artifactFs.length ? ` (model files: ${uniq(artifactFs.map((f) => f.filePath)).join(", ")})` : ""}`, fs: [...mlFs, ...artifactFs] });
  else if (artifactFs.length) types.push({ text: `Serialised model file in the repository: ${uniq(artifactFs.map((f) => f.filePath)).join(", ")}`, fs: artifactFs });
  // Biometric and emotion recognition (M3): the libraries or services, and which inferences the code was seen to make.
  const bioFs = by((f) => f.category === "biometric" && f.subject.startsWith("biometric:"));
  if (bioFs.length) {
    const kinds = uniq(bioFs.map((f) => after(f.subject, "biometric:")));
    const libs = kinds.filter((k) => k !== "emotion-recognition" && k !== "categorisation");
    const uses = [kinds.includes("emotion-recognition") ? "emotion recognition" : "", kinds.includes("categorisation") ? "biometric categorisation (age, gender or similar)" : ""].filter(Boolean);
    types.push({ text: `Biometric or emotion recognition in the code${libs.length ? ` with ${libs.join(", ")}` : ""}${uses.length ? ` (${uses.join("; ")})` : ""}`, fs: bioFs });
  }
  if (types.length) set("modelType", types.map((t) => t.text).join("; "), types.flatMap((t) => t.fs));

  const toolFs = by((f) => f.subject.startsWith("tool:"));
  const actionFs = by((f) => f.subject.startsWith("action:"));
  const toolLines = [
    ...uniq(toolFs.map((f) => after(f.subject, "tool:"))).map((n) => `- ${n} (tool the agent can call; declared at ${loc(toolFs.find((f) => after(f.subject, "tool:") === n)!)})`),
    ...actionFs.map((f) => `- ${after(f.subject, "action:")} action in code at ${loc(f)}: ${f.evidence}`),
  ];
  set("toolsAndActions", toolLines.join("\n"), [...toolFs, ...actionFs]);

  const gateFs = by((f) => f.subject.startsWith("approval-gate:"));
  set("approvalGates", gateFs.map((f) => `- ${after(f.subject, "approval-gate:")} (${loc(f)}) — inferred from the code; enforcement not verified`).join("\n"), gateFs);

  // Proposed only when the code both acts (tools or actions) and has an approval gate; otherwise left for the reviewer.
  if ((toolFs.length || actionFs.length) && gateFs.length) set("autonomyLevel", "human_approves", [...gateFs, ...toolFs, ...actionFs], false);

  const piiFs = by((f) => f.subject.startsWith("personal-data:"));
  const pii = uniq(piiFs.map((f) => after(f.subject, "personal-data:").replace(/_/g, " ")));
  set("dataCategories", pii.length ? `Personal data fields in the code: ${pii.join(", ")} (categories to be confirmed with the client)` : "", piiFs);

  const vectorFs = by((f) => f.category === "vector_store" && HOSTED_VECTOR.has(f.subject));
  const payFs = by((f) => f.subject === "action:payment" || f.subject === "payments:stripe");
  const subs = [
    ...vendorNames.map((n) => `${n} (model API)`),
    ...uniq(vectorFs.map((f) => f.subject)).map((v) => `${v} (hosted vector store)`),
    ...(payFs.length ? [payFs.some((f) => /stripe/i.test(f.subject) || /stripe/i.test(f.evidence)) ? "Stripe (payments)" : "Payment provider (see finding)"] : []),
  ];
  set("subProcessors", subs.join("; "), [...vendorFs, ...modelFs, ...vectorFs, ...payFs]);

  // Components: models, the agent loop, tools, vector stores and MCP servers.
  const comps = new Map<string, ProposedComponent>();
  const comp = (kind: ComponentKind, name: string, supplier: string, description: string, f: ReviewedFinding) => {
    const key = `${kind}:${name}`;
    const c = comps.get(key) ?? { name, kind, supplier, description, findingIds: [] };
    c.findingIds = uniq([...c.findingIds, f.id]).sort((a, b) => a - b);
    comps.set(key, c);
  };
  for (const f of modelFs) {
    const id = after(f.subject, "model:");
    comp("model", id, VENDORS[modelVendor(id)] ?? "", `Model id named in the code (${loc(f)}); from repository scan.`, f);
  }
  for (const f of hubFs) {
    const id = after(f.subject, "model:");
    comp("model", id, `${id.split("/")[0]} (published on the Hugging Face Hub)`, `Hugging Face Hub model loaded by the code (${loc(f)}); from repository scan.`, f);
  }
  for (const f of artifactFs) comp("model", f.filePath, "", `Serialised model file in the repository (${f.evidence}); from repository scan.`, f);
  for (const f of by((x) => x.subject === "agent-loop")) comp("agent", "Agent loop (tool use)", "", `Agent loop that acts on tool calls (${loc(f)}); from repository scan.`, f);
  for (const f of toolFs) comp("tool", after(f.subject, "tool:"), "", `Tool declared to the model (${loc(f)}); from repository scan.`, f);
  for (const f of by((x) => x.category === "vector_store")) comp("service", `Vector store: ${f.subject}`, "", `Retrieval store used by the code (${loc(f)}); from repository scan.`, f);
  for (const f of by((x) => x.subject.startsWith("mcp-server:"))) comp("service", `MCP server: ${after(f.subject, "mcp-server:")}`, "", `MCP server configured for the repository (${loc(f)}); from repository scan.`, f);
  // M3 categories. Prompts, disclosures and model cards are not components; a prompt's text is never copied here.
  const M3_COMPONENTS: [string, string, ComponentKind, string, string][] = [
    ["guardrail", "guardrail:", "other", "Guardrail", "Guardrail or content-safety component"],
    ["evaluation", "eval:", "other", "Evaluation", "Evaluation config or harness"],
    ["monitoring", "monitoring:", "service", "Monitoring", "Post-deployment monitoring or drift detection"],
    ["provenance", "content-provenance:", "other", "Content provenance", "Content provenance or watermarking of generated output"],
    ["infrastructure", "iac:", "service", "Model serving (infrastructure as code)", "Managed model service or model serving deployed by infrastructure as code"],
  ];
  for (const [category, prefix, kind, label, description] of M3_COMPONENTS) {
    for (const f of by((x) => x.category === category && x.subject.startsWith(prefix))) comp(kind, `${label}: ${after(f.subject, prefix)}`, "", `${description} (${loc(f)}); from repository scan.`, f);
  }

  return { fields, components: [...comps.values()], findingIds: ids(confirmed) };
}

/**
 * The screening questions a confirmed finding can answer, and only these.
 * Each is a technical fact visible in code; each is only ever answered "yes"
 * (absence from a scan proves nothing). Every other question — scope, EU and
 * US nexus, the organisation's role, the intended purpose, affected persons,
 * sector, prohibited practices, high-risk areas, transparency duties that turn
 * on the intended use — is never pre-filled and stays outstanding.
 */
export const REPO_SCAN_ANSWER_IDS = ["g_built_on_gpai", "d_personal_data", "us_payments"] as const;

export function repoScanAnswers(all: ReviewedFinding[]): Record<string, string> {
  const confirmed = all.filter((f) => f.status === "confirmed");
  const a: Record<string, string> = {};
  // Art. 25 / Chapter V: the code calls a general-purpose model supplied by another provider.
  if (confirmed.some((f) => (f.category === "provider" && GPAI_VENDORS.has(f.subject)) || (f.subject.startsWith("model:") && GPAI_VENDORS.has(modelVendor(after(f.subject, "model:")))))) a.g_built_on_gpai = "yes";
  // GDPR Art. 4(1): a schema the system uses holds personal-data fields.
  if (confirmed.some((f) => f.subject.startsWith("personal-data:"))) a.d_personal_data = "yes";
  // US module (counts only once us_nexus is answered yes by a person): the code initiates payments.
  if (confirmed.some((f) => f.subject === "action:payment")) a.us_payments = "yes";
  return a;
}
