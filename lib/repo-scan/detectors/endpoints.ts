/**
 * Raw HTTP calls to model APIs (M2, coverage pack A; detection research plan
 * §6.1 item 2): a URL whose host is a model provider's API, in code or
 * configuration, is that provider, whether or not an SDK is installed. Only
 * the host decides, matched whole: `api.openai.com.example.net` and
 * `platform.openai.com` are not the API. Comments are not read (./comments.ts).
 */
import type { Detector, DetectorHit, ScanFile } from "../types";
import { codeLines } from "./comments";
import { hit, isCode, isConfig } from "./util";

/** [host pattern (whole host, lower-cased), path the URL must start with or null, subject]. */
const HOSTS: [RegExp, RegExp | null, string][] = [
  [/^api\.openai\.com$/, null, "openai"],
  [/^api\.anthropic\.com$/, null, "anthropic"],
  [/^generativelanguage\.googleapis\.com$/, null, "google"],
  [/^(?:[a-z0-9-]+-)?aiplatform\.googleapis\.com$/, null, "google"],
  [/^[a-z0-9-]+\.openai\.azure\.com$/, null, "openai"],
  [/^[a-z0-9-]+\.(?:cognitiveservices\.azure\.com|services\.ai\.azure\.com)$/, /^\/openai\//, "openai"],
  [/^bedrock-(?:agent-)?runtime(?:-fips)?\.[a-z0-9-]+\.amazonaws\.com$/, null, "aws-bedrock"],
  [/^api\.mistral\.ai$/, null, "mistral"],
  [/^api\.cohere\.(?:ai|com)$/, null, "cohere"],
  [/^(?:api-inference|router)\.huggingface\.co$/, null, "huggingface"],
];

const URL = /\b(?:https?|wss?):\/\/([A-Za-z0-9.-]{1,253})(?::\d{1,5})?(\/[^\s"'`<>)\]}]*)?/g;

/** The provider a URL's host and path name, or null. */
export function endpointProvider(host: string, path = ""): string | null {
  const h = host.toLowerCase();
  for (const [re, p, subject] of HOSTS) if (re.test(h) && (!p || p.test(path))) return subject;
  return null;
}

function endpoints(file: ScanFile): DetectorHit[] {
  const out: DetectorHit[] = [];
  codeLines(file).forEach((line, i) => {
    const seen = new Set<string>();
    for (const m of line.matchAll(URL)) {
      const subject = endpointProvider(m[1], m[2] ?? "");
      if (!subject || seen.has(subject)) continue;
      seen.add(subject);
      out.push(hit(file, { category: "provider", subject, line: i + 1 }));
    }
  });
  return out;
}

export const endpointDetectors: Detector[] = [
  { id: "endpoints.http", version: "1", categories: ["provider"], matches: (p) => isCode(p) || isConfig(p) || /\.(?:tf|tfvars|hcl)$/i.test(p), detect: endpoints },
];
