"use client";

import { useActionState, useState } from "react";
import { createMatterAction } from "@/app/actions/matters";
import type { ActionResult } from "@/app/actions/util";
import { BUILT_BY, DECISION_AREAS, USER_TYPES } from "@/lib/intake-options";
import { slugify } from "@/lib/slug";

const YNU = [
  ["unknown", "Not yet known"],
  ["yes", "Yes"],
  ["no", "No"],
] as const;

function Ynu({ name, label }: { name: string; label: string }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <select id={name} name={name} className="input" defaultValue="unknown">
        {YNU.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

function Options({ name, label, options }: { name: string; label: string; options: Record<string, string> }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <select id={name} name={name} className="input" defaultValue="unknown">
        {Object.entries(options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

/**
 * Startup intake: opens a client matter and pre-fills the organisation, the
 * inventory and a first screening per system. Unanswered items stay "not
 * yet known" and appear as outstanding questions in the matter.
 */
export function IntakeForm() {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(createMatterAction, null);
  const [count, setCount] = useState(1);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  return (
    <form action={action} className="space-y-8">
      <fieldset className="grid gap-3 md:grid-cols-2">
        <legend className="h2 mb-2">1. Matter</legend>
        <div>
          <label className="label" htmlFor="matterName">Matter name</label>
          <input id="matterName" name="matterName" className="input" required value={name} onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} />
        </div>
        <div>
          <label className="label" htmlFor="slug">Matter slug (file and folder name; lowercase, digits, hyphens)</label>
          <input id="slug" name="slug" className="input font-mono" required pattern="[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?" value={slug} onChange={(e) => { setSlug(e.target.value); setSlugTouched(true); }} />
        </div>
        <div>
          <label className="label" htmlFor="confidentiality">Confidentiality</label>
          <select id="confidentiality" name="confidentiality" className="input" defaultValue="standard">
            <option value="standard">Standard</option>
            <option value="heightened">Heightened</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="preparedBy">Prepared by (printed on reports)</label>
          <input id="preparedBy" name="preparedBy" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="pluginMatterSlug">Plugin matter workspace slug (defaults to the matter slug)</label>
          <input id="pluginMatterSlug" name="pluginMatterSlug" className="input font-mono" placeholder={slug} />
        </div>
        <div className="md:col-span-2">
          <label className="label" htmlFor="matterDescription">What the engagement covers</label>
          <textarea id="matterDescription" name="matterDescription" rows={2} className="input" />
        </div>
      </fieldset>

      <fieldset className="grid gap-3 md:grid-cols-2">
        <legend className="h2 mb-2">2. Organisation</legend>
        <div>
          <label className="label" htmlFor="orgName">Organisation name</label>
          <input id="orgName" name="orgName" className="input" required />
        </div>
        <div>
          <label className="label" htmlFor="orgType">Organisation type</label>
          <select id="orgType" name="orgType" className="input" defaultValue="real_client">
            <option value="real_client">Real client</option>
            <option value="own_company">Own company</option>
            <option value="fictional">Fictional (practice)</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="orgJurisdiction">Where it is established</label>
          <input id="orgJurisdiction" name="orgJurisdiction" className="input" placeholder="e.g. US-DE, NL, TR" />
        </div>
        <div>
          <label className="label" htmlFor="orgSector">Sector</label>
          <input id="orgSector" name="orgSector" className="input" />
        </div>
        <div className="md:col-span-2">
          <label className="label" htmlFor="orgDescription">What the company does</label>
          <textarea id="orgDescription" name="orgDescription" rows={2} className="input" />
        </div>
      </fieldset>

      <fieldset className="grid gap-3 md:grid-cols-3">
        <legend className="h2 mb-2">3. Markets</legend>
        <Ynu name="establishedInEu" label="Established (or with an office) in the EU?" />
        <Ynu name="euUsers" label="Users or customers in the EU?" />
        <Ynu name="usUsers" label="Users or customers in the US?" />
      </fieldset>

      <div className="space-y-4">
        <h2 className="h2">4. AI systems</h2>
        {Array.from({ length: count }, (_, i) => (
          <fieldset key={i} className="card grid gap-3 md:grid-cols-3" data-testid={`intake-system-${i}`}>
            <legend className="h3">System {i + 1}</legend>
            <div>
              <label className="label" htmlFor={`sys-${i}-name`}>Name</label>
              <input id={`sys-${i}-name`} name={`sys-${i}-name`} className="input" required={i === 0} />
            </div>
            <div className="md:col-span-2">
              <label className="label" htmlFor={`sys-${i}-purpose`}>What it does</label>
              <input id={`sys-${i}-purpose`} name={`sys-${i}-purpose`} className="input" />
            </div>
            <Options name={`sys-${i}-builtBy`} label="Who built it" options={BUILT_BY} />
            <div>
              <label className="label" htmlFor={`sys-${i}-foundationModel`}>Foundation model it runs on, if any</label>
              <input id={`sys-${i}-foundationModel`} name={`sys-${i}-foundationModel`} className="input" />
            </div>
            <Ynu name={`sys-${i}-offeredUnderOwnName`} label="Offered under the company's own name?" />
            <Options name={`sys-${i}-users`} label="Who uses it" options={USER_TYPES} />
            <Ynu name={`sys-${i}-personalData`} label="Processes personal data?" />
            <Ynu name={`sys-${i}-chatbot`} label="Talks directly with people (chat, voice)?" />
            <Ynu name={`sys-${i}-generatesContent`} label="Generates text, images, audio or video?" />
            <Options name={`sys-${i}-decisions`} label="Decisions it makes or shapes about people" options={Object.fromEntries(Object.entries(DECISION_AREAS).map(([k, v]) => [k, v.label]))} />
            <Ynu name={`sys-${i}-takesActions`} label="Takes actions on its own (sends, books, pays)?" />
            <Ynu name={`sys-${i}-payments`} label="Initiates or approves payments?" />
            <div className="md:col-span-3">
              <label className="label" htmlFor={`sys-${i}-actions`}>Actions it can take (tools, limits)</label>
              <input id={`sys-${i}-actions`} name={`sys-${i}-actions`} className="input" />
            </div>
          </fieldset>
        ))}
        {count < 20 ? (
          <button type="button" className="btn" onClick={() => setCount(count + 1)}>
            Add another system
          </button>
        ) : null}
      </div>

      <div className="space-y-2">
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? "Creating…" : "Create matter"}
        </button>
        <p className="text-xs text-muted">Creates a new database file for this matter only. Nothing is sent anywhere; nothing is added to the study workspace.</p>
        {state && !state.ok ? <p role="status" className="text-sm text-bad">{state.message}</p> : null}
      </div>
    </form>
  );
}
