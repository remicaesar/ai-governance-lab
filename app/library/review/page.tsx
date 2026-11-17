import Link from "next/link";
import { getDb } from "@/lib/db";
import { listSources } from "@/lib/services/library";
import { latestRun, listReviewItems } from "@/lib/services/source-checks";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { ReviewItems } from "@/components/library/Freshness";

export const metadata = { title: "Source review queue" };

export default function ReviewQueuePage() {
  const db = getDb();
  const titles = new Map(listSources(db).map((r) => [r.id, r.title]));
  const open = listReviewItems(db, { status: "open" });
  const resolved = listReviewItems(db, { status: "resolved" }).slice(0, 50);
  const run = latestRun(db);
  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow={<Link href="/library" className="link">Library</Link>}
        title="Source review queue"
        subtitle={
          <>
            Items raised by the source refresh (<code>npm run sources:refresh</code>): text or a verified provision that changed, and checks that keep failing. Open the source, compare the text, then record a verification (which may change the status) or resolve the item with a reason. Nothing here changes a status by itself.{" "}
            {run ? `Last refresh in this database: ${run.checkedAt.slice(0, 16).replace("T", " ")} (${Object.entries(run.counts).map(([k, v]) => `${v} ${k}`).join(", ")}).` : "No refresh has run in this database yet."}
          </>
        }
      />
      <Section title={`Open (${open.length})`}>
        <ReviewItems items={open} titles={titles} showSource />
      </Section>
      <Section title={`Recently resolved (${resolved.length})`}>
        <ReviewItems items={resolved} titles={titles} showSource readOnly />
      </Section>
    </div>
  );
}
