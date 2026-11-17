import Link from "next/link";
import { pageWorkspace, wsHref } from "@/lib/db/workspace";
import { latestClassification, listSystems } from "@/lib/services/compliance";
import { PageHeader } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { ScreeningWizard } from "@/components/compliance/ScreeningWizard";
import { CHECKED } from "@/lib/assessment/classification";

export const metadata = { title: "AI Risk Assessment Wizard" };

export default async function WizardPage({ searchParams }: { searchParams: Promise<{ system?: string; ws?: string }> }) {
  const { system, ws: wsParam } = await searchParams;
  const ws = await pageWorkspace(wsParam);
  const systems = listSystems(ws.db);
  // Only a registered system of this workspace can be preselected; anything else starts blank.
  const selected = system && systems.some((s) => s.id === Number(system)) ? Number(system) : undefined;
  const prev = selected ? latestClassification(ws.db, selected) : null;
  return (
    <div>
      <PageHeader
        eyebrow={
          <>
            <Link href={wsHref("/compliance", ws.key)} className="link">Compliance Lab</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title="AI Risk Assessment Wizard (EU AI Act screening, US module)"
        subtitle={`A structured screening against Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744, checked on 2026-11-01, plus a US federal and state module whose references were checked against primary text on ${CHECKED} where an official copy could be obtained; findings resting on an unchecked or partly checked reference say so. 'Not known' is always a valid answer; 'Not applicable' needs a reason. The result is an indication for legal review, not a classification.`}
      />
      {systems.length === 0 ? (
        <p className="text-sm">
          Register a system first: <Link className="link" href={wsHref("/compliance/systems/new", ws.key)}>register AI system</Link>.
        </p>
      ) : ws.readOnly ? (
        <p className="text-sm">This matter is closed; reopen it on the <Link className="link" href="/matters">Matters</Link> page to record a screening.</p>
      ) : (
        <ScreeningWizard
          key={`${ws.key}:${selected ?? "none"}`}
          ws={ws.key}
          systems={systems.map((s) => ({ id: s.id, name: s.name }))}
          initialSystemId={selected}
          initialAnswers={prev?.answers}
          previous={prev ? { createdAt: prev.createdAt, analystNotes: prev.analystNotes } : null}
        />
      )}
    </div>
  );
}
