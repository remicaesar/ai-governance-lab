import Link from "next/link";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import * as c from "@/lib/services/compliance";
import { FORMAT_LABELS, PRODUCTS, getProduct, subjectName, type Product } from "@/lib/reports/catalogue";
import { ISSUE_STATUS_LABELS, REVIEW_MEANING, type IssueStatus } from "@/lib/reports/control";
import { listIssues, type IssueRow } from "@/lib/services/report-issues";
import { auditActor } from "@/lib/services/audit";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { Pill } from "@/components/ui/Badges";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { issueVersionAction, prepareDraftAction, reviewVersionAction } from "@/app/actions/reports";

export const metadata = { title: "Reports — Compliance Lab" };

const STATUS_TONE: Record<IssueStatus, "neutral" | "ok" | "warn" | "info"> = { draft: "warn", reviewed: "info", issued: "ok", superseded: "neutral" };

function StatusPill({ status }: { status: string }) {
  return <Pill tone={STATUS_TONE[status as IssueStatus] ?? "neutral"}>{ISSUE_STATUS_LABELS[status as IssueStatus] ?? status}</Pill>;
}

const exportHref = (ws: string, p: Product, subject: number, format: string, version?: number) => `/api/export/report/${p.id}?ws=${ws}&subject=${subject}&format=${format}${version ? `&version=${version}` : ""}`;

