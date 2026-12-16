import Link from "next/link";
import { getDb } from "@/lib/db";
import { listWrittenWork } from "@/lib/services/progress";
import { listProjects } from "@/lib/services/research";
import { listSystems } from "@/lib/services/compliance";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pill } from "@/components/ui/Badges";

export const metadata = { title: "Portfolio" };

export default function PortfolioPage() {
  const db = getDb();
  const work = listWrittenWork(db);
  const projects = listProjects(db);
  const systems = listSystems(db);
  return (
    <div>
      <PageHeader title="Portfolio and completed work" subtitle="All written work, research outputs and draft compliance reports, with Markdown export. Items you flag appear in the portfolio selection." />
      <Section title="Written work">
        {work.length === 0 ? (
          <EmptyState title="No written work saved yet">
            Written answers from Academy lessons and Compliance Lab case exercises appear here with Markdown export.
          </EmptyState>
        ) : (
          <div className="table-wrap overflow-x-auto rounded-xl border border-transparent bg-surface px-2 dark:border-line">
          <table className="table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Type</th>
                <th>Words</th>
                <th>Last saved</th>
                <th>Assessment</th>
                <th>Export</th>
              </tr>
            </thead>
            <tbody>
              {work.map((w) => (
                <tr key={w.id}>
                  <td>
                    <Link className="link" href={`/portfolio/${w.id}`}>
                      {w.title}
                    </Link>{" "}
                    {w.inPortfolio ? <Pill tone="info">Portfolio</Pill> : null}
                  </td>
                  <td>{w.kind}</td>
                  <td className="tabular-nums">{w.wordCount}</td>
                  <td className="whitespace-nowrap text-xs">{w.updatedAt.slice(0, 16).replace("T", " ")}</td>
                  <td className="text-xs">{w.feedbackSource === "none" ? "not assessed" : w.feedbackSource === "manual" ? "manual feedback" : "self-assessed"}</td>
                  <td>
                    <a className="link text-sm" href={`/api/export/written/${w.id}`}>
                      .md
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
        {work.length ? (
          <p className="mt-2 text-sm">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download from a route handler, not a page */}
            <a className="link" href="/api/export/written">
              Export all written work as one Markdown file
            </a>
          </p>
        ) : null}
      </Section>
      <Section title="Research outputs">
        {projects.length === 0 ? (
          <EmptyState title="No research projects yet">
            Projects started in the Research Studio appear here as they move from question to final draft.
          </EmptyState>
        ) : (
          <ul className="panel divide-y divide-rule text-sm">
            {projects.map((p) => (
              <li key={p.id} className="flex justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <Link className="link" href={`/research/${p.id}`}>
                  {p.title}
                </Link>
                <span className="text-xs">
                  stage: {p.stage} ·{" "}
                  <a className="link" href={`/api/export/research/${p.id}`}>
                    .md
                  </a>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Draft compliance reports">
        {systems.length === 0 ? (
          <EmptyState title="No AI systems registered yet">
            AI systems registered in the Compliance Lab appear here with Markdown audit report export.
          </EmptyState>
        ) : (
          <ul className="panel divide-y divide-rule text-sm">
            {systems.map((s) => (
              <li key={s.id} className="flex justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <Link className="link" href={`/compliance/systems/${s.id}?tab=report`}>
                  {s.name}
                </Link>
                <a className="link shrink-0 text-xs" href={`/api/export/audit/${s.id}`}>
                  draft audit report .md
                </a>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
