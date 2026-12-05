/**
 * What the M11b data flow treats as a model-provider call, a logging call and
 * a redaction (./dataflow.ts). All from the callee's text, as with the M11a
 * side effects (./sinks.ts): a name says what a call is for, not that it runs.
 *
 * A model call is a call whose callee matches one of the SDK method shapes
 * below and that is not a repository wrapper's (M11d: decided from what its
 * receiver is bound to, ./bindings.ts and classifyProviderCalls in
 * ./dataflow.ts), made where the provider's SDK is in reach: the file imports
 * it (the scan's `imports.*` provider finding), the call's receiver is a name
 * imported from a file that does (`import { openai } from "./client"`), or the
 * receiver is bound to it. The provider named is the one in reach that the
 * shape belongs to. A shape with no SDK in reach (a queue's
 * `messages.create`) is not a model call.
 */

/** Provider subjects (the import detectors' `provider` findings) and the callee shapes of their model calls. */
const MODEL_CALLS: readonly [RegExp, readonly string[]][] = [
  // Anthropic: messages (and beta), the legacy completions; Go `client.Messages.New`.
  [/\.messages\.(?:create|stream|parse)$|\.beta\.messages\.(?:create|stream)$|\.Messages\.(?:New|NewStreaming)$/, ["anthropic"]],
  // OpenAI and SDKs that copy its shape: chat completions, responses, completions, embeddings; Go `client.Chat.Completions.New`, `client.Responses.New`; go-openai `CreateChatCompletion`.
  [/\.chat\.completions\.(?:create|parse|stream)$|\.responses\.(?:create|parse|stream)$|^openai\.ChatCompletion\.create$|\.Chat\.Completions\.New$|\.Responses\.New$|\.CreateChatCompletion(?:Stream)?$|\.CreateCompletion$/, ["openai"]],
  [/\.completions\.create$|\.embeddings\.create$/, ["openai", "anthropic", "mistral"]],
  // Google Gemini / Vertex AI.
  [/\.generate_content(?:_async|_stream)?$|\.generateContent(?:Stream)?$|\.GenerateContent(?:Stream)?$|\.models\.generate_content$/, ["google"]],
  // Mistral.
  [/\.chat\.(?:complete|stream)(?:_async)?$/, ["mistral"]],
  // Cohere.
  [/^(?:co|cohere|client)\.(?:chat|chat_stream|generate|embed|rerank)$/, ["cohere"]],
  // Ollama.
  [/^ollama\.(?:chat|generate|embed|embeddings)$|\.(?:chat|generate)$/, ["ollama"]],
  // AWS Bedrock runtime.
  [/\.(?:invoke_model|invoke_model_with_response_stream|converse|converse_stream|InvokeModel|InvokeModelWithResponseStream|Converse|ConverseStream)$/, ["aws-bedrock"]],
  // Hugging Face Inference.
  [/\.(?:text_generation|chat_completion|textGeneration|chatCompletion|feature_extraction|featureExtraction)$/, ["huggingface"]],
];

/** The providers whose model-call shape the callee has, in table order (empty when none). */
export function modelCallProviders(callee: string): string[] {
  const out: string[] = [];
  for (const [re, ps] of MODEL_CALLS) if (re.test(callee)) for (const p of ps) if (!out.includes(p)) out.push(p);
  return out;
}

/**
 * Logging calls: a console method, a call on a logger, log, logging,
 * structlog, slog, zap or tracing receiver (`this.logger.info`,
 * `logging.info`, `log.Printf`, `span.set_attribute`), an audit or decision
 * log named as the oversight detector names one, a `log…` function
 * (`logEvent`, `log_model_call`), or a tracing span opened around the call.
 */
const LOGGER =
  /^console\.(?:log|info|warn|error|debug|trace)$|(?:^|\.)(?:logger|_logger|LOGGER|log|_log|logging|structlog|slog|zap|zerolog|logrus|winston|pino|tracer|span|audit|auditLogger|auditLog|audit_log)\.\w+$|^(?:audit_?log|auditLog|audit_trail|auditTrail|log_?decision|logDecision|logToolCall|log_tool_call)$|^log(?:[A-Z_]\w*)?$|\.(?:startActiveSpan|startSpan|start_as_current_span|start_span)$|^(?:langfuse|lf)\.(?:trace|span|generation|event)$/;

export const isLoggingCall = (callee: string): boolean => LOGGER.test(callee);

/** Words that, in a called name, say the value is redacted, masked, hashed or dropped: the call's result carries no personal data. */
const REDACTING = new Set(["redact", "redacted", "redaction", "anonymize", "anonymise", "anonymized", "anonymised", "pseudonymize", "pseudonymise", "mask", "masked", "scrub", "scrubbed", "sanitize", "sanitise", "sanitized", "sanitised", "hash", "hashed", "sha1", "sha256", "md5", "digest", "encrypt", "encrypted", "deidentify", "omit"]);
const words = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[_\W]+/)
    .filter(Boolean);

/** Whether a called name (the last name of the callee) redacts its input: `redactPii`, `mask_email`, `createHash`, `hashlib.sha256`. */
export const isRedacting = (name: string): boolean => words(name).some((w) => REDACTING.has(w)) || name === "createHash";
