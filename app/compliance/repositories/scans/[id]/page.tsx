import Link from "next/link";
import { notFound } from "next/navigation";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import { getSystem } from "@/lib/services/compliance";
import * as ra from "@/lib/services/repo-assessment";
import { SKIP_REASON_LABELS, categoryLabel, listedCategories, type SkipReason } from "@/lib/repo-scan/types";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { ReassessmentPanel } from "@/components/compliance/RepoChanges";
import { reviewRepoFindingAction } from "@/app/actions/repo-assessment";
import { ModelSuggestionsPanel } from "@/components/compliance/ModelSuggestions";
import { acceptedAssessmentItemsByFinding, listAssistRuns, listSuggestions } from "@/lib/services/model-assist";

export const metadata = { title: "Repository scan — Compliance Lab" };

const STATUS_TONE: Record<string, "ok" | "warn" | "bad" | "info" | "neutral"> = { observed: "info", inferred: "warn", confirmed: "ok", rejected: "bad", needs_clarification: "warn", stale: "neutral" };
const AGENT_KIND_LABELS: Record<string, string> = { group: "candidate system", evidence: "evidence map", question: "open question", description: "inventory description" };
const FIELD_LABELS: Record<string, string> = {
  provider: "Provider",
  modelType: "Model type",
  toolsAndActions: "Tools and actions",
  approvalGates: "Approval gates",
  autonomyLevel: "Autonomy level (proposed)",
  dataCategories: "Data categories",
  subProcessors: "Sub-processors and vendors",
  documentation: "Documentation",
};

/**
 * Repository assessment, step 2: the scan's findings by category, each with
 * its location, redacted evidence, detector and confidence, and a review
 * form. Evidence is rendered as text (React escapes it): repository content is
 * never interpreted, whatever it says.
 */
