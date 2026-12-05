/**
 * Side-effecting calls a tool handler can reach (M11a). A call is a sink when
 * it does not resolve to a function in the repository and its callee text
 * (`stripe.refunds.create`, `smtp.sendmail`, `os.RemoveAll`) matches one of
 * these patterns. Payments reuse the payment-action detector's own pattern
 * (detectors/data.ts), so the call graph and the `action:payment` finding
 * agree on what a payment is. The other kinds are the plan's "email, external
 * writes and similar" (research plan §6.1 item 6), kept to library calls whose
 * name says what they do. Inferred: a name says what a call is for, not that
 * it runs; a wrapper the repository defines is followed, not matched.
 */
import { PAYMENT } from "../detectors/data";

export const SINK_KINDS = ["payment", "email", "file-write", "http-write"] as const;
export type SinkKind = (typeof SINK_KINDS)[number];

const SINKS: readonly [SinkKind, RegExp][] = [
  ["payment", PAYMENT],
  [
    "email",
    /(?:^|\.)(?:sendMail|sendmail|send_mail|send_message|sendEmail|send_email|SendEmail|sendRawEmail|SendRawEmail|send_raw_email)$|^(?:sgMail|sendgrid|mailgun|resend)\.send(?:Multiple)?$|(?:^|\.)emails\.send$|^(?:mg|mailgun)\.messages\.create$/,
  ],
  [
    "file-write",
    /^(?:fs|fsp|fsPromises|fs\.promises)\.(?:writeFile|writeFileSync|appendFile|appendFileSync|unlink|unlinkSync|rm|rmSync|rmdir|rmdirSync|rename|renameSync|truncate|truncateSync)$|^os\.(?:remove|unlink|rmdir|removedirs|rename|replace|Remove|RemoveAll|WriteFile|Rename|Truncate)$|^shutil\.(?:rmtree|move)$|^ioutil\.WriteFile$/,
  ],
  ["http-write", /^(?:axios|requests|httpx|http)\.(?:post|put|patch|delete|Post|PostForm)$/],
];

/** The kind of side effect a library call has, from its callee text; null when it is not one. */
export function sinkKind(callee: string): SinkKind | null {
  for (const [kind, re] of SINKS) if (re.test(callee)) return kind;
  return null;
}
