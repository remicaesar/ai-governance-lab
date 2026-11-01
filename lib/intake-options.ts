/** Choice lists for the startup intake (shared by the form and the mapping; no server imports). */
export const DECISION_AREAS = {
  none: { label: "No decisions about people", area: "none" },
  credit: { label: "Credit or lending", area: "5" },
  insurance: { label: "Life or health insurance pricing or eligibility", area: "5" },
  essential_services: { label: "Access to other essential private or public services", area: "5" },
  employment: { label: "Hiring, workforce management or worker evaluation", area: "4" },
  education: { label: "Education admission or assessment", area: "3" },
  other: { label: "Other decisions about people", area: "unknown" },
  unknown: { label: "Not yet known", area: "unknown" },
} as const;
export type DecisionArea = keyof typeof DECISION_AREAS;

export const BUILT_BY = { in_house: "Built in-house", vendor: "Supplied by a vendor", mixed: "In-house on a vendor model or service", unknown: "Not yet known" } as const;
export const USER_TYPES = { consumers: "Consumers", businesses: "Business customers", employees: "Own staff (internal tool)", mixed: "A mix of the above", unknown: "Not yet known" } as const;