/**
 * Every report product of this workspace (lib/reports/catalogue.ts), by
 * organisation and system: download a working copy, or prepare, review and
 * issue numbered versions. ?product=&subject= opens one product's versions.
 */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ ws?: string; product?: string; subject?: string }> }) {
  const sp = await searchParams;
  const ws = await pageWorkspace(sp.ws);
  const db = ws.db;
  const href = (h: string) => wsHref(h, ws.key);
  const orgs = c.listOrganizations(db);
  const matter = ws.kind === "matter";
  const selected = sp.product ? getProduct(sp.product) : undefined;
  const subjectId = Number(sp.subject);
  const selectedName = selected && Number.isInteger(subjectId) ? subjectName(db, selected.subject, subjectId) : null;
  const latest = (p: Product, id: number): IssueRow | undefined => listIssues(db, p.id, id).at(-1);
  const today = new Date().toISOString().slice(0, 10);

  const row = (p: Product, id: number, name: string) => {
    const last = latest(p, id);
    return (
      <tr key={`${p.id}-${id}`} data-testid={`product-${p.id}-${id}`}>
        <td>
          <div className="font-medium">{p.title}</div>
          <div className="text-xs text-muted">{p.audience}</div>
        </td>
        <td className="text-sm">{name}</td>
        <td className="text-xs">{last ? <>v{last.version} <StatusPill status={last.status} /></> : <span className="text-muted">no version yet</span>}</td>
        <td className="text-xs whitespace-nowrap">
          {p.formats.map((f, i) => (
            <span key={f}>
              {i ? " · " : ""}
              <a className="link" href={exportHref(ws.key, p, id, f)} data-testid={`working-${p.id}-${id}-${f}`}>{FORMAT_LABELS[f]}</a>
            </span>
          ))}
        </td>
        <td className="text-xs">
          <Link className="link" href={href(`/compliance/reports?product=${p.id}&subject=${id}`)} data-testid={`manage-${p.id}-${id}`}>Versions</Link>
        </td>
      </tr>
    );
  };

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance")} className="link">Compliance Lab</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title="Reports"
        subtitle={
          matter
            ? "The deliverables of this matter. Download a working copy built from the records as they stand, or prepare a numbered version, have it reviewed by a named reviewer and issue it; each version is kept in this matter's file exactly as prepared. Every product is a draft for review by counsel, never a certification or a statement of compliance."
            : "The deliverables the Lab produces, on the fictional study records. Preparing, reviewing and issuing versions here is practice; every product keeps the teaching framing."
        }
      />

      {selected && selectedName !== null ? (
        <IssuePanel ws={ws.key} readOnly={ws.readOnly} product={selected} subjectId={subjectId} name={selectedName} issues={listIssues(db, selected.id, subjectId)} preparedBy={matter ? ws.info.preparedBy : auditActor(db)} today={today} back={href("/compliance/reports")} />
      ) : sp.product ? (
        <p className="mb-6 text-sm text-bad">Unknown product or subject.</p>
      ) : null}

      <Section title="Products">
        <div className="table-wrap overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table" data-testid="product-catalogue">
            <thead>
              <tr>
                <th>Product</th>
                <th>About</th>
                <th>Formats</th>
                <th>Contents</th>
              </tr>
            </thead>
            <tbody>
              {PRODUCTS.map((p) => (
                <tr key={p.id}>
                  <td className="font-medium">{p.title}</td>
                  <td className="text-xs">{p.subject === "system" ? "one system" : "one organisation"}</td>
                  <td className="text-xs">{p.formats.map((f) => FORMAT_LABELS[f]).join(", ")}</td>
                  <td className="text-xs text-muted">{p.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {orgs.length === 0 ? <p className="text-sm text-muted">No organisations in this workspace yet.</p> : null}
      {orgs.map((o) => {
        const systems = c.listSystems(db, o.id);
        return (
          <Section key={o.id} title={o.name}>
            <div className="table-wrap overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
              <table className="table" data-testid={`reports-org-${o.id}`}>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Subject</th>
                    <th>Latest version</th>
                    <th>Working copy</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {(PRODUCTS as readonly Product[]).filter((p) => p.subject === "organization").map((p) => row(p, o.id, o.name))}
                  {systems.flatMap((x) => (PRODUCTS as readonly Product[]).filter((p) => p.subject === "system").map((p) => row(p, x.id, x.name)))}
                </tbody>
              </table>
            </div>
          </Section>
        );
      })}
      {matter && ws.info.confidentiality === "heightened" ? (
        <p className="text-xs text-muted">Heightened confidentiality: download file names carry the matter slug and record numbers, never the client&apos;s, the organisation&apos;s or a system&apos;s name.</p>
      ) : null}
    </div>
  );
}

function IssuePanel({ ws, readOnly, product, subjectId, name, issues, preparedBy, today, back }: { ws: string; readOnly: boolean; product: Product; subjectId: number; name: string; issues: IssueRow[]; preparedBy: string; today: string; back: string }) {
  const latest = issues.at(-1);
  const next = (latest?.version ?? 0) + 1;
  return (
    <Section title={`${product.title} — ${name}`} id="issue" actions={<Link className="link text-sm" href={back}>All reports</Link>}>
      <p className="mb-3 text-sm text-muted">{product.description} For: {product.audience}.</p>
      <p className="mb-3 text-xs text-muted">{REVIEW_MEANING} Reviewing and issuing rebuild the document and are refused if the records changed after the draft was prepared.</p>
      {issues.length ? (
        <div className="table-wrap mb-4 overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table" data-testid="issue-history">
            <thead>
              <tr>
                <th>Version</th>
                <th>Status</th>
                <th>Prepared</th>
                <th>Reviewed</th>
                <th>Issued</th>
                <th>Changes since the previous issue</th>
                <th>Download</th>
              </tr>
            </thead>
            <tbody>
              {issues.map((r) => (
                <tr key={r.id} data-testid={`issue-v${r.version}`}>
                  <td>v{r.version}</td>
                  <td><StatusPill status={r.status} /></td>
                  <td className="text-xs">{r.preparedBy} · as at {r.preparedOn}{r.notes.trim() ? <div className="mt-1 whitespace-pre-wrap text-muted">{r.notes}</div> : null}</td>
                  <td className="text-xs">{r.reviewedBy.trim() ? `${r.reviewedBy} · ${r.reviewedOn ?? ""}` : <span className="text-muted">not reviewed</span>}</td>
                  <td className="text-xs">{r.issuedOn ?? <span className="text-muted">not issued</span>}</td>
                  <td className="max-w-md text-xs whitespace-pre-wrap">{r.changeSummary}</td>
                  <td className="text-xs whitespace-nowrap">
                    {product.formats.map((f, i) => (
                      <span key={f}>
                        {i ? " · " : ""}
                        <a className="link" href={exportHref(ws, product, subjectId, f, r.version)} data-testid={`download-v${r.version}-${f}`}>{FORMAT_LABELS[f]}</a>
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted">No version prepared yet.</p>
      )}
      {readOnly ? (
        <p className="text-sm text-muted">This matter is closed (read-only). Reopen it on the Matters page to prepare or issue versions.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <ActionForm action={prepareDraftAction} className="card space-y-2">
            <input type="hidden" name="ws" value={ws} />
            <input type="hidden" name="product" value={product.id} />
            <input type="hidden" name="subjectId" value={subjectId} />
            <div className="font-semibold">Prepare draft v{next}</div>
            <label className="label" htmlFor="preparedBy">Prepared by</label>
            <input id="preparedBy" name="preparedBy" className="input" defaultValue={preparedBy} required />
            <label className="label" htmlFor="draft-notes">Notes (optional)</label>
            <textarea id="draft-notes" name="notes" className="input" rows={2} />
            <SubmitButton primary={false}>Prepare draft v{next}</SubmitButton>
          </ActionForm>
          {/* The review and issue forms stay mounted whatever the status, so the result message of the last step stays visible after the page refreshes. */}
          <ActionForm action={reviewVersionAction} className="card space-y-2">
            <input type="hidden" name="ws" value={ws} />
            {latest?.status === "draft" ? (
              <>
                <input type="hidden" name="id" value={latest.id} />
                <div className="font-semibold">Mark v{latest.version} reviewed</div>
                <label className="label" htmlFor="reviewedBy">Reviewer</label>
                <input id="reviewedBy" name="reviewedBy" className="input" />
                <label className="label" htmlFor="reviewedOn">Review date</label>
                <input id="reviewedOn" name="reviewedOn" type="date" className="input" defaultValue={today} />
                <label className="label" htmlFor="review-notes">Review notes (optional)</label>
                <textarea id="review-notes" name="notes" className="input" rows={2} />
                <SubmitButton primary={false}>Mark v{latest.version} reviewed</SubmitButton>
              </>
            ) : (
              <>
                <div className="font-semibold">Review</div>
                <p className="text-xs text-muted">No draft is waiting for review.</p>
              </>
            )}
          </ActionForm>
          <ActionForm action={issueVersionAction} className="card space-y-2">
            <input type="hidden" name="ws" value={ws} />
            {latest?.status === "reviewed" ? (
              <>
                <input type="hidden" name="id" value={latest.id} />
                <div className="font-semibold">Issue v{latest.version}</div>
                <p className="text-xs text-muted">Reviewed by {latest.reviewedBy} on {latest.reviewedOn}. Issuing supersedes the previously issued version; this version is then kept exactly as issued.</p>
                <SubmitButton>Issue v{latest.version}</SubmitButton>
              </>
            ) : (
              <>
                <div className="font-semibold">Issue</div>
                <p className="text-xs text-muted">No reviewed version is waiting to be issued.</p>
              </>
            )}
          </ActionForm>
        </div>
      )}
    </Section>
  );
}
