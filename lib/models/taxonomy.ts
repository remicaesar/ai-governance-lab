/**
 * Controlled vocabularies shared by the database, validation and UI.
 * Keep these lists aligned with docs/SOURCE_POLICY.md.
 */

export const VERIFICATION_STATUSES = ["VERIFIED", "UNVERIFIED", "REQUIRES_UPDATE"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  VERIFIED: "Verified",
  UNVERIFIED: "Unverified",
  REQUIRES_UPDATE: "Requires update",
};

export const VERIFICATION_DEFINITIONS: Record<VerificationStatus, string> = {
  VERIFIED:
    "Source content and the assertions this project relies on have been checked against an authoritative copy. The verification note records what was checked, when, and by whom.",
  UNVERIFIED: "Metadata or content has not been confirmed against an authoritative copy.",
  REQUIRES_UPDATE:
    "Evidence indicates that a previously reviewed source may be superseded, amended or outdated.",
};

export const SOURCE_TYPES = [
  "binding_legislation",
  "implementing_delegated_measure",
  "judicial_decision",
  "regulatory_guidance",
  "policy_consultation",
  "nonbinding_framework",
  "technical_standard",
  "academic_scholarship",
  "commentary",
  "internal_research",
  "official_index",
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  binding_legislation: "Binding legislation",
  implementing_delegated_measure: "Implementing / delegated measure",
  judicial_decision: "Judicial decision",
  regulatory_guidance: "Regulatory guidance",
  policy_consultation: "Policy / consultation document",
  nonbinding_framework: "Non-binding framework",
  technical_standard: "Technical standard",
  academic_scholarship: "Academic scholarship",
  commentary: "Commentary",
  internal_research: "Internal research",
  official_index: "Official source index",
};

export const JURISDICTIONS = ["EU", "UK", "US", "TR", "INTL", "COE", "OTHER"] as const;
export type Jurisdiction = (typeof JURISDICTIONS)[number];
export const JURISDICTION_LABELS: Record<Jurisdiction, string> = {
  EU: "European Union",
  UK: "United Kingdom",
  US: "United States",
  TR: "Türkiye",
  INTL: "International",
  COE: "Council of Europe",
  OTHER: "Other",
};

export const COMPETENCIES = [
  "LEGAL_ANALYSIS",
  "POLICY_ANALYSIS",
  "TECHNICAL_UNDERSTANDING",
  "GOVERNANCE_DESIGN",
  "OPERATIONAL_COMPLIANCE",
  "RESEARCH_METHODOLOGY",
] as const;
export type Competency = (typeof COMPETENCIES)[number];
export const COMPETENCY_LABELS: Record<Competency, string> = {
  LEGAL_ANALYSIS: "Legal analysis",
  POLICY_ANALYSIS: "Policy analysis",
  TECHNICAL_UNDERSTANDING: "Technical understanding",
  GOVERNANCE_DESIGN: "Governance design",
  OPERATIONAL_COMPLIANCE: "Operational compliance",
  RESEARCH_METHODOLOGY: "Research methodology",
};

/** How a statement in the policy observatory should be read. */
export const NATURES = ["law", "proposal", "guidance", "interpretation"] as const;
export type Nature = (typeof NATURES)[number];
export const NATURE_LABELS: Record<Nature, string> = {
  law: "Law in force",
  proposal: "Proposal / not in force",
  guidance: "Guidance / soft law",
  interpretation: "Interpretation (this project)",
};

export const COMPARISON_DIMENSIONS = [
  "regulatory_model",
  "scope_definitions",
  "risk_classification",
  "institutions",
  "developer_deployer_obligations",
  "transparency",
  "enforcement_penalties",
  "fundamental_rights",
  "competition_innovation",
  "implementation_timeline",
] as const;
export type ComparisonDimension = (typeof COMPARISON_DIMENSIONS)[number];
export const DIMENSION_LABELS: Record<ComparisonDimension, string> = {
  regulatory_model: "Regulatory model",
  scope_definitions: "Scope and definitions",
  risk_classification: "Risk classification",
  institutions: "Institutional responsibilities",
  developer_deployer_obligations: "Developer and deployer obligations",
  transparency: "Transparency",
  enforcement_penalties: "Enforcement and penalties",
  fundamental_rights: "Fundamental rights",
  competition_innovation: "Competition and innovation",
  implementation_timeline: "Implementation timeline",
};

export const DEVELOPMENT_EVENT_TYPES = [
  "proposal",
  "adoption",
  "publication",
  "entry_into_force",
  "application",
  "guidance",
  "consultation",
  "revocation",
  "other",
] as const;
export type DevelopmentEventType = (typeof DEVELOPMENT_EVENT_TYPES)[number];
export const EVENT_TYPE_LABELS: Record<DevelopmentEventType, string> = {
  proposal: "Proposal",
  adoption: "Adoption",
  publication: "Publication",
  entry_into_force: "Entry into force",
  application: "Date of application",
  guidance: "Guidance issued",
  consultation: "Consultation",
  revocation: "Revocation / repeal",
  other: "Other",
};

export const RESEARCH_STAGES = [
  "question",
  "scope",
  "sources",
  "literature_review",
  "argument",
  "methodology",
  "outline",
  "draft",
  "review",
  "final",
] as const;
export type ResearchStage = (typeof RESEARCH_STAGES)[number];
export const RESEARCH_STAGE_LABELS: Record<ResearchStage, string> = {
  question: "Question",
  scope: "Scope",
  sources: "Sources",
  literature_review: "Literature review",
  argument: "Argument",
  methodology: "Methodology",
  outline: "Outline",
  draft: "Draft",
  review: "Review",
  final: "Final output",
};

export const LIFECYCLE_STAGES = ["planned", "in_development", "in_production", "deprecated"] as const;
export const IMPLEMENTATION_STATUSES = ["not_started", "in_progress", "implemented", "not_applicable", "unclear"] as const;
export const CONTROL_STATUSES = ["design", "implemented", "tested", "ineffective"] as const;
export const IA_REVIEW_STATUSES = ["draft", "in_review", "reviewed_internal"] as const;
