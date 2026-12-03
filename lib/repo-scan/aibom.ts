/**
 * AI-BOM export (M5; detection research plan §6.1 item 5, decision D3(a)):
 * scanner findings as a CycloneDX 1.6 JSON bill of materials, the machine
 * form of the component inventory AI Act Annex IV point 2(a) asks for and an
 * AI extension of the SBOM the CRA asks for (docs/AIBOM.md). SPDX 3.0's AI
 * profile can follow (M14).
 *
 * Pure and deterministic: no database, no network, no clock. The same
 * findings, repository facts and timestamp give the same bytes: components,
 * services, properties, occurrences and dependencies are sorted, and the
 * serial number is derived from the content and the timestamp. The timestamp
 * (metadata.timestamp) is the only time in the document and is passed in.
 *
 * What goes in:
 * - machine-learning-model components: model ids named in code (served by a
 *   provider API), Hugging Face Hub models (with a purl and the publisher as
 *   supplier: their provenance), model files, models trained or run in code,
 *   biometric recognition calls and guard models; a model card found in the
 *   repository is attached as `modelCard` to the models in its directory
 *   (inferred from the directory, and said so), or listed as a model of its own;
 * - data components: datasets documented by a datasheet, personal-data fields
 *   named in code, and prompts (as configuration data, by hash and length only);
 * - library and framework components: AI frameworks, machine-learning,
 *   evaluation, guardrail, monitoring, provenance and biometric libraries, the
 *   MCP SDK and local vector stores;
 * - an application component for the agent loop and the tools declared to a model;
 * - services: model provider APIs, MCP servers, hosted vector stores, cloud
 *   guardrail, biometric and monitoring services, and managed model serving
 *   declared in infrastructure as code;
 * - dependencies: the repository depends on each of them; an API model
 *   depends on its provider's API.
 *
 * Evidence is where the scanner saw a thing: a component's
 * evidence.occurrences, and a service's `aigl:occurrence` properties (a
 * CycloneDX service has no evidence field), each a root-relative path and a
 * line. No snippet is copied: a line can be prompt text (the M3 prompt rule),
 * and a prompt's own entry carries only its hash and length.
 *
 * Oversight, decision, logging, deployment, disclosure, retention and action
 * findings describe how the system behaves, not what it is built from: they
 * stay in the scan report, and metadata says how many were left out. So do
 * findings in test, fixture and documentation files (other than model cards
 * and datasheets in documentation files, which are documentation by nature).
 *
 * Repository-derived text (names, paths) is untrusted: it is redacted and
 * stripped of control characters (./check.ts clean). JSON encoding makes it
 * inert in the file itself.
 */
import { createHash } from "node:crypto";
import { clean } from "./check";
import { CONTEXT_LABELS, contextOfFinding } from "./context";
import { HOSTED_VECTOR, VENDORS, modelVendor } from "./group";
import { fingerprint } from "./scan";

export const AIBOM_SPEC_VERSION = "1.6";
/** The tool named in metadata.tools. */
export const AIBOM_TOOL_NAME = "aigl-repo-scan";
/** The file extension the CycloneDX specification recommends for a JSON BOM. */
export const AIBOM_EXTENSION = ".cdx.json";
export const AIBOM_MEDIA_TYPE = "application/vnd.cyclonedx+json; version=1.6";

/** Said in every AI-BOM (metadata property aigl:statement): what this document is, and what it is not. */
export const AIBOM_STATEMENT =
  "Static evidence of presence: every component and service here was found by AI Governance Lab's deterministic scanner in the repository's files at the commit named in metadata. It is not a complete inventory of the AI system: a model chosen at run time, a service reached through another service, or data outside the repository is not here, and the absence of anything proves nothing. It is not a compliance determination or a certification.";

/** Which reviewed findings an AI-BOM from the app is built from. The command line has no review state: it uses every finding, labelled unreviewed. */
export const AIBOM_INCLUDES = ["confirmed", "unrejected"] as const;
export type AibomInclude = (typeof AIBOM_INCLUDES)[number];
export const AIBOM_INCLUDE_LABELS: Record<AibomInclude, string> = {
  confirmed: "confirmed findings only",
  unrejected: "every finding not rejected (unreviewed and needing clarification included)",
};

