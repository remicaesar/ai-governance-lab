type Org = { id: number; name: string };
type Sys = Partial<Record<string, string | number | null>>;

const TEXT: [string, string, number][] = [
  ["businessPurpose", "Business purpose", 3],
  ["modelType", "Model type", 2],
  ["provider", "Provider (who develops / supplies it)", 2],
  ["intendedUsers", "Intended users", 2],
  ["dataCategories", "Data categories", 2],
  ["deploymentContext", "Deployment context", 2],
  ["decisionRole", "Decision-making role", 2],
  ["humanOversight", "Human oversight", 2],
  ["documentation", "Relevant documentation", 2],
];

export function SystemFields({ orgs, value = {} }: { orgs: Org[]; value?: Sys }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div>
        <label className="label" htmlFor="organizationId">Organisation</label>
        <select id="organizationId" name="organizationId" className="input" defaultValue={String(value.organizationId ?? orgs[0]?.id ?? "")}>
          {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="name">System name</label>
        <input id="name" name="name" className="input" defaultValue={String(value.name ?? "")} required />
      </div>
      <div>
        <label className="label" htmlFor="jurisdiction">Jurisdiction(s)</label>
        <input id="jurisdiction" name="jurisdiction" className="input" defaultValue={String(value.jurisdiction ?? "")} required />
      </div>
      <div>
        <label className="label" htmlFor="lifecycleStage">Lifecycle stage</label>
        <select id="lifecycleStage" name="lifecycleStage" className="input" defaultValue={String(value.lifecycleStage ?? "planned")}>
          {["planned", "in_development", "in_production", "deprecated"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="responsibleOwner">Responsible owner</label>
        <input id="responsibleOwner" name="responsibleOwner" className="input" defaultValue={String(value.responsibleOwner ?? "")} />
      </div>
      {TEXT.map(([k, label, rows]) => (
        <div key={k} className={rows > 2 ? "md:col-span-2" : ""}>
          <label className="label" htmlFor={k}>{label}</label>
          <textarea id={k} name={k} rows={rows} className="input" defaultValue={String(value[k] ?? "")} required={k === "businessPurpose"} />
        </div>
      ))}
    </div>
  );
}
