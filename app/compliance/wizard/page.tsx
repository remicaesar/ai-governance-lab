import Link from "next/link";
import { getDb } from "@/lib/db";
import { latestClassification, listSystems } from "@/lib/services/compliance";
import { PageHeader } from "@/components/layout/PageHeader";
import { ScreeningWizard } from "@/components/compliance/ScreeningWizard";

export const metadata = { title: "AI Risk Assessment Wizard" };

export default async function WizardPage({ searchParams }: { searchParams: Promise<{ system?: string }> }) {
  const { system } = await searchParams;
  const db = getDb();
  const systems = listSystems(db);
  const selected = system ? Number(system) : undefined;
  const prev = selected ? latestClassification(db, selected) : null;
  return (
    <div>
      <PageHeader
        eyebrow={<Link href="/compliance" className="link">Compliance Lab</Link>}
        title="AI Risk Assessment Wizard (EU AI Act screening)"
        subtitle="A structured screening against Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744, checked on 2026-11-01. 'Not known' is always a valid answer and becomes an outstanding factual question. The result is an indication for legal review, not a classification."
      />
      {systems.length === 0 ? (
        <p className="text-sm">
          Register a system first: <Link className="link" href="/compliance/systems/new">register AI system</Link>.
        </p>
      ) : (
        <ScreeningWizard systems={systems.map((s) => ({ id: s.id, name: s.name }))} initialSystemId={selected} initialAnswers={prev?.answers} />
      )}
    </div>
  );
}
