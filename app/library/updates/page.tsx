import Link from "next/link";
import { getDb } from "@/lib/db";
import { pendingReferenceUpdates, referenceDataStatus } from "@/lib/services/reference-data";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { ChangeTable } from "@/components/library/ChangeTable";
import { decideReferenceUpdateAction } from "@/app/actions/library";

export const metadata = { title: "Reference updates" };

const ENTITY_LABELS = { source: "Library source", development: "Regulatory development", comparison: "Comparison entry" } as const;

export default function ReferenceUpdatesPage() {
  const db = getDb();
  const status = referenceDataStatus(db);
  const pending = pendingReferenceUpdates(db);
  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow={<Link href="/library" className="link">Library</Link>}
        title="Reference updates"
        subtitle={`Reference data shipped with the app: version ${status.current}; applied to this database: ${status.applied ?? "none yet"}. Updates to records nobody edited here are applied automatically on start and recorded in each record's history. Records you edited are never overwritten: their newer reference versions wait here for your decision.`}
      />
      {pending.length === 0 ? (
        <p className="notice" data-testid="no-reference-updates">No reference update is waiting for a decision.</p>
      ) : (
        <div className="space-y-6" data-testid="reference-updates">
          {pending.map((p) => (
            <Section key={`${p.entity}:${p.key}`} title={`${ENTITY_LABELS[p.entity]}: ${p.label}`}>
              <p className="mb-2 text-xs text-muted">
                {p.entity === "source" ? <Link className="link" href={`/library/${p.key}`}>{p.key}</Link> : p.key} · reference rev {p.toRev}; this database holds {p.fromRev === 0 ? "a version edited before revisions were tracked" : `rev ${p.fromRev} with local edits`}.
              </p>
              <ChangeTable changes={p.changes} fromLabel="This database" toLabel={`Reference rev ${p.toRev}`} />
              <div className="mt-2 flex flex-wrap gap-2">
                <ActionForm action={decideReferenceUpdateAction}>
                  <input type="hidden" name="entity" value={p.entity} />
                  <input type="hidden" name="key" value={p.key} />
                  <input type="hidden" name="decision" value="accept" />
                  <SubmitButton>Accept the reference version</SubmitButton>
                </ActionForm>
                <ActionForm action={decideReferenceUpdateAction}>
                  <input type="hidden" name="entity" value={p.entity} />
                  <input type="hidden" name="key" value={p.key} />
                  <input type="hidden" name="decision" value="keep" />
                  <SubmitButton primary={false}>Keep my version</SubmitButton>
                </ActionForm>
              </div>
            </Section>
          ))}
        </div>
      )}
    </div>
  );
}
