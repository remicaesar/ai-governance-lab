import Link from "next/link";
import { getDb } from "@/lib/db";
import { listCases } from "@/lib/content/cases";
import { caseRecords } from "@/lib/services/case-packs";
import { findWrittenWork } from "@/lib/services/progress";
import { PageHeader } from "@/components/layout/PageHeader";
import { ExampleBadge } from "@/components/ui/Badges";

export const metadata = { title: "Cases — Compliance Lab" };

/** Every fictional case pack (data/case-studies/*), with its exercises and the learner's saved answers. */
export default function CasesPage() {
  const db = getDb();
  const cases = listCases();
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/compliance" className="link">Compliance Lab</Link>}
        title="Cases"
        subtitle="Fictional, worked case packs. Each has a scenario with a flawed internal analysis and missing facts, seeded Compliance Lab records with deliberate gaps, and exercises with rubrics tied to the Academy weeks. Nothing here describes a real organisation."
        actions={<ExampleBadge />}
      />
      <ul className="grid gap-6 lg:grid-cols-2" data-testid="case-list">
        {cases.map((c) => {
          const records = caseRecords(db, c.id);
          const done = c.exercises.filter((ex) => findWrittenWork(db, "case_study", c.id, ex.id)).length;
          return (
            <li key={c.id} className="card" data-testid={`case-${c.id}`}>
              <h2 className="h3">
                <Link className="link" href={`/compliance/cases/${c.id}`}>
                  {c.title}
                </Link>
              </h2>
              <p className="mt-2 text-sm">{c.summary}</p>
              <p className="mt-2 text-xs text-muted">
                Facts as of {c.asOf} · {records.systems.size} system{records.systems.size === 1 ? "" : "s"} in the study workspace · {done}/{c.exercises.length} exercise{c.exercises.length === 1 ? "" : "s"} with a saved answer
              </p>
              <ul className="mt-3 space-y-1 text-sm">
                {c.exercises.map((ex) => (
                  <li key={ex.id}>
                    <Link className="link" href={`/compliance/cases/${c.id}#${ex.id}`}>
                      Week {ex.week}: {ex.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
