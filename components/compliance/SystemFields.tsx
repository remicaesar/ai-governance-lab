import { AUTONOMY_LABELS, AUTONOMY_LEVELS, EU_NEXUS_LABELS, EU_NEXUS_VALUES } from "@/lib/services/compliance";

type Org = { id: number; name: string };
type Sys = Partial<Record<string, unknown>>;

const TEXT: [string, string, number][] = [
  ["businessPurpose", "Business purpose", 3],
  ["modelType", "Model type", 2],
  ["provider", "Provider (who develops / supplies it)", 2],
  ["intendedUsers", "Intended users", 2],
  ["dataCategories", "Data categories", 2],
  ["deploymentContext", "Deployment context", 2],
  ["decisionRole", "Decision-making role", 2],
  ["humanOversight", "Human oversight", 2],
  ["euNexusBasis", "EU nexus — facts it depends on (users' location, targeting, establishment, where outputs are used)", 2],
  ["documentation", "Relevant documentation", 2],
];

const AGENTIC: [string, string][] = [
  ["toolsAndActions", "Tools and actions it can take, with their risk"],
  ["reversibility", "Reversibility of those actions"],
  ["approvalGates", "Approval gates (what needs a person's approval)"],
  ["killSwitch", "Kill switch / how it is suspended"],
  ["subProcessors", "Sub-processors and vendors"],
  ["dataRetention", "Data retention"],
];

const val = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function SystemFields({ orgs, value = {} }: { orgs: Org[]; value?: Sys }) {
  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="label" htmlFor="organizationId">Organisation</label>
          <select id="organizationId" name="organizationId" className="input" defaultValue={val(value.organizationId ?? orgs[0]?.id)}>
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="name">System name</label>
          <input id="name" name="name" className="input" defaultValue={val(value.name)} required />
        </div>
        <div>
          <label className="label" htmlFor="jurisdiction">Jurisdiction(s)</label>
          <input id="jurisdiction" name="jurisdiction" className="input" defaultValue={val(value.jurisdiction)} required />
        </div>
        <div>
          <label className="label" htmlFor="euNexus">EU nexus</label>
          <select id="euNexus" name="euNexus" className="input" defaultValue={val(value.euNexus) || "unknown"}>
            {EU_NEXUS_VALUES.map((v) => <option key={v} value={v}>{EU_NEXUS_LABELS[v]}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="lifecycleStage">Lifecycle stage</label>
          <select id="lifecycleStage" name="lifecycleStage" className="input" defaultValue={val(value.lifecycleStage) || "planned"}>
            {["planned", "in_development", "in_production", "deprecated"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="responsibleOwner">Responsible owner</label>
          <input id="responsibleOwner" name="responsibleOwner" className="input" defaultValue={val(value.responsibleOwner)} />
        </div>
        {TEXT.map(([k, label, rows]) => (
          <div key={k} className={rows > 2 ? "md:col-span-2" : ""}>
            <label className="label" htmlFor={k}>{label}</label>
            <textarea id={k} name={k} rows={rows} className="input" defaultValue={val(value[k])} required={k === "businessPurpose"} />
          </div>
        ))}
      </div>
      <fieldset className="grid gap-3 md:grid-cols-2">
        <legend className="h3 mb-2">Agentic behaviour (leave empty for systems that take no actions)</legend>
        <div className="md:col-span-2">
          <label className="label" htmlFor="autonomyLevel">Autonomy level</label>
          <select id="autonomyLevel" name="autonomyLevel" className="input" defaultValue={val(value.autonomyLevel)}>
            <option value="">Not recorded</option>
            {AUTONOMY_LEVELS.map((v) => <option key={v} value={v}>{AUTONOMY_LABELS[v]}</option>)}
          </select>
        </div>
        {AGENTIC.map(([k, label]) => (
          <div key={k}>
            <label className="label" htmlFor={k}>{label}</label>
            <textarea id={k} name={k} rows={2} className="input" defaultValue={val(value[k])} />
          </div>
        ))}
      </fieldset>
    </div>
  );
}
