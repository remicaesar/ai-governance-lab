import { Section } from "@/components/layout/PageHeader";
import { ActionForm } from "@/components/ui/ActionForm";
import { Pill } from "@/components/ui/Badges";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { acceptModelSuggestionAction, dismissModelSuggestionAction, importAssessmentAction } from "@/app/actions/model-assist";
import { LABEL_KIND_LABELS, type LabelKind } from "@/lib/repo-scan/callgraph/labels";
import { assessCommand } from "@/lib/services/assessment-import";
import * as ma from "@/lib/services/model-assist";

const KIND_LABEL: Record<string, string> = { group: "Group", question: "Question", description: "Description", evidence: "Evidence map", label: "Call-graph label" };
const STATUS_TONE: Record<string, "ok" | "neutral" | "warn"> = { pending: "warn", accepted: "ok", dismissed: "neutral" };

/**
 * Model suggestions for one scan (M11.5), read-only. Every suggestion is
 * labelled model-generated; accepting one copies its text, still marked
 * model-generated, into a review note or inventory field, or, for an
 * assessment group, evidence-map row or question, records it here against its
 * candidate system, linked to the findings it names, and writes no review
 * note (an inventory field
 * that already has text is shown next to the draft and replaced only by the
 * Replace button), dismissing it changes nothing. The page never calls a model: the
 * suggestions were stored by `npm run assist`, whose command is shown here, or
 * imported from a report `npm run assess` wrote (M10's agentic assessment).
 * A call-graph label (M11c) proposes that a function is an approval gate or
 * a library call a side effect; accepting it writes nothing but the decision,
 * and the next scan of the repository walks with it. Rejecting it (stored as
 * dismissed) keeps it out of every scan.
 * Model text is rendered as plain text (React escapes it).
 */
