import fs from "node:fs";
import path from "node:path";
import Ajv, { type ErrorObject } from "ajv";

/**
 * The official CycloneDX 1.6 JSON schema (tests/fixtures/cyclonedx-1.6,
 * vendored with its licence) compiled with Ajv. The schema is draft-07 and
 * uses four formats; they are checked here rather than ignored:
 * date-time (RFC 3339), uri and iri-reference (no spaces or control
 * characters; a uri needs a scheme) and idn-email.
 */
const DIR = path.join(process.cwd(), "tests", "fixtures", "cyclonedx-1.6");
const read = (f: string) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;
const IRI_REFERENCE = /^[^\s\u0000-\u001f\u007f<>"{}|\\^`]*$/u;

let compiled: ((data: unknown) => boolean) & { errors?: ErrorObject[] | null } | null = null;

export function cyclonedxValidator() {
  if (compiled) return compiled;
  const ajv = new Ajv({ strict: false, allErrors: true });
  ajv.addFormat("date-time", { type: "string", validate: (s: string) => DATE_TIME.test(s) && !Number.isNaN(Date.parse(s)) });
  ajv.addFormat("iri-reference", { type: "string", validate: (s: string) => IRI_REFERENCE.test(s) });
  ajv.addFormat("uri", { type: "string", validate: (s: string) => IRI_REFERENCE.test(s) && /^[a-z][a-z0-9+.-]*:/i.test(s) });
  ajv.addFormat("idn-email", { type: "string", validate: (s: string) => /^[^\s@]+@[^\s@]+$/u.test(s) });
  ajv.addSchema(read("spdx.schema.json"));
  ajv.addSchema(read("jsf-0.82.schema.json"));
  compiled = ajv.compile(read("bom-1.6.schema.json"));
  return compiled;
}

/** The schema errors of a document, as readable lines; empty when it is valid. */
export function cyclonedxErrors(doc: unknown): string[] {
  const validate = cyclonedxValidator();
  return validate(doc) ? [] : (validate.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? ""} ${JSON.stringify(e.params)}`);
}
