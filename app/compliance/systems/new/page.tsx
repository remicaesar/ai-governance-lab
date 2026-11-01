import Link from "next/link";
import { getDb } from "@/lib/db";
import { listOrganizations } from "@/lib/services/compliance";
import { PageHeader } from "@/components/layout/PageHeader";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { SystemFields } from "@/components/compliance/SystemFields";
import { createSystemAction } from "@/app/actions/compliance";

export const metadata = { title: "Register AI system" };

export default function NewSystemPage() {
  const orgs = listOrganizations(getDb());
  return (
    <div className="max-w-4xl">
      <PageHeader eyebrow={<Link href="/compliance" className="link">Compliance Lab</Link>} title="Register an AI system" subtitle="Inventory record for a fictional organisation's system." />
      <ActionForm action={createSystemAction} className="space-y-4">
        <SystemFields orgs={orgs} />
        <SubmitButton>Register system</SubmitButton>
      </ActionForm>
    </div>
  );
}