export function ModelSuggestionsPanel({
  scanId,
  runs,
  suggestions,
  wsKey,
  readOnly,
  current,
  labelCandidates = 0,
}: {
  scanId: number;
  /** M11c: how many call-graph label candidates the scan stored. */
  labelCandidates?: number;
  runs: ma.AssistRunRow[];
  suggestions: ma.SuggestionRow[];
  wsKey: string;
  readOnly: boolean;
  /** The descriptive fields of the system the scan was confirmed into, or null before it is confirmed. */
  current: Record<ma.DescribeField, string> | null;
}) {
  const runById = new Map(runs.map((r) => [r.id, r]));
  return (
    <Section title="Model suggestions (optional)">
      <div data-testid="model-suggestions">
        <p className="text-sm text-muted">
          Off by default. A Claude model can group these findings, draft descriptive inventory text, suggest factual questions or label call-graph candidates, but only when you run the command below in a terminal: it prints the exact request (finding metadata and redacted snippets, or for labels the candidates&apos; names and a few redacted lines of code; no whole files) and sends it only after you confirm. Suggestions never set a review status, a screening answer, a legal status or a control; nothing changes until you accept one.
        </p>
        <p className="mt-1 text-xs text-muted" data-testid="label-candidates">
          Call-graph label candidates in this scan: {labelCandidates}. They are functions and library calls on an agent tool&apos;s path to an action that no detector classifies. An accepted label makes the function an approval gate, or the call a side effect, in the next scan of this repository; it can only raise a change&apos;s rating, and pending or rejected labels are never used.
        </p>
        <ul className="mt-2 space-y-1 text-xs">
          {ma.ASSIST_TASKS.map((t) => (
            <li key={t}>
              {ma.ASSIST_TASK_LABELS[t]}: <code className="font-mono" data-testid={`assist-command-${t}`}>{ma.assistCommand(scanId, t, wsKey)}</code>
            </li>
          ))}
        </ul>
        <div className="mt-3 text-xs" data-testid="assessment-import">
          <p>
            Agentic assessment (reads the repository with read-only tools, within a hard budget, $5 by default): <code className="font-mono" data-testid="assess-command">{assessCommand(scanId, wsKey)}</code>. It writes a report file and changes nothing here; import the report to review its candidate systems, evidence-map rows and questions as suggestions.
          </p>
          {!readOnly ? (
            <ActionForm action={importAssessmentAction} className="mt-2 flex flex-wrap items-center gap-2">
              <input type="hidden" name="ws" value={wsKey} />
              <input type="hidden" name="scanId" value={scanId} />
              <input type="file" name="file" accept="application/json,.json" className="text-sm" aria-label="Assessment report (JSON)" data-testid="assessment-file" />
              <SubmitButton primary={false} data-testid="import-assessment">
                Import assessment report
              </SubmitButton>
            </ActionForm>
          ) : null}
        </div>
        {suggestions.length === 0 ? (
          <p className="mt-2 text-sm text-muted" data-testid="model-suggestions-empty">No model suggestions for this scan.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {suggestions.map((sg) => {
              const run = runById.get(sg.runId);
              const assessed = run?.task === ma.ASSESS_TASK;
              const isLabel = sg.kind === "label";
              const labelKind = isLabel ? (LABEL_KIND_LABELS[sg.field as LabelKind] ?? sg.field ?? "") : "";
              const status = isLabel && sg.status === "dismissed" ? "rejected" : sg.status;
              const cannotAccept = sg.kind === "description" && !current;
              const existing = sg.kind === "description" && current ? (current[sg.field as ma.DescribeField] ?? "") : "";
              const conflicts = Boolean(existing.trim()) && existing !== sg.text;
              return (
                <div key={sg.id} className="card text-sm" data-testid={`suggestion-${sg.id}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="font-medium">
                      S{sg.id} · {KIND_LABEL[sg.kind] ?? sg.kind}
                      {isLabel ? ` · ${labelKind}: ${sg.title}` : null}
                      {!isLabel && sg.field ? ` for ${ma.DESCRIBE_FIELD_LABELS[sg.field as ma.DescribeField] ?? sg.field}` : ""}
                      {!isLabel && sg.title ? ` · ${sg.title}` : ""}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <Pill tone="warn">Model-generated — review before use</Pill>
                      <Pill tone={STATUS_TONE[sg.status] ?? "neutral"}>{status}</Pill>
                    </div>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap">{sg.text}</p>
                  {sg.status === "pending" && conflicts ? (
                    <div className="mt-2 border-l-2 pl-2 text-xs" data-testid={`suggestion-current-${sg.id}`}>
                      <div className="font-medium">Current text in the inventory field (kept unless you choose Replace):</div>
                      <p className="whitespace-pre-wrap">{existing}</p>
                    </div>
                  ) : null}
                  <p className="mt-1 text-xs text-muted">
                    {assessed ? `Candidate ${sg.candidateId || "not given"} · ` : ""}
                    {isLabel ? "Used by the next scan of this repository only once accepted" : sg.findingIds.length ? `Findings: ${sg.findingIds.map((x) => `F${x}`).join(", ")}` : "Names no finding"}
                    {run ? ` · ${assessed ? "assessment " : ""}run #${run.id}, ${run.responseModel}, ${run.createdAt.slice(0, 10)}, request SHA-256 ${run.requestSha256.slice(0, 12)}…` : ""}
                    {sg.status !== "pending" ? ` · ${status} by ${sg.decidedBy}${sg.decidedAt ? ` on ${sg.decidedAt.slice(0, 10)}` : ""}${sg.appliedTo ? ` → ${sg.appliedTo}` : ""}` : ""}
                  </p>
                  {!readOnly && sg.status === "pending" ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {cannotAccept ? (
                        <span className="text-xs text-muted">Confirm the scan into the inventory to accept a description.</span>
                      ) : (
                        <ActionForm action={acceptModelSuggestionAction}>
                          <input type="hidden" name="ws" value={wsKey} />
                          <input type="hidden" name="suggestionId" value={sg.id} />
                          {conflicts ? <input type="hidden" name="mode" value="replace" /> : null}
                          <SubmitButton primary={false} data-testid={`${conflicts ? "replace" : "accept"}-suggestion-${sg.id}`}>
                            {conflicts
                              ? "Replace the current text with this draft"
                              : isLabel
                                ? sg.field === "gate"
                                  ? "Accept: treat as an approval gate in later scans"
                                  : "Accept: treat as a side effect in later scans"
                                : sg.kind === "description"
                                ? "Accept: copy into the inventory field"
                                : assessed
                                  ? `Accept: record on candidate ${sg.candidateId}`
                                  : sg.findingIds.length > 1
                                    ? "Accept: copy into the review notes"
                                    : "Accept: copy into the review note"}
                          </SubmitButton>
                        </ActionForm>
                      )}
                      <ActionForm action={dismissModelSuggestionAction}>
                        <input type="hidden" name="ws" value={wsKey} />
                        <input type="hidden" name="suggestionId" value={sg.id} />
                        <SubmitButton primary={false} data-testid={`dismiss-suggestion-${sg.id}`}>{isLabel ? "Reject" : "Dismiss"}</SubmitButton>
                      </ActionForm>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Section>
  );
}