export default async function ScanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ws?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ws = await pageWorkspace(sp.ws);
  const db = ws.db;
  const href = (h: string) => wsHref(h, ws.key);
  const scan = ra.getScan(db, Number(id));
  if (!scan) notFound();
  const conn = ra.getConnection(db, scan.connectionId, { includeRemoved: true })!;
  const findings = ra.listFindings(db, scan.id);
  const proposal = ra.candidateFor(db, scan.id);
  const link = ra.linkForScan(db, scan.id);
  const linkedSystem = link ? getSystem(db, link.systemId) : null;
  const confirmedCount = findings.filter((f) => f.status === "confirmed").length;
  const lapsed = link && linkedSystem ? Object.entries(ra.checkFieldOrigins(link, findings)).filter(([, o]) => o.lapsed.length) : [];
  const modelDrafted = link && linkedSystem ? Object.entries(link.fieldOrigins).filter(([, o]) => o.origin === "model") : [];
  // M11.2: computed views only — nothing here is written.
  const stale = ra.staleFindings(db, scan.id);
  const carried = ra.carriedReviews(db, scan.id);
  const previous = scan.status === "completed" ? ra.previousCompletedScan(db, scan.id) : null;
  const later = scan.status === "completed" ? ra.latestCompletedScan(db, scan.connectionId) : null;
  const reassessments = ra.reassessmentsForScan(db, scan.id);
  // M11.3: control findings recorded as evidence, and the systems they may be recorded for.
  const recorded = ra.evidenceFromScan(db, scan.id);
  const evidenceSystems = ra.systemsForConnection(db, scan.connectionId);
  // M11.5: suggestions stored by `npm run assist`; read here, never requested from the page.
  const assistRuns = listAssistRuns(db, scan.id);
  const suggestions = listSuggestions(db, scan.id);
  // M10: accepted agentic assessment items, listed under each finding they name (never copied into its review note).
  const agentItems = acceptedAssessmentItemsByFinding(db, scan.id);

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance")} className="link">Compliance Lab</Link> · <Link href={href("/compliance/repositories")} className="link">Repositories</Link> ·{" "}
            <Link href={href(`/compliance/repositories/connections/${conn.id}`)} className="link">{conn.label}</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title={`Scan #${scan.id} — ${conn.label}`}
        subtitle="Review each finding: confirm what the code shows, reject what is wrong or out of scope (a reason is required), or mark it as needing clarification. Only confirmed findings feed the candidate inventory entry."
      />

      <Section title="Scan">
        <dl className="card grid gap-x-6 gap-y-1 text-sm md:grid-cols-2" data-testid="scan-summary">
          <div><dt className="inline text-muted">Status: </dt><dd className="inline">{ra.SCAN_STATUS_LABELS[scan.status] ?? scan.status}</dd></div>
          <div><dt className="inline text-muted">Mode: </dt><dd className="inline">{scan.mode === "git" ? "git repository" : "file-system walk (not a git repository)"}</dd></div>
          <div><dt className="inline text-muted">Commit: </dt><dd className="inline font-mono text-xs">{scan.commitSha ?? "no commit (file-system scan)"}</dd></div>
          <div><dt className="inline text-muted">Branch: </dt><dd className="inline">{scan.branch || "—"}</dd></div>
          <div><dt className="inline text-muted">Uncommitted changes: </dt><dd className="inline">{scan.worktreeDirty}</dd></div>
          <div><dt className="inline text-muted">Files: </dt><dd className="inline">{scan.filesScanned} read · {scan.filesSkipped} skipped</dd></div>
          <div className="md:col-span-2"><dt className="inline text-muted">Limits hit: </dt><dd className="inline">{scan.limitsHit.length ? scan.limitsHit.join("; ") : "none"}</dd></div>
          {scan.notes.length ? <div className="md:col-span-2"><dt className="inline text-muted">Notes: </dt><dd className="inline">{scan.notes.join(" ")}</dd></div> : null}
          {scan.error ? <div className="md:col-span-2 text-bad"><dt className="inline">Error: </dt><dd className="inline">{scan.error}</dd></div> : null}
        </dl>
        {previous || (later && later.id > scan.id) ? (
          <p className="mt-2 text-sm" data-testid="scan-compare-links">
            {previous ? <Link className="link" href={href(`/compliance/repositories/scans/${scan.id}/diff`)} data-testid="compare-previous">Compare with previous scan #{previous.id}</Link> : null}
            {previous && later && later.id > scan.id ? " · " : null}
            {later && later.id > scan.id ? (
              <>
                A later scan exists: <Link className="link" href={href(`/compliance/repositories/scans/${later.id}/diff?base=${scan.id}`)}>compare this scan with scan #{later.id}</Link>
                {stale.size ? ` (${stale.size} finding(s) here are no longer seen or have changed and are shown as stale)` : ""}
              </>
            ) : null}
          </p>
        ) : null}
        {scan.status === "completed" ? (
          <p className="mt-2 text-sm" data-testid="scan-aibom">
            AI-BOM (CycloneDX 1.6 JSON):{" "}
            <a className="link" href={`/api/export/aibom/scan/${scan.id}?ws=${encodeURIComponent(ws.key)}`} download data-testid="aibom-confirmed">
              confirmed findings
            </a>
            <span className="block text-xs text-muted">Static evidence of presence at this scan&apos;s commit, not a complete inventory: models, data, libraries, frameworks and services with the file and line each was found at (docs/AIBOM.md).</span>
          </p>
        ) : null}
        {scan.skipped.length ? (
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer text-muted">Skipped paths ({scan.filesSkipped})</summary>
            <ul className="mt-1 list-disc pl-5">
              {scan.skipped.map((x) => (
                <li key={`${x.path}-${x.reason}`}><span className="font-mono">{x.path}</span> — {SKIP_REASON_LABELS[x.reason as SkipReason] ?? x.reason}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </Section>

      {reassessments.map((r) => (
        <ReassessmentPanel key={r.systemId} r={r} href={href} readOnly={ws.readOnly} />
      ))}

      <Section title="Candidate inventory entry">
        {linkedSystem ? (
          <div className="text-sm" data-testid="candidate-linked">
            <p>
              Confirmed into the inventory as <Link className="link" href={href(`/compliance/systems/${linkedSystem.id}`)}>{linkedSystem.name}</Link>. <Link className="link" href={href(`/compliance/wizard?system=${linkedSystem.id}`)}>Open its screening</Link>. A later review of a finding does not change the inventory record.
            </p>
            {lapsed.length ? (
              <ul className="mt-2 list-disc pl-5 text-warn" data-testid="lapsed-fields">
                {lapsed.map(([k, o]) => (
                  <li key={k}>{FIELD_LABELS[k] ?? k}: {ra.lapsedText(o)}</li>
                ))}
              </ul>
            ) : null}
            {modelDrafted.length ? (
              <ul className="mt-2 list-disc pl-5" data-testid="model-drafted-fields">
                {modelDrafted.map(([k, o]) => (
                  <li key={k}>
                    {FIELD_LABELS[k] ?? k}: <Pill tone="warn">model-generated</Pill> {ra.modelOriginText(db, linkedSystem!, k, o)}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : confirmedCount === 0 ? (
          <p className="text-sm text-muted" data-testid="candidate-empty">Confirm at least one finding to see the proposed inventory entry.</p>
        ) : (
          <div className="card" data-testid="candidate-panel">
            <p className="mb-2 text-xs text-muted">Proposed from {confirmedCount} confirmed finding(s). Every field shows where it came from; legal and purpose fields are not proposed.</p>
            <dl className="space-y-2 text-sm">
              {Object.entries(proposal.fields).map(([k, v]) => (
                <div key={k}>
                  <dt className="font-medium">
                    {FIELD_LABELS[k] ?? k} <Pill tone="info">from finding {v!.findingIds.map((x) => `F${x}`).join(", ")}</Pill> {v!.verified ? <Pill tone="ok">verified</Pill> : <Pill tone="warn">inferred — check</Pill>}
                  </dt>
                  <dd className="whitespace-pre-wrap text-muted">{v!.value}</dd>
                </div>
              ))}
            </dl>
            {proposal.components.length ? <p className="mt-2 text-xs text-muted">Components: {proposal.components.map((x) => `${x.name} (${x.kind})`).join("; ")}</p> : null}
            {!ws.readOnly ? (
              <Link className="btn-primary mt-3 inline-block" href={href(`/compliance/repositories/scans/${scan.id}/confirm`)} data-testid="confirm-candidate-link">
                Review and confirm into the inventory
              </Link>
            ) : null}
          </div>
        )}
      </Section>

      {scan.status === "completed" ? <ModelSuggestionsPanel scanId={scan.id} labelCandidates={scan.labelCandidates.length} runs={assistRuns} suggestions={suggestions} wsKey={ws.key} readOnly={ws.readOnly} current={linkedSystem ? { modelType: linkedSystem.modelType, toolsAndActions: linkedSystem.toolsAndActions, documentation: linkedSystem.documentation } : null} /> : null}

      <Section title={`Findings (${findings.length})`}>
        {findings.length === 0 ? <p className="text-sm text-muted">No findings.</p> : null}
        {listedCategories(findings.map((f) => f.category)).map((cat) => {
          const fs = findings.filter((f) => f.category === cat);
          if (!fs.length) return null;
          return (
            <div key={cat} className="mb-6" data-testid={`category-${cat}`}>
              <h3 className="h3 mb-2">{categoryLabel(cat)} ({fs.length})</h3>
              <div className="space-y-2">
                {fs.map((f) => (
                  <div key={f.id} className="card text-sm" data-testid={`finding-${f.id}`} data-subject={f.subject} data-file={f.filePath}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="font-medium">F{f.id} · {f.subject}</span>{" "}
                        <span className="font-mono text-xs text-muted">{f.filePath}:{f.lineStart}{f.lineEnd > f.lineStart ? `-${f.lineEnd}` : ""}</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {stale.has(f.id) ? <span data-testid={`stale-${f.id}`}><Pill tone="neutral">Stale — {stale.get(f.id)!.reason}</Pill></span> : null}
                        <Pill tone={STATUS_TONE[f.status] ?? "neutral"}>{ra.FINDING_STATUS_LABELS[f.status] ?? f.status}</Pill>
                        {carried.has(f.id) ? <span data-testid={`carried-${f.id}`}><Pill tone="info">{carried.get(f.id)!.label}</Pill></span> : null}
                        <Pill>{f.basis} · {f.confidence}</Pill>
                      </div>
                    </div>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-surface-2 px-2 py-1 font-mono text-xs" data-testid={`evidence-${f.id}`}>{f.evidence || "(no snippet)"}</pre>
                    <div className="mt-1 text-xs text-muted">
                      Detector {f.detectorId} v{f.detectorVersion}
                      {f.reviewedAt ? ` · reviewed by ${f.reviewedBy} on ${f.reviewedAt.slice(0, 10)}` : ""}
                      {f.reviewNote ? ` · note: ${f.reviewNote}` : ""}
                    </div>
                    {agentItems.get(f.id)?.length ? (
                      <ul className="mt-1 space-y-1 text-xs" data-testid={`agent-items-${f.id}`}>
                        {agentItems.get(f.id)!.map((sg) => (
                          <li key={sg.id} data-testid={`agent-item-${f.id}-${sg.id}`}>
                            <Pill tone="warn">model-generated</Pill> Accepted assessment item S{sg.id} ({AGENT_KIND_LABELS[sg.kind] ?? sg.kind}, candidate {sg.candidateId || "not given"}{sg.title ? `, ${sg.title}` : ""}):{" "}
                            <span className="whitespace-pre-wrap">{sg.text}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {ra.isControlObservation(f) ? (
                      <div className="mt-1 text-xs" data-testid={`control-evidence-${f.id}`}>
                        {(recorded.get(f.id) ?? []).map((r) => (
                          <span key={r.evidenceId} className="mr-2">
                            Recorded as evidence on <Link className="link" href={href(`/compliance/systems/${r.systemId}?tab=evidence`)}>{getSystem(db, r.systemId)?.name ?? `system #${r.systemId}`}</Link> (technical presence only).
                          </span>
                        ))}
                        {ws.readOnly ? null : f.status !== "confirmed" ? (
                          <span className="text-muted">Confirm this finding to record it as technical evidence for a control.</span>
                        ) : !evidenceSystems.length ? (
                          <span className="text-muted">Confirm the candidate into the inventory to record this finding as evidence for one of its controls.</span>
                        ) : (
                          <Link className="link" href={href(`/compliance/repositories/scans/${scan.id}/evidence?finding=${f.id}`)} data-testid={`record-evidence-${f.id}`}>
                            Record as evidence for a control…
                          </Link>
                        )}
                      </div>
                    ) : null}
                    {!ws.readOnly ? (
                      <ActionForm action={reviewRepoFindingAction} className="mt-2 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="ws" value={ws.key} />
                        <input type="hidden" name="findingId" value={f.id} />
                        <div>
                          <label className="label" htmlFor={`decision-${f.id}`}>Decision</label>
                          <select id={`decision-${f.id}`} name="decision" className="input" defaultValue={["confirmed", "rejected", "needs_clarification"].includes(f.status) ? f.status : "confirmed"}>
                            <option value="confirmed">Confirm</option>
                            <option value="rejected">Reject</option>
                            <option value="needs_clarification">Needs clarification</option>
                          </select>
                        </div>
                        <div className="min-w-56 flex-1">
                          <label className="label" htmlFor={`note-${f.id}`}>Reason / note</label>
                          <input id={`note-${f.id}`} name="note" className="input" defaultValue={f.reviewNote} placeholder="required to reject or ask for clarification" />
                        </div>
                        <SubmitButton primary={false} data-testid={`review-${f.id}`}>Save review</SubmitButton>
                      </ActionForm>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </Section>
    </div>
  );
}