/** A finding as the AI-BOM reads it: a scan's raw finding, a stored and reviewed one, or a TIDE change. */
export type AibomFinding = {
  detectorId: string;
  category: string;
  subject: string;
  filePath: string;
  lineStart: number;
  evidence?: string;
  basis?: string;
  confidence?: string;
  context?: string | null;
  /** The review status; anything other than confirmed, rejected or needs_clarification (or none) is unreviewed. */
  status?: string;
};

export type AibomInput = {
  findings: AibomFinding[];
  repository: { name: string; commitSha: string | null; branch?: string; uncommittedChanges?: string; sourceUrl?: string };
  scannerVersion: string;
  /** What the findings are, in words (metadata property aigl:selection). */
  selection: string;
  limitsHit?: string[];
  /** metadata.timestamp: when the AI-BOM was made. */
  timestamp: Date | string;
};

// ---------------------------------------------------------------- CycloneDX shapes used here

type Property = { name: string; value: string };
type ExternalReference = { type: string; url: string; comment?: string };
type ComponentData = { type: "dataset" | "configuration" | "other"; name: string; classification?: string };
export type CdxComponent = {
  type: "application" | "framework" | "library" | "machine-learning-model" | "data";
  "bom-ref": string;
  supplier?: { name: string };
  name: string;
  version?: string;
  description?: string;
  purl?: string;
  externalReferences?: ExternalReference[];
  evidence?: { occurrences: { location: string; line: number }[] };
  modelCard?: { properties: Property[] };
  data?: ComponentData[];
  properties?: Property[];
};
export type CdxService = { "bom-ref": string; provider?: { name: string }; name: string; description?: string; properties?: Property[] };
export type CdxBom = {
  $schema: string;
  bomFormat: "CycloneDX";
  specVersion: typeof AIBOM_SPEC_VERSION;
  serialNumber: string;
  version: 1;
  metadata: {
    timestamp: string;
    lifecycles: { phase: "pre-build" }[];
    tools: { components: CdxComponent[] };
    component: CdxComponent;
    properties: Property[];
  };
  components: CdxComponent[];
  services: CdxService[];
  dependencies: { ref: string; dependsOn: string[] }[];
};

// ---------------------------------------------------------------- selection and review status

const REVIEWED = new Set(["confirmed", "rejected", "needs_clarification"]);
/** confirmed, rejected or needs_clarification as stored; anything else (observed, inferred, none) is unreviewed. */
export const reviewStatusOf = (f: Pick<AibomFinding, "status">) => (f.status && REVIEWED.has(f.status) ? f.status : "unreviewed");

/** The findings an app AI-BOM is built from: confirmed ones, or every one not rejected. */
export function selectForAibom<T extends Pick<AibomFinding, "status">>(findings: T[], include: AibomInclude): T[] {
  return findings.filter((f) => (include === "confirmed" ? reviewStatusOf(f) === "confirmed" : reviewStatusOf(f) !== "rejected"));
}

// ---------------------------------------------------------------- mapping

type Entry = {
  kind: "component" | "service";
  ref: string;
  type?: CdxComponent["type"];
  name: string;
  description: string;
  supplier?: string;
  purl?: string;
  externalReferences: ExternalReference[];
  data?: ComponentData;
  /** Model components only: where the model comes from (decides which model cards may attach). */
  source?: "provider-api" | "huggingface-hub" | "file" | "code" | "other";
  findings: AibomFinding[];
  props: Property[];
  dependsOn: Set<string>;
  modelCards: string[];
};

