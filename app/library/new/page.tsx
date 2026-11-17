import Link from "next/link";
import { JURISDICTIONS, JURISDICTION_LABELS, SOURCE_TYPES, SOURCE_TYPE_LABELS } from "@/lib/models/taxonomy";
import { PageHeader } from "@/components/layout/PageHeader";
import { ActionForm } from "@/components/ui/ActionForm";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { createSourceAction } from "@/app/actions/library";

export const metadata = { title: "Add source" };

export default function NewSourcePage() {
  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow={<Link href="/library" className="link">Library</Link>} title="Add a source record" subtitle="New records always start as UNVERIFIED. Verify against an authoritative copy from the record page afterwards." />
      <ActionForm action={createSourceAction} className="grid gap-3 md:grid-cols-2">
        <F name="id" label="Identifier (slug)" placeholder="e.g. edpb-guidelines-2025-x" required />
        <F name="title" label="Title" required />
        <F name="authority" label="Issuing authority or author" required />
        <div>
          <label className="label" htmlFor="jurisdiction">Jurisdiction</label>
          <select id="jurisdiction" name="jurisdiction" className="input">
            {JURISDICTIONS.map((j) => <option key={j} value={j}>{JURISDICTION_LABELS[j]}</option>)}
          </select>
        </div>
        <F name="subJurisdiction" label="Sub-jurisdiction (optional, e.g. US-CO)" />
        <div>
          <label className="label" htmlFor="sourceType">Source type</label>
          <select id="sourceType" name="sourceType" className="input">
            {SOURCE_TYPES.map((t) => <option key={t} value={t}>{SOURCE_TYPE_LABELS[t]}</option>)}
          </select>
        </div>
        <F name="legalStatus" label="Legal status" placeholder="e.g. in force; proposal; withdrawn" />
        <F name="publicationDate" label="Publication date (YYYY[-MM[-DD]])" />
        <F name="effectiveDate" label="Effective / application date" />
        <F name="url" label="Source URL (http/https)" />
        <F name="reviewIntervalMonths" label="Re-verify every (months)" placeholder="6" />
        <F name="subjects" label="Subject tags (comma-separated)" />
        <F name="provisions" label="Related provisions (comma-separated)" />
        <div className="md:col-span-2">
          <label className="label" htmlFor="notes">Notes</label>
          <textarea id="notes" name="notes" rows={4} className="input" />
        </div>
        <div className="md:col-span-2">
          <SubmitButton>Create record</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}

function F({ name, label, placeholder, required }: { name: string; label: string; placeholder?: string; required?: boolean }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} className="input" placeholder={placeholder} required={required} />
    </div>
  );
}
