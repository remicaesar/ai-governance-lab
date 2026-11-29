import Link from "next/link";
import { notFound } from "next/navigation";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import { listControlsInScope } from "@/lib/services/compliance";
import * as ra from "@/lib/services/repo-assessment";
import { PageHeader } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { recordRepoEvidenceAction } from "@/app/actions/repo-assessment";

export const metadata = { title: "Record finding as evidence — Compliance Lab" };

const STATUSES = [
  ["design", "Design (not yet implemented)"],
  ["implemented", "Implemented"],
  ["tested", "Tested"],
  ["ineffective", "Ineffective"],
] as const;

/**
 * M11.3: record a confirmed oversight, logging or retention finding as an
 * evidence item for a control of a system confirmed from this repository.
 * The person picks the control, or describes a new one (created through
 * addControl); nothing is recorded or linked until the form is submitted.
 */
export default async function RecordEvidencePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ws?: string; finding?: string; system?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ws = await pageWorkspace(sp.ws);
  const db = ws.db;
  const href = (h: string) => wsHref(h, ws.key);
  const scan = ra.getScan(db, Number(id));
  const f = ra.getFinding(db, Number(sp.finding));
  if (!scan || !f || f.scanId !== scan.id) notFound();
  const conn = ra.getConnection(db, scan.connectionId, { includeRemoved: true })!;
  const systems = ra.systemsForFinding(db, f.id);
  const system = systems.find((x) => x.systemId === Number(sp.system)) ?? systems[0] ?? null;
  const controls = system ? listControlsInScope(db, system.systemId) : [];
  const back = href(`/compliance/repositories/scans/${scan.id}`);

  const blocker = ws.readOnly
    ? "This matter is closed; reopen it on the Matters page to record evidence."
    : !ra.isControlObservation(f)
      ? "Only oversight, logging or retention findings can be recorded as control evidence."
      : f.status !== "confirmed"
        ? "Confirm the finding on the scan page before recording it as evidence."
        : !system
          ? "No inventory system has been confirmed from this repository yet; confirm the candidate first."
          : null;

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance/repositories")} className="link">Repositories</Link> · <Link href={back} className="link">Scan #{scan.id} — {conn.label}</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title={`Record F${f.id} as evidence for a control`}
        subtitle="The evidence item points at the code at this commit. It shows that the control is present in source — not that it runs, operates effectively or meets a legal requirement."
      />

      <div className="card mb-4 text-sm" data-testid="evidence-finding">
        <div className="font-medium">
          F{f.id} · {f.subject} <Pill tone={f.status === "confirmed" ? "ok" : "warn"}>{ra.FINDING_STATUS_LABELS[f.status] ?? f.status}</Pill> <Pill>{f.basis} · {f.confidence}</Pill>
        </div>
        <div className="mt-1 text-xs" data-testid="evidence-source">{ra.repoSourceLabel(conn.label, scan.commitSha)}</div>
        <div className="mt-1 font-mono text-xs break-all" data-testid="evidence-location">{ra.repoEvidenceLocation(conn, scan, f)}</div>
        <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded bg-surface-2 px-2 py-1 font-mono text-xs">{f.evidence || "(no snippet)"}</pre>
        <p className="mt-2 text-xs text-warn">{ra.TECHNICAL_ONLY_CAVEAT}.</p>
      </div>

      {blocker ? (
        <p className="text-sm" data-testid="evidence-blocked">{blocker} <Link className="link" href={back}>Back to the scan</Link></p>
      ) : (
        <>
          {systems.length > 1 ? (
            <p className="mb-3 text-sm">
              System:{" "}
              {systems.map((x, i) => (
                <span key={x.systemId}>
                  {i ? " · " : ""}
                  {x.systemId === system!.systemId ? <strong>{x.name}</strong> : <Link className="link" href={href(`/compliance/repositories/scans/${scan.id}/evidence?finding=${f.id}&system=${x.systemId}`)}>{x.name}</Link>}
                </span>
              ))}
            </p>
          ) : null}
          <ActionForm action={recordRepoEvidenceAction} className="card space-y-4">
            <input type="hidden" name="ws" value={ws.key} />
            <input type="hidden" name="findingId" value={f.id} />
            <input type="hidden" name="systemId" value={system!.systemId} />
            <p className="text-sm">Evidence for <strong>{system!.name}</strong>. Pick the control it supports, or describe a new control.</p>
            <div>
              <label className="label" htmlFor="controlId">Existing control</label>
              <select id="controlId" name="controlId" className="input" defaultValue="">
                <option value="">— none: create a new control below —</option>
                {controls.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.description} ({x.systemId === null ? "organisation-level" : "this system"}, {x.status})
                  </option>
                ))}
              </select>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Or a new control</legend>
              <div>
                <label className="label" htmlFor="newControlDescription">New control description</label>
                <input id="newControlDescription" name="newControlDescription" className="input" placeholder="e.g. A person approves every refund before it is issued" />
              </div>
              <div>
                <label className="label" htmlFor="newControlStatus">New control status</label>
                <select id="newControlStatus" name="newControlStatus" className="input" defaultValue="design">
                  {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <p className="text-xs text-muted">The new control is created for this system only, linked to no obligation; link it to the obligations it addresses on the system page.</p>
            </fieldset>
            <SubmitButton pendingLabel="Recording…" data-testid="record-evidence-submit">Record as evidence</SubmitButton>
          </ActionForm>
        </>
      )}
    </div>
  );
}
