import Link from "next/link";
import { PageHeader } from "@/components/layout/PageHeader";
import { IntakeForm } from "@/components/matters/IntakeForm";

export const metadata = { title: "New client matter" };

export default function NewMatterPage() {
  return (
    <div className="max-w-5xl">
      <PageHeader
        eyebrow={<Link href="/matters" className="link">Client matters</Link>}
        title="Open a client matter (startup intake)"
        subtitle="A short questionnaire. It creates the matter's own database file and pre-fills the organisation, the AI-system inventory and a first screening per system from your answers. Anything you leave as 'not yet known' stays an outstanding question; every pre-filled answer must be confirmed."
      />
      <IntakeForm />
    </div>
  );
}
