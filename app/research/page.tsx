import Link from "next/link";
import { getDb } from "@/lib/db";
import { listProjects, RESEARCH_THEMES } from "@/lib/services/research";
import { RESEARCH_STAGE_LABELS, type ResearchStage } from "@/lib/models/taxonomy";
import { PageHeader, Section } from "@/components/layout/PageHeader";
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
            <p className="text-sm text-muted">No projects yet.</p>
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
          <h3 className="h3 mt-6 mb-1">Suggested themes</h3>
          <ol className="list-decimal space-y-0.5 pl-5 text-sm">{RESEARCH_THEMES.map((t) => <li key={t}>{t}</li>)}</ol>
        </Section>
      </div>
    </div>
  );
}