/** Cloud services among the M3 subjects (the rest are libraries). */
const SERVICES = new Set([
  "biometric:aws-rekognition",
  "biometric:azure-face",
  "biometric:hume",
  "guardrail:azure-content-safety",
  "guardrail:aws-bedrock-guardrails",
  "guardrail:openai-moderation",
  "monitoring:sagemaker-model-monitor",
]);
/** M3 subjects that name a model, not a library: guard models and biometric inferences the code makes. */
const MODELS = new Set(["guardrail:llama-guard", "guardrail:shieldgemma", "guardrail:prompt-guard", "biometric:emotion-recognition", "biometric:categorisation"]);
const M3_PREFIXES: [string, string][] = [
  ["guardrail:", "Guardrail or content-safety"],
  ["eval:", "Evaluation"],
  ["monitoring:", "Post-deployment monitoring"],
  ["content-provenance:", "Content provenance or watermarking"],
  ["biometric:", "Biometric or emotion recognition"],
];
const MODEL_TITLES: Record<string, string> = {
  "guardrail:llama-guard": "Llama Guard (guard model)",
  "guardrail:shieldgemma": "ShieldGemma (guard model)",
  "guardrail:prompt-guard": "Prompt Guard (guard model)",
  "biometric:emotion-recognition": "Emotion recognition (biometric inference in code)",
  "biometric:categorisation": "Biometric categorisation (age, gender or similar, inferred in code)",
};
const PROMPT_EVIDENCE = /^prompt sha256:([0-9a-f]{16}) \((\d+) chars\)/;

