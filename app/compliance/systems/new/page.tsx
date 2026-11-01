import Link from "next/link";
import { resolveWorkspace, wsHref } from "@/lib/db/workspace";
import { listOrganizations } from "@/lib/services/compliance";
import { PageHeader } from "@/components/layout/PageHeader";
import { WorkspaceTag } from "@/components/layout/WorkspaceBanner";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { SystemFields } from "@/components/compliance/SystemFields";
import { createSystemAction } from "@/app/actions/compliance";

export const metadata = { title: "Register AI system" };

export default async function NewSystemPage({ searchParams }: { searchParams: Promise<{ ws?: string }> }) {
  const ws = await resolveWorkspace((await searchParams).ws);
  const orgs = listOrganizations(ws.db);
  return (
    <div className="max-w-4xl">
      <PageHeader
        eyebrow={
          <>
            <Link href={wsHref("/compliance", ws.key)} className="link">Compliance Lab</Link> · <WorkspaceTag ws={ws} />
          </>
        }
        title="Register an AI system"
        subtitle={ws.kind === "matter" ? "Inventory record in this matter's own database file." : "Inventory record for a fictional organisation's system."}
      />
      {orgs.length === 0 ? (
        <p className="text-sm">
          Add an organisation first on the <Link className="link" href={wsHref("/compliance", ws.key)}>Compliance Lab</Link> page.
        </p>
      ) : ws.readOnly ? (
        <p className="text-sm">This matter is closed. Reopen it on the <Link className="link" href="/matters">Matters</Link> page to add systems.</p>
      ) : (
        <ActionForm action={createSystemAction} className="space-y-4">
          <input type="hidden" name="ws" value={ws.key} />
          <SystemFields orgs={orgs} />
          <SubmitButton>Register system</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
