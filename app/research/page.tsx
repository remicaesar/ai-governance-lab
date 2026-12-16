import Link from "next/link";
import { getDb } from "@/lib/db";
import { listProjects, RESEARCH_THEMES } from "@/lib/services/research";
import { RESEARCH_STAGE_LABELS, type ResearchStage } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { createProjectAction } from "@/app/actions/research";

export const metadata = { title: "Research Studio" };

export default function ResearchPage() {
  const projects = listProjects(getDb());
  return (
    <div>
      <PageHeader title="Research Studio" subtitle="Research projects follow one template: question → scope → sources → literature review → argument → methodology → outline → draft → review → final output. The studio stores your work; it does not generate findings or citations." />
      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Your projects">
          {projects.length === 0 ? (
            <EmptyState title="No research projects yet">
              Start a project from the template to structure a question, scope, literature review, argument, and drafts.
            </EmptyState>
          ) : (
            <ul className="space-y-2">
              {projects.map((p) => (
                <li key={p.id} className="card">
                  <Link className="link font-semibold" href={`/research/${p.id}`}>{p.title}</Link>
                  <div className="text-xs text-muted">{p.theme || "No theme"} · stage: {RESEARCH_STAGE_LABELS[p.stage as ResearchStage] ?? p.stage} · updated {p.updatedAt.slice(0, 10)}</div>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Start a project from the template">
          <ActionForm action={createProjectAction} className="card space-y-2">
            <label className="label" htmlFor="title">Working title</label>
            <input id="title" name="title" className="input" required />
            <label className="label" htmlFor="theme">Theme</label>
            <select id="theme" name="theme" className="input">
              {RESEARCH_THEMES.map((t) => <option key={t}>{t}</option>)}
              <option value="">Other / none</option>
            </select>
            <SubmitButton>Create project</SubmitButton>
          </ActionForm>
          <div className="card mt-4">
            <h3 className="h3 mb-2">Suggested themes</h3>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">{RESEARCH_THEMES.map((t) => <li key={t}>{t}</li>)}</ol>
          </div>
        </Section>
      </div>
    </div>
  );
}