const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const under = (dir: string, p: string) => dir === "" || p.startsWith(`${dir}/`);
const sortProps = (ps: Property[]) => {
  const seen = new Set<string>();
  return ps
    .filter((p) => {
      const k = `${p.name}\u0000${p.value}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.value.localeCompare(b.value));
};
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const order = (a: AibomFinding, b: AibomFinding) => cmp(a.filePath, b.filePath) || a.lineStart - b.lineStart || cmp(a.detectorId, b.detectorId) || cmp(a.subject, b.subject);

/** Builds the CycloneDX 1.6 AI-BOM. */
export function buildAibom(input: AibomInput): CdxBom {
  const entries = new Map<string, Entry>();
  const notInBom = new Map<string, number>();
  const leaveOut = (why: string) => notInBom.set(why, (notInBom.get(why) ?? 0) + 1);
  const get = (kind: Entry["kind"], ref: string, init: Omit<Entry, "kind" | "ref" | "findings" | "props" | "dependsOn" | "modelCards" | "externalReferences"> & { externalReferences?: ExternalReference[] }) => {
    ref = clean(ref);
    let e = entries.get(ref);
    if (!e) {
      e = { kind, ref, externalReferences: [], ...init, findings: [], props: [], dependsOn: new Set(), modelCards: [] };
      entries.set(ref, e);
    }
    return e;
  };
  const add = (e: Entry, f: AibomFinding | null, ...props: [string, string][]) => {
    if (f) e.findings.push(f);
    for (const [name, value] of props) e.props.push({ name, value: clean(value) });
    return e;
  };
  const vendorService = (vendor: string) =>
    get("service", `service:${vendor}`, {
      name: VENDORS[vendor] ? `${VENDORS[vendor]} model API` : clean(vendor),
      supplier: VENDORS[vendor] ?? clean(vendor),
      description: vendor === "ollama" ? "Self-hosted model server (Ollama) the code calls." : "Model provider API the code calls (its SDK, an environment variable, an endpoint or a model id was found).",
    });
  const library = (ref: string, name: string, description: string) => get("component", ref, { type: "library", name: clean(name), description });
  const model = (ref: string, name: string, description: string, source: Entry["source"], extra: Partial<Entry> = {}) => get("component", ref, { type: "machine-learning-model", name: clean(name), description, source, ...extra });

  const findings = [...input.findings].sort(order);
  const later: AibomFinding[] = [];
  for (const f of findings) {
    const s = f.subject;
    const path = clean(f.filePath);
    const docLike = s === "model-card" || s === "datasheet";
    // A model card or datasheet is documentation by nature: one in a documentation file counts, one under tests or fixtures does not.
    const context = contextOfFinding(f);
    if (context !== "production" && !(docLike && context === "docs")) {
      leaveOut(`finding(s) in ${CONTEXT_LABELS[context]} files`);
      continue;
    }
    if (docLike || s === "trust-remote-code" || s.startsWith("model-load:")) {
      later.push(f);
      continue;
    }
    if (s.startsWith("model:")) {
      const id = s.slice("model:".length);
      if (id.includes("/")) {
        const [org, ...rest] = id.split("/");
        add(
          model(`model:huggingface:${id}`, id, "Model from the Hugging Face Hub, downloaded and run by the code.", "huggingface-hub", {
            supplier: clean(org),
            purl: `pkg:huggingface/${encodeURIComponent(org)}/${encodeURIComponent(rest.join("/"))}`,
            externalReferences: [{ type: "distribution", url: `https://huggingface.co/${id.split("/").map(encodeURIComponent).join("/")}`, comment: "Hub page for the model id named in the code (not fetched)." }],
          }),
          f,
          ["aigl:model-source", "huggingface-hub"],
        );
      } else {
        const vendor = modelVendor(id);
        const e = add(model(`model:api:${id}`, id, "Model id named in the code, served through a provider API.", "provider-api", { supplier: VENDORS[vendor] }), f, ["aigl:model-source", "provider-api"]);
        if (vendor) e.dependsOn.add(vendorService(vendor).ref);
      }
    } else if (s === "model-artifact") {
      add(model(`model:file:${path}`, path, "Serialised model file in the repository.", "file"), f, ["aigl:model-source", "file"]);
    } else if (s === "ml-training" || s === "ml-inference") {
      add(model(`model:code:${path}`, `Model built or run in ${path}`, "A machine-learning model trained or run in this file (inferred from fit or predict calls).", "code"), f, ["aigl:model-source", "code"], ["aigl:ml-use", s === "ml-training" ? "training" : "inference"]);
    } else if (s.startsWith("ml:")) {
      add(library(`library:${s.slice(3)}`, s.slice(3), "Machine-learning or deep-learning library the code builds or runs models with."), f);
    } else if (f.category === "provider") {
      add(vendorService(s), f);
    } else if (f.category === "framework") {
      add(get("component", `framework:${s}`, { type: "framework", name: clean(s), description: "AI framework the code uses." }), f);
    } else if (s === "mcp-sdk") {
      add(library("library:mcp-sdk", "Model Context Protocol SDK", "MCP SDK: the code serves or calls MCP tools."), f);
    } else if (s.startsWith("mcp-server:")) {
      add(get("service", `service:mcp:${s.slice("mcp-server:".length)}`, { name: clean(`MCP server: ${s.slice("mcp-server:".length)}`), description: "MCP server configured for the repository." }), f, ["aigl:service-kind", "mcp-server"]);
    } else if (f.category === "vector_store") {
      if (HOSTED_VECTOR.has(s)) add(get("service", `service:vector:${s}`, { name: clean(`Vector store: ${s}`), description: "Hosted vector store used for retrieval." }), f, ["aigl:service-kind", "vector-store"]);
      else add(library(`library:${s}`, s, "Vector store library used for retrieval."), f);
    } else if (s === "agent-loop" || s.startsWith("tool:")) {
      const e = add(get("component", "agent", { type: "application", name: "AI agent (tool use)", description: "An agent loop that acts on a model's tool calls, and the tools declared to the model." }), f);
      if (s === "agent-loop") add(e, null, ["aigl:agent-loop", "found"]);
      else add(e, null, ["aigl:tool", s.slice("tool:".length)]);
    } else if (MODELS.has(s)) {
      add(model(`model:${s}`, MODEL_TITLES[s], `${s.startsWith("biometric:") ? "Biometric inference" : "Guard model"} the code calls.`, "other"), f, ["aigl:model-source", s.startsWith("biometric:") ? "biometric-call" : "guard-model"]);
    } else if (M3_PREFIXES.some(([p]) => s.startsWith(p))) {
      const [prefix, label] = M3_PREFIXES.find(([p]) => s.startsWith(p))!;
      const name = s.slice(prefix.length);
      if (SERVICES.has(s)) add(get("service", `service:${s}`, { name: clean(`${label}: ${name}`), description: `${label} service the code calls.` }), f, ["aigl:service-kind", prefix.slice(0, -1)]);
      else add(library(`library:${name}`, name, `${label} library or feature the code uses.`), f, ["aigl:role", prefix.slice(0, -1)]);
    } else if (s.startsWith("iac:")) {
      add(get("service", `service:${s}`, { name: clean(`Model serving: ${s.slice(4)}`), description: "Managed model service or model serving deployed by infrastructure as code in the repository." }), f, ["aigl:service-kind", "infrastructure-as-code"]);
    } else if (s.startsWith("personal-data:")) {
      const what = s.slice("personal-data:".length).replace(/_/g, " ");
      add(
        get("component", `data:${s}`, {
          type: "data",
          name: clean(`Personal data: ${what}`),
          description: "Personal-data fields named in the code's schemas or models (categories to be confirmed).",
          data: { type: "other", name: clean(`personal-data fields: ${what}`), classification: "personal data (inferred from field names)" },
        }),
        f,
      );
    } else if (f.category === "prompt") {
      const title = s === "system-prompt" ? "System prompt" : "Prompt template";
      const e = add(get("component", `data:prompt:${path}#${s}`, { type: "data", name: `${title} in ${path}`, description: "Prompt text in the repository, identified by hash and length only: the AI-BOM never holds a prompt.", data: { type: "configuration", name: `${title} in ${path}` } }), f);
      const m = PROMPT_EVIDENCE.exec(f.evidence ?? "");
      if (m) add(e, null, ["aigl:prompt", `line ${f.lineStart}: sha256 prefix ${m[1]}, ${m[2]} characters`]);
    } else {
      leaveOut(`${s === "retention" ? "data-retention" : clean(f.category)} finding(s)`);
    }
  }

  // Model cards, datasheets and supply-chain flags attach to what was found above.
  const models = () => [...entries.values()].filter((e) => e.type === "machine-learning-model");
  for (const f of later) {
    const s = f.subject;
    const path = clean(f.filePath);
    if (s === "datasheet") {
      add(get("component", `data:datasheet:${path}`, { type: "data", name: `Dataset documented in ${path}`, description: "A dataset described by a datasheet or dataset card in the repository.", data: { type: "dataset", name: `Dataset documented in ${path}` } }), f, ["aigl:datasheet-file", path]);
    } else if (s === "model-card") {
      const dir = dirOf(f.filePath);
      const owned = models().filter((e) => e.source && ["huggingface-hub", "file", "code"].includes(e.source) && e.findings.some((x) => under(dir, x.filePath)));
      if (owned.length) for (const e of owned) e.modelCards.push(path);
      else model(`model:card:${path}`, `Model documented in ${path}`, "A model described by a model card in the repository; the code that builds or loads it was not found.", "other").modelCards.push(path);
      // The card's own location is evidence for the model it documents; the association by directory is inferred.
      for (const e of owned.length ? owned : [entries.get(clean(`model:card:${path}`))!]) e.findings.push(f);
    } else {
      const sameFile = models().filter((e) => e.source !== "provider-api" && e.findings.some((x) => x.filePath === f.filePath));
      const [flag, value, title] = s === "trust-remote-code" ? ["aigl:trust-remote-code", "true", "Model loaded with trust_remote_code=True"] : ["aigl:deserialisation", s.slice("model-load:".length), `Model deserialised with ${s.slice("model-load:".length)}`];
      const targets = sameFile.length ? sameFile : [model(`model:${s}:${path}`, `${title} in ${path}`, `${title}: loading the model can run code shipped with it.`, "other")];
      for (const e of targets) add(e, f, [flag, value]);
    }
  }

  const components: CdxComponent[] = [];
  const services: CdxService[] = [];
  for (const e of [...entries.values()].sort((a, b) => cmp(a.ref, b.ref))) {
    const fs = e.findings;
    const props = sortProps([
      ...e.props,
      ...fs.map((f) => ({ name: "aigl:category", value: clean(f.category) })),
      ...fs.map((f) => ({ name: "aigl:detector", value: clean(f.detectorId) })),
      ...fs.filter((f) => f.basis).map((f) => ({ name: "aigl:basis", value: f.basis! })),
      ...fs.filter((f) => f.confidence).map((f) => ({ name: "aigl:confidence", value: f.confidence! })),
      ...fs.map((f) => ({ name: "aigl:review-status", value: reviewStatusOf(f) })),
      ...fs.map((f) => ({ name: "aigl:finding-fingerprint", value: fingerprint(f) })),
      ...(fs.length ? [] : [{ name: "aigl:basis", value: "inferred" }, { name: "aigl:implied-by", value: "a model id in the code names this provider" }]),
    ]);
    const occurrences = [...new Map(fs.map((f) => [`${f.filePath}\u0000${f.lineStart}`, { location: clean(f.filePath), line: f.lineStart }])).values()].sort((a, b) => cmp(a.location, b.location) || a.line - b.line);
    if (e.kind === "service") {
      services.push({
        "bom-ref": e.ref,
        ...(e.supplier ? { provider: { name: e.supplier } } : {}),
        name: e.name,
        description: e.description,
        properties: sortProps([...props, ...occurrences.map((o) => ({ name: "aigl:occurrence", value: `${o.location}:${o.line}` }))]),
      });
      continue;
    }
    const cards = [...new Set(e.modelCards)].sort(cmp);
    const ext = [...e.externalReferences, ...cards.map((c) => ({ type: "model-card", url: c, comment: "Path relative to the repository root." }))];
    components.push({
      type: e.type!,
      "bom-ref": e.ref,
      ...(e.supplier ? { supplier: { name: e.supplier } } : {}),
      name: e.name,
      description: e.description,
      ...(e.purl ? { purl: e.purl } : {}),
      ...(ext.length ? { externalReferences: ext } : {}),
      ...(occurrences.length ? { evidence: { occurrences } } : {}),
      ...(cards.length
        ? {
            modelCard: {
              properties: sortProps([
                ...cards.map((c) => ({ name: "aigl:model-card-file", value: c })),
                { name: "aigl:model-card-association", value: e.ref.startsWith("model:card:") ? "the card itself (no model code found)" : "the card is in this model's directory or above it (inferred)" },
              ]),
            },
          }
        : {}),
      ...(e.data ? { data: [e.data] } : {}),
      properties: props,
    });
  }

  const repo = input.repository;
  const commit = repo.commitSha ?? null;
  const metaProps = sortProps([
    { name: "aigl:statement", value: AIBOM_STATEMENT },
    { name: "aigl:scanner-version", value: clean(input.scannerVersion) },
    { name: "aigl:commit-sha", value: commit ?? "none (not a git repository, or no commit)" },
    { name: "aigl:selection", value: clean(input.selection) },
    ...(repo.branch ? [{ name: "aigl:branch", value: clean(repo.branch) }] : []),
    ...(repo.uncommittedChanges ? [{ name: "aigl:uncommitted-changes", value: clean(repo.uncommittedChanges) }] : []),
    ...(input.limitsHit ?? []).map((l) => ({ name: "aigl:limit-hit", value: `${clean(l)} (findings are incomplete)` })),
    ...[...notInBom].map(([why, n]) => ({ name: "aigl:not-in-bom", value: `${n} ${why}` })),
  ]);
  const top = [...components.map((c) => c["bom-ref"]), ...services.map((x) => x["bom-ref"])].sort(cmp);
  const dependencies = [
    { ref: "repository", dependsOn: top },
    ...[...entries.values()].map((e) => ({ ref: e.ref, dependsOn: [...e.dependsOn].sort(cmp) })),
  ].sort((a, b) => cmp(a.ref, b.ref));

  const timestamp = new Date(input.timestamp).toISOString().replace(/\.\d{3}Z$/, "Z");
  const body = {
    metadata: {
      timestamp,
      lifecycles: [{ phase: "pre-build" as const }],
      tools: { components: [{ type: "application" as const, "bom-ref": "tool:aigl-repo-scan", name: AIBOM_TOOL_NAME, version: clean(input.scannerVersion), description: "AI Governance Lab's deterministic repository scanner (lib/repo-scan)." }] },
      component: {
        type: "application" as const,
        "bom-ref": "repository",
        name: clean(repo.name) || "repository",
        ...(commit ? { version: commit } : {}),
        description: "The scanned repository.",
        ...(repo.sourceUrl ? { externalReferences: [{ type: "vcs", url: clean(repo.sourceUrl) }] } : {}),
      },
      properties: metaProps,
    },
    components,
    services,
    dependencies,
  };
  const digest = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  const serialNumber = `urn:uuid:${digest.slice(0, 8)}-${digest.slice(8, 12)}-5${digest.slice(13, 16)}-${((parseInt(digest[16], 16) & 0x3) | 0x8).toString(16)}${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
  return { $schema: "http://cyclonedx.org/schema/bom-1.6.schema.json", bomFormat: "CycloneDX", specVersion: AIBOM_SPEC_VERSION, serialNumber, version: 1, ...body };
}

/** The AI-BOM as file text: two-space JSON with a final newline. */
export const aibomJson = (bom: CdxBom) => `${JSON.stringify(bom, null, 2)}\n`;
