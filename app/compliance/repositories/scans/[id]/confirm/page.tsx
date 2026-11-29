import Link from "next/link";
import { notFound } from "next/navigation";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import { AUTONOMY_LABELS, AUTONOMY_LEVELS, EU_NEXUS_LABELS, EU_NEXUS_VALUES, getSystem, listOrganizations } from "@/lib/services/compliance";
import * as ra from "@/lib/services/repo-assessment";
import type { ProposedField } from "@/lib/repo-scan/group";
import { PageHeader } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { confirmRepoCandidateAction } from "@/app/actions/repo-assessment";

export const metadata = { title: "Confirm inventory entry — Compliance Lab" };

const CANDIDATE_TEXT: [string, string][] = [
  ["provider", "Provider (who develops / supplies the model)"],
  ["modelType", "Model type"],
  ["toolsAndActions", "Tools and actions it can take, with their risk"],
  ["approvalGates", "Approval gates (what needs a person's approval)"],
  ["dataCategories", "Data categories"],
  ["subProcessors", "Sub-processors and vendors"],
];

function Origin({ p }: { p: ProposedField | undefined }) {
  if (!p) return <Pill>no finding — enter if known</Pill>;
  return (
    <>
      <Pill tone="info">from finding {p.findingIds.map((x) => `F${x}`).join(", ")}</Pill> {p.verified ? <Pill tone="ok">verified</Pill> : <Pill tone="warn">inferred — check</Pill>}
    </>
  );
}

/**
 * Repository assessment, step 3: the reviewer edits the proposed record and
 * submits it. Only technical fields are pre-filled from confirmed findings.
 * The business purpose, jurisdiction, EU nexus, intended users and the other
 * legal or purpose facts start empty: the code cannot establish them. Nothing
 * is written to the inventory until this form is submitted.
 */
export default async function ConfirmPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ws?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ws = await pageWorkspace(sp.ws);
  const db = ws.db;
  const href = (h: string) => wsHref(h, ws.key);
  const scan = ra.getScan(db, Number(id));
  if (!scan) notFound();
  const conn = ra.getConnection(db, scan.connectionId, { includeRemoved: true })!;
  const proposal = ra.candidateFor(db, scan.id);
  const link = ra.linkForScan(db, scan.id);
  const linked = link ? getSystem(db, link.systemId) : null;
  const orgs = listOrganizations(db);
  const back = href(`/compliance/repositories/scans/${scan.id}`);

  const body = linked ? (
    <p className="text-sm">
      This scan is already in the inventory as <Link className="link" href={href(`/compliance/systems/${linked.id}`)}>{linked.name}</Link>.
    </p>
  ) : ws.readOnly ? (
    <p className="text-sm">This matter is closed; reopen it on the <Link className="link" href="/matters">Matters</Link> page to add systems.</p>
  ) : proposal.findingIds.length === 0 ? (
    <p className="text-sm">
      No finding of this scan is confirmed yet. <Link className="link" href={back}>Review the findings</Link> first.
    </p>
  ) : orgs.length === 0 ? (
    <p className="text-sm">
      Add an organisation first on the <Link className="link" href={href("/compliance")}>Compliance Lab</Link> page.
    </p>
  ) : (
    <ActionForm action={confirmRepoCandidateAction} className="space-y-6">
      <input type="hidden" name="ws" value={ws.key} />
      <input type="hidden" name="scanId" value={scan.id} />
      <div className="card space-y-3">
        <h2 className="h2">Facts the scan cannot establish</h2>
        <p className="text-xs text-muted">Enter these from the client and your own analysis. They are not pre-filled from the code, and the screening questions that turn on them (jurisdiction, nexus, role, intended purpose, affected persons, sector) stay unanswered until you answer them in the wizard.</p>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="label" htmlFor="organizationId">Organisation</label>
            <select id="organizationId" name="organizationId" className="input" defaultValue={String(conn.organizationId ?? orgs[0].id)}>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="name">System name</label>
            <input id="name" name="name" className="input" defaultValue={conn.label} required />
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="businessPurpose">Business purpose (intended purpose, as the client describes it)</label>
            <textarea id="businessPurpose" name="businessPurpose" rows={2} className="input" required />
          </div>
          <div>
            <label className="label" htmlFor="jurisdiction">Jurisdiction(s)</label>
            <input id="jurisdiction" name="jurisdiction" className="input" required />
          </div>
          <div>
            <label className="label" htmlFor="euNexus">EU nexus</label>
            <select id="euNexus" name="euNexus" className="input" defaultValue="unknown">
              {EU_NEXUS_VALUES.map((v) => <option key={v} value={v}>{EU_NEXUS_LABELS[v]}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="intendedUsers">Intended users</label>
            <input id="intendedUsers" name="intendedUsers" className="input" />
          </div>
        </div>
      </div>

      <div className="card space-y-3">
        <h2 className="h2">Technical facts proposed from confirmed findings</h2>
        <p className="text-xs text-muted">Edit anything that is wrong or incomplete. A field you change is recorded as entered by you; a field you keep is recorded as coming from the findings named next to it.</p>
        {CANDIDATE_TEXT.map(([k, label]) => (
          <div key={k}>
            <label className="label" htmlFor={k}>
              {label} <Origin p={proposal.fields[k as keyof typeof proposal.fields]} />
            </label>
            <textarea id={k} name={k} rows={k === "toolsAndActions" || k === "approvalGates" ? 4 : 2} className="input font-mono text-xs" defaultValue={proposal.fields[k as keyof typeof proposal.fields]?.value ?? ""} />
          </div>
        ))}
        <div>
          <label className="label" htmlFor="autonomyLevel">
            Autonomy level <Origin p={proposal.fields.autonomyLevel} />
          </label>
          <select id="autonomyLevel" name="autonomyLevel" className="input" defaultValue={proposal.fields.autonomyLevel?.value ?? ""}>
            <option value="">Not recorded</option>
            {AUTONOMY_LEVELS.map((v) => <option key={v} value={v}>{AUTONOMY_LABELS[v]}</option>)}
          </select>
        </div>
        {proposal.components.length ? (
          <p className="text-xs text-muted">These components will be added to the system: {proposal.components.map((x) => `${x.name} (${x.kind})`).join("; ")}. You can remove any of them on the system page.</p>
        ) : null}
      </div>
      <SubmitButton pendingLabel="Creating…" data-testid="confirm-submit">Create inventory entry and open the screening</SubmitButton>
    </ActionForm>
  );

  return (
    <div className="max-w-4xl">
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance")} className="link">Compliance Lab</Link> · <Link href={back} className="link">Scan #{scan.id}</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title={`Confirm into the inventory — ${conn.label}`}
        subtitle={`Built from scan #${scan.id} (${scan.commitSha ? `commit ${scan.commitSha.slice(0, 12)}` : "no commit, file-system scan"}). Submitting creates the system (origin "repo-scan"), its components and a first screening with only the technical answers the confirmed findings support, then opens the screening wizard.`}
      />
      {body}
    </div>
  );
}
