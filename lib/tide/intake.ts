/**
 * The intake endpoint's logic (POST /api/tide/intake, TIDE 2, docs/TIDE.md),
 * kept apart from Next.js so every branch is unit-tested.
 *
 * The endpoint only receives: it is outside the hosted login (the GitHub
 * Action has no session) and authenticated by the tracked repository's own key
 * alone (`Authorization: Bearer <key>`). In order, it refuses:
 *
 *   401 a missing, malformed, unknown, rotated-out or revoked key, or 429
 *       once that client's or the overall failed-authentication limit is
 *       reached (failures never use up a valid key's budget),
 *   429 the key's own or the overall authenticated-request limit is reached,
 *   415 a body that is not declared as JSON,
 *   413 a body over MAX_INTAKE_BYTES, by its declared length or as it is read,
 *   400 a body that is not JSON or not the intake schema (lib/tide/schema.ts),
 *   409 a summary for another repository than the key's (or links into one),
 *   422 a run that contradicts itself (recordCheckRun's refusals),
 *
 * and answers 200 `{ ok, checkRunId, duplicate }` once the run is stored, or
 * found already stored for the same (repository, pull request, head commit).
 * Responses are minimal JSON. Nothing is logged: neither the key nor the body.
 * TIDE 5: an optional model review in the body is stored beside the run
 * (lib/services/tide-review.ts); receiving it makes no outbound request.
 */
import type { DB } from "@/lib/db/open";
import { authenticateRepositoryKey, receiveCheckRun } from "@/lib/services/tide";
import { bearerToken, parseRepositoryKey } from "./key";
import type { TideRateLimiter } from "./rate-limit";
import { INTAKE_SCHEMA_IDS, intakeBodySchema, MAX_INTAKE_BYTES, PR_URL_RE, RUN_URL_RE } from "./schema";

export type IntakeRequest = { client: string; authorization: string | null; contentType: string | null; contentLength: string | null; body: ReadableStream<Uint8Array> | null };
export type IntakeResponse = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };

const refuse = (status: number, error: string, headers?: Record<string, string>): IntakeResponse => ({ status, body: { ok: false, error }, headers });
const tooMany = (retryAfterS: number) => refuse(429, "Too many requests; try again later.", { "Retry-After": String(retryAfterS) });
export const UNAUTHORIZED = "A valid TIDE repository key is required (Authorization: Bearer <key>).";

/** Reads at most `max` bytes; `null` when the body is longer (reading stops there). */
export async function readCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<Buffer | null> {
  if (!body) return Buffer.alloc(0);
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

/** The tracked repository whose key the Authorization header carries; null otherwise. A malformed key is refused by its format alone, before any lookup. */
export function authenticate(db: DB, authorization: string | null): ReturnType<typeof authenticateRepositoryKey> {
  const token = bearerToken(authorization);
  return token && parseRepositoryKey(token) ? authenticateRepositoryKey(db, token) : null;
}

const isJson = (contentType: string | null) => /^application\/json\s*(?:;|$)/i.test(contentType?.trim() ?? "");
const sameRepo = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function handleIntake(db: DB, req: IntakeRequest, limiter: TideRateLimiter, now: number = Date.now()): Promise<IntakeResponse> {
  const repo = authenticate(db, req.authorization);
  if (!repo) {
    const failed = limiter.failAuth(req.client, now);
    return failed.allowed ? refuse(401, UNAUTHORIZED, { "WWW-Authenticate": "Bearer" }) : tooMany(failed.retryAfterS);
  }

  const mine = limiter.takeKey(repo.id, now);
  if (!mine.allowed) return tooMany(mine.retryAfterS);

  if (!isJson(req.contentType)) return refuse(415, "Send the summary as application/json.");
  const declared = req.contentLength === null ? NaN : Number(req.contentLength);
  if (Number.isFinite(declared) && declared > MAX_INTAKE_BYTES) return refuse(413, `The summary is larger than ${MAX_INTAKE_BYTES} bytes.`);
  const raw = await readCapped(req.body, MAX_INTAKE_BYTES);
  if (!raw) return refuse(413, `The summary is larger than ${MAX_INTAKE_BYTES} bytes.`);

  let json: unknown;
  try {
    json = JSON.parse(raw.toString("utf8"));
  } catch {
    return refuse(400, "The body is not valid JSON.");
  }
  const parsed = intakeBodySchema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "body"}: ${i.message}`);
    return refuse(400, `The summary does not match ${INTAKE_SCHEMA_IDS.join(" or ")}: ${issues.join("; ")}`);
  }
  const v = parsed.data;
  const linked = [PR_URL_RE.exec(v.checkRun.pullRequest?.url ?? "")?.[1], RUN_URL_RE.exec(v.checkRun.runUrl)?.[1]].filter((x): x is string => !!x);
  if (!sameRepo(v.repository, repo.fullName) || linked.some((x) => !sameRepo(x, repo.fullName)))
    return refuse(409, "This key belongs to another repository than the summary names.");

  try {
    // The raw run (not the parsed one): the service validates and sanitises it itself.
    const raw = json as { checkRun: Parameters<typeof receiveCheckRun>[2]; modelReview?: Parameters<typeof receiveCheckRun>[3] };
    const { run, duplicate } = receiveCheckRun(db, repo.id, raw.checkRun, raw.modelReview);
    return { status: 200, body: { ok: true, checkRunId: run.id, duplicate } };
  } catch (e) {
    return refuse(422, e instanceof Error ? e.message.slice(0, 300) : "The run was refused.");
  }
}
