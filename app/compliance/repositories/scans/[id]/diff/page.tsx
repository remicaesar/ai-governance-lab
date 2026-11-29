import Link from "next/link";
import { notFound } from "next/navigation";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import * as ra from "@/lib/services/repo-assessment";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { ScanDiffView } from "@/components/compliance/RepoChanges";

export const metadata = { title: "Compare scans — Compliance Lab" };

/**
 * Repository assessment (M11.2): a scan compared with the previous completed
 * scan of the same repository, or with `?base=<scan id>` (an earlier
 * completed scan of the same repository). Read-only: comparing writes nothing.
 */
export default async function ScanDiffPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ws?: string; base?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ws = await pageWorkspace(sp.ws);
  const db = ws.db;
  const href = (h: string) => wsHref(h, ws.key);
  const scan = ra.getScan(db, Number(id));
  if (!scan) notFound();
  const conn = ra.getConnection(db, scan.connectionId, { includeRemoved: true })!;
  let diff: ra.ScanDiff | null = null;
  let error = "";
  try {
    diff = sp.base ? ra.compareScans(db, Number(sp.base), scan.id) : ra.compareWithPrevious(db, scan.id);
  } catch (e) {
    error = e instanceof Error ? e.message : "These scans cannot be compared.";
  }

  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={href("/compliance")} className="link">Compliance Lab</Link> · <Link href={href("/compliance/repositories")} className="link">Repositories</Link> ·{" "}
            <Link href={href(`/compliance/repositories/connections/${conn.id}`)} className="link">{conn.label}</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title={diff ? `Scan #${diff.base.id} → scan #${diff.head.id} — ${conn.label}` : `Scan #${scan.id} — ${conn.label}`}
        subtitle="What changed between two scans of this repository, grouped by governance significance. Findings are matched by detector, subject and file (not line), so a moved line is a change, not a new finding. Reviews were carried forward only to unchanged findings; added and changed findings need a review. Nothing here changes a review or the inventory."
      />
      <Section title="Changes">
        {error ? <p className="notice-warn text-sm">{error}</p> : null}
        {!diff && !error ? <p className="text-sm text-muted" data-testid="diff-none">There is no earlier completed scan of this repository to compare with.</p> : null}
        {diff ? <ScanDiffView diff={diff} href={href} /> : null}
        <p className="mt-4 text-sm">
          <Link className="link" href={href(`/compliance/repositories/scans/${scan.id}`)}>Open scan #{scan.id} to review its findings</Link>
        </p>
      </Section>
    </div>
  );
}
