/**
 * EU AI Act screening ruleset used by the Risk Assessment Wizard and the
 * Regulatory Classification form.
 *
 * This is a SCREENING aid, not a legal determination. It never returns a
 * definitive classification: every outcome is phrased as an indication, every
 * "unknown" answer becomes an outstanding factual question, and any unknown
 * answer on a decisive question makes the corresponding outcome
 * "undetermined". Provision references point to Regulation (EU) 2024/1689 as
 * amended by Regulation (EU) 2026/1744. Every date the ruleset states comes
 * from data/frameworks/key-dates.json (lib/content/frameworks.ts), so a
 * corrected key date reaches the screening text without editing this file.
 *
 * Answers may also be "na" (not applicable) with a recorded reason
 * (answers["<id>__na"]); an N/A without a reason stays an outstanding
 * question. Questions that the other answers make irrelevant (for example
 * the Art. 6(3) derogation when no Annex III area applies) are not counted as
 * outstanding. A separate US module (federal and state) has its own ruleset
 * version and runs only when the US gate question is answered "yes".
 */

import { KEY_DATES_VERSION, formatLegalDate, keyDate } from "@/lib/content/frameworks";

export const RULESET_VERSION = "aia-screening-2026-11-01.2";
export const US_RULESET_VERSION = "us-screening-2026-11-25";

/** The key dates the ruleset reads (data/frameworks/key-dates.json). */
const DATES = {
  gpai: keyDate("eu-aia-gpai-application"),
  general: keyDate("eu-aia-general-application"),
  art5NewPoints: keyDate("eu-aia-art5-new-points-application"),
  art50ExistingSystems: keyDate("eu-aia-art50-2-existing-systems"),
  annexIII: keyDate("eu-aia-annex-iii-high-risk-application"),
  annexI: keyDate("eu-aia-annex-i-high-risk-application"),
  ccd2: keyDate("eu-ccd2-application"),
  coSb24205: keyDate("us-co-sb24-205-duties-application"),
  coSb26189: keyDate("us-co-sb26-189-application"),
};
const fmt = (d: { date: string }) => formatLegalDate(d.date);

export type Answer = "yes" | "no" | "unknown" | "na";
export type ScreeningAnswers = Record<string, string>;

export type QuestionGroup = "scope" | "roles" | "prohibited" | "high_risk" | "transparency" | "gpai" | "privacy" | "sector" | "us_federal" | "us_state";

export type Question = {
  id: string;
  group: QuestionGroup;
  text: string;
  help?: string;
  ref: string; // provision reference for the user to read
  kind?: "yes_no_unknown" | "select";
  options?: { value: string; label: string }[];
  /** "Not applicable" may be recorded (with a reason). Off for the core applicability facts. */
  naAllowed?: boolean;
  /** When false for the current answers, an unanswered question is not outstanding. */
  relevantIf?: (answers: ScreeningAnswers) => boolean;
  /** Whether `ref` was checked against primary text (US module; the EU references are checked through the library records). */
  refCheck?: RefCheck;
};

/**
 * The result of checking one question's references against primary text.
 * verified: every cited provision was read in an official copy; partly: some
 * were and some could not be (the note names which); unverified: none could
 * be, so the reference is a pointer for research only.
 */
export type RefCheck = {
  status: "verified" | "partly" | "unverified";
  checked: string;
  /** What was read, in which copy, and what could not be checked. */
  note: string;
  /** Library records holding the copies read. */
  sourceIds: string[];
};

export const NA_SUFFIX = "__na";
export const naReasonKey = (id: string) => `${id}${NA_SUFFIX}`;

export const ANNEX_III_AREAS = [
  { value: "none", label: "None of the Annex III areas" },
  { value: "1", label: "1. Biometrics (in so far as permitted by law)" },
  { value: "2", label: "2. Critical infrastructure" },
  { value: "3", label: "3. Education and vocational training" },
  { value: "4", label: "4. Employment, workers' management and access to self-employment" },
  { value: "5", label: "5. Access to and enjoyment of essential private services and essential public services and benefits" },
  { value: "6", label: "6. Law enforcement (in so far as permitted by law)" },
  { value: "7", label: "7. Migration, asylum and border control management (in so far as permitted by law)" },
  { value: "8", label: "8. Administration of justice and democratic processes" },
  { value: "unknown", label: "Not yet known" },
] as const;

const areaChosen = (x: ScreeningAnswers) => (x["hr_annex_iii_area"] ?? "unknown") !== "none";
const usGate = (x: ScreeningAnswers) => x["us_nexus"] === "yes";

const BASE_QUESTIONS: Question[] = [
  // Scope — the EU nexus is recorded as the three Art. 2(1) facts, not as one yes/no.
  { id: "nx_placed_in_eu", group: "scope", text: "Does the organisation, as provider, place the system on the EU market or put it into service in the EU (including by offering it to users in the EU), wherever it is established?", ref: "Art. 2(1)(a)" },
  { id: "nx_deployer_in_eu", group: "scope", text: "Is the organisation, as deployer, established or located in the EU?", ref: "Art. 2(1)(b)" },
  { id: "nx_output_in_eu", group: "scope", text: "Is output produced by the system used in the EU (even where the provider and deployer are established outside the EU)?", ref: "Art. 2(1)(c)" },
  { id: "is_ai_system", group: "scope", text: "Does the system infer, from the input it receives, how to generate outputs such as predictions, content, recommendations or decisions (rather than only executing rules fully defined by people)?", help: "Read Art. 3(1) and the Commission guidelines on the AI system definition.", ref: "Art. 3(1)" },
  { id: "excluded_scope", group: "scope", text: "Is the system used exclusively for military, defence or national security purposes, or otherwise within an Art. 2 exclusion?", ref: "Art. 2(3)-(12)" },
  // Roles
  { id: "role_provider", group: "roles", text: "Does the organisation develop the system (or have it developed) and place it on the market or put it into service under its own name or trademark, including for its own use?", ref: "Art. 3(3), 3(11)" },
  { id: "role_deployer", group: "roles", text: "Does the organisation use the system under its authority in a professional capacity?", ref: "Art. 3(4)" },
  { id: "role_modified", group: "roles", naAllowed: true, text: "Has the organisation substantially modified, or changed the intended purpose of, a system supplied by someone else?", ref: "Art. 25" },
  // Prohibited practices
  { id: "p_manipulation", group: "prohibited", text: "Does it deploy subliminal, purposefully manipulative or deceptive techniques that materially distort behaviour and cause or are reasonably likely to cause significant harm?", ref: "Art. 5(1)(a)" },
  { id: "p_vulnerability", group: "prohibited", text: "Does it exploit vulnerabilities due to age, disability or a specific social or economic situation, materially distorting behaviour with significant harm?", ref: "Art. 5(1)(b)" },
  { id: "p_social_scoring", group: "prohibited", text: "Does it evaluate or classify people over time based on social behaviour or personal characteristics, leading to detrimental treatment in unrelated contexts or unjustified/disproportionate treatment?", ref: "Art. 5(1)(c)" },
  { id: "p_crime_prediction", group: "prohibited", text: "Does it assess or predict the risk of a person committing a criminal offence based solely on profiling or personality traits?", ref: "Art. 5(1)(d)" },
  { id: "p_face_scraping", group: "prohibited", text: "Does it create or expand facial recognition databases through untargeted scraping of facial images from the internet or CCTV footage?", ref: "Art. 5(1)(e)" },
  { id: "p_emotion_work_edu", group: "prohibited", text: "Does it infer emotions of people in the workplace or in education institutions (outside medical or safety reasons)?", ref: "Art. 5(1)(f)" },
  { id: "p_biometric_categorisation", group: "prohibited", text: "Does it categorise individuals based on biometric data to deduce or infer race, political opinions, trade union membership, religious or philosophical beliefs, sex life or sexual orientation?", ref: "Art. 5(1)(g)" },
  { id: "p_realtime_rbi", group: "prohibited", text: "Is it used for 'real-time' remote biometric identification in publicly accessible spaces for law enforcement?", ref: "Art. 5(1)(h), 5(2)-(7)" },
  { id: "p_intimate_csam", group: "prohibited", text: "Does it generate or manipulate realistic intimate or sexually explicit material of identifiable persons without their explicit consent, or child sexual abuse material?", help: `Inserted by Reg. (EU) 2026/1744; applies from ${fmt(DATES.art5NewPoints)}.`, ref: "Art. 5(1)(ba)-(bb), 5(1a)-(1b)" },
  // High-risk
  { id: "hr_annex_i", group: "high_risk", naAllowed: true, text: "Is the system a safety component of a product (or itself a product) covered by Annex I harmonisation legislation that requires third-party conformity assessment?", ref: "Art. 6(1), Annex I" },
  { id: "hr_annex_iii_area", group: "high_risk", kind: "select", options: ANNEX_III_AREAS.map((a) => ({ value: a.value, label: a.label })), text: "Which Annex III area, if any, does the intended purpose fall within?", ref: "Art. 6(2), Annex III" },
  { id: "hr_annex_iii_listed", group: "high_risk", naAllowed: true, relevantIf: areaChosen, text: "Does the intended purpose match a specific use case listed under that Annex III point (e.g. 5(b): evaluating creditworthiness of natural persons or establishing their credit score, other than for detecting financial fraud)?", ref: "Annex III" },
  { id: "hr_profiling", group: "high_risk", naAllowed: true, relevantIf: areaChosen, text: "Does the system perform profiling of natural persons?", help: "If yes, the Art. 6(3) derogation cannot apply.", ref: "Art. 6(3), last subparagraph" },
  { id: "hr_derogation", group: "high_risk", naAllowed: true, relevantIf: (x) => areaChosen(x) && x["hr_profiling"] !== "yes" && x["hr_annex_iii_listed"] !== "no", text: "Does one of the Art. 6(3) conditions apply (narrow procedural task; improving a completed human activity; detecting patterns without replacing human assessment; preparatory task) AND does the system not materially influence the outcome of decision-making?", ref: "Art. 6(3)-(4)" },
  // Transparency
  { id: "t_interacts", group: "transparency", text: "Is the system intended to interact directly with natural persons?", ref: "Art. 50(1)" },
  { id: "t_synthetic", group: "transparency", text: "Does it generate synthetic audio, image, video or text content?", ref: "Art. 50(2)" },
  { id: "t_emotion_biometric", group: "transparency", text: "Is it an emotion recognition or biometric categorisation system (where not prohibited)?", ref: "Art. 50(3)" },
  { id: "t_deepfake", group: "transparency", text: "Does the deployer use it to generate or manipulate deep fakes, or text published to inform the public on matters of public interest?", ref: "Art. 50(4)" },
  // GPAI
  { id: "g_is_gpai_model", group: "gpai", text: "Does the organisation place on the market a general-purpose AI model (as opposed to a system built on one)?", ref: "Chapter V; Art. 3(63)" },
  { id: "g_built_on_gpai", group: "gpai", text: "Is the system built on a general-purpose AI model supplied by another provider?", ref: "Art. 25; Chapter V" },
  // Privacy
  { id: "d_personal_data", group: "privacy", text: "Does the system process personal data?", ref: "GDPR Art. 4(1)" },
  { id: "d_solely_automated", group: "privacy", naAllowed: true, relevantIf: (x) => x["d_personal_data"] !== "no", text: "Are decisions with legal or similarly significant effects on individuals taken solely by automated processing (including where a third party draws strongly on a score)?", ref: "GDPR Art. 22; CJEU C-634/21" },
  { id: "d_special_categories", group: "privacy", naAllowed: true, relevantIf: (x) => x["d_personal_data"] !== "no", text: "Could the system process or infer special categories of personal data (health, religion, trade union membership, sex life, ethnicity, etc.)?", ref: "GDPR Art. 9; AI Act Art. 4a" },
  // Sector
  { id: "s_consumer_credit", group: "sector", naAllowed: true, text: "Is the system used in assessing consumer creditworthiness for credit agreements?", ref: "Directive (EU) 2023/2225 Art. 18 (national transposition)" },
];

/**
 * US module. Each question's references were checked against primary text on
 * 2026-11-17 where an official copy could be obtained (refCheck). A reference
 * that could not be checked keeps its caveat on the finding it supports; it is
 * a pointer for research, not a citation to rely on.
 */
export const CHECKED = "2026-11-17";
/** The Colorado question was re-checked against SB26-189 and SB24-205 on this date. */
export const CHECKED_COLORADO = "2026-11-25";
const US_QUESTIONS: Question[] = [
  { id: "us_nexus", group: "us_federal", text: "Is the system offered to, or used to make decisions about, people or businesses in the United States, or is the organisation established there?", help: "Gate for the US module: its questions count only when this is answered Yes.", ref: "US federal and state law (jurisdictional screen)" },
  {
    id: "us_ai_claims", group: "us_federal", relevantIf: usGate, text: "Does the organisation make marketing or customer-facing claims about the system's AI capabilities, accuracy, autonomy or safeguards?", ref: "FTC Act s. 5, 15 U.S.C. 45 (unfair or deceptive acts or practices)",
    refCheck: { status: "verified", checked: CHECKED, note: "15 U.S.C. 45(a)(1)-(2) read in the U.S. Code (2024 edition, govinfo).", sourceIds: ["us-ftc-act-s5"] },
  },
  {
    id: "us_credit_decisions", group: "us_federal", relevantIf: usGate, text: "Is the system used in decisions to extend, deny or change the terms of credit (consumer or business)?", ref: "ECOA, 15 U.S.C. 1691 et seq.; Regulation B, 12 CFR 1002.9 (adverse action notices)",
    refCheck: { status: "verified", checked: CHECKED, note: "15 U.S.C. 1691(a) and (d)(2) (govinfo, 2024 edition); 12 CFR 1002.9(a)(1)-(2) and (b)(2) (eCFR full text). The CFPB circulars applying these duties to complex models (2022-03, 2023-03) were withdrawn as of 12 May 2025; the statute and regulation are unchanged by that.", sourceIds: ["us-ecoa-15-usc-1691", "us-reg-b-12-cfr-1002", "us-cfpb-guidance-withdrawal-2025"] },
  },
  {
    id: "us_consumer_reports", group: "us_federal", relevantIf: usGate, text: "Does it use consumer report (credit bureau) information, or assemble information about consumers that others use for eligibility decisions?", ref: "FCRA, 15 U.S.C. 1681 et seq.",
    refCheck: { status: "verified", checked: CHECKED, note: "15 U.S.C. 1681, 1681b (permissible purposes), 1681e(b) (maximum possible accuracy) and 1681m(a) (adverse action based on a consumer report), govinfo 2024 edition.", sourceIds: ["us-fcra-15-usc-1681"] },
  },
  {
    id: "us_payments", group: "us_federal", relevantIf: usGate, text: "Does the system initiate, authorise, route or approve payments or funds transfers?", ref: "EFTA, 15 U.S.C. 1693 et seq. and Regulation E, 12 CFR Part 1005 (consumer); UCC Article 4A as enacted by the states (wholesale funds transfers); Nacha Operating Rules (ACH, private rulebook)",
    refCheck: { status: "partly", checked: CHECKED, note: "Verified: 15 U.S.C. 1693 (govinfo) and 12 CFR 1005.1(a), 1005.6(a), 1005.11(a)(1) (eCFR). Not verified: UCC Article 4A (enacted state by state; no single official text) and the Nacha Operating Rules (a private, licensed rulebook).", sourceIds: ["us-reg-e-12-cfr-1005"] },
  },
  {
    id: "us_securities", group: "us_federal", relevantIf: usGate, text: "Does it help raise capital, identify or solicit investors, match investors with issuers, or give investment advice?", ref: "Securities Act s. 5, 15 U.S.C. 77e and Regulation D, 17 CFR 230.500-508; Exchange Act s. 15(a), 15 U.S.C. 78o(a); Investment Advisers Act, 15 U.S.C. 80b-1 et seq.",
    refCheck: { status: "partly", checked: CHECKED, note: "Verified: 15 U.S.C. 77e, 78o(a)(1) and 80b-1 (govinfo, 2024 edition); of Regulation D only 17 CFR 230.502(c) (no general solicitation, except under 230.504(b)(1) or 230.506(c)) was read in full text. Not verified: 17 CFR 230.500-230.508 otherwise, only seen listed in the eCFR.", sourceIds: ["us-reg-d-17-cfr-230-500"] },
  },
  {
    id: "us_financial_customer_data", group: "us_federal", relevantIf: usGate, text: "Is the organisation a financial institution processing customers' nonpublic personal information with the system?", ref: "Gramm-Leach-Bliley Act, 15 U.S.C. 6801 et seq.; FTC Safeguards Rule, 16 CFR Part 314",
    refCheck: { status: "partly", checked: CHECKED, note: "Verified: 15 U.S.C. 6801(a) (govinfo, 2024 edition). Not verified: 15 U.S.C. 6803 (heading only) and 16 CFR Part 314, only seen listed in the eCFR (sections 314.1-314.6); no provision text of it was read.", sourceIds: ["us-glba-15-usc-6801"] },
  },
  {
    id: "us_legal_services", group: "us_federal", relevantIf: usGate, text: "Does the system draft legal documents, give legal guidance or prepare filings for customers?", ref: "State unauthorized-practice-of-law rules (state-specific)",
    refCheck: { status: "unverified", checked: CHECKED, note: "Not checked: the rules differ by state and there is no single primary text to read.", sourceIds: [] },
  },
  {
    id: "us_co_consequential", group: "us_state", relevantIf: usGate, naAllowed: true, text: "Does it make, or materially influence (is it a substantial factor in), consequential decisions about consumers in Colorado — education, employment, housing, financial or lending services, insurance, health care, or essential government services and public benefits (SB24-205 also lists legal services)?", help: "Consumers include Colorado residents and, from SB26-189, employees, Colorado-resident job applicants and anyone whose access or eligibility in Colorado is evaluated by a business operating there.", ref: "C.R.S. 6-1-1701 et seq.: Colorado SB24-205 (high-risk AI; duties postponed by SB25B-004) for decisions before SB26-189 takes effect; SB26-189 (automated decision-making technology), which repeals and reenacts the part",
    refCheck: { status: "partly", checked: CHECKED_COLORADO, note: "Verified in the signed acts (leg.colorado.gov, read in a browser): SB26-189 Sec. 1 (C.R.S. 6-1-1701 to 6-1-1705 and 6-1-1706(1)-(3) as reenacted) and Sec. 5 (takes effect 1 January 2027; applies to consequential decisions made on or after that date); SB24-205 C.R.S. 6-1-1701(3), (9), (11), 6-1-1702(1), (2)(a)-(b), 6-1-1703(1), (2)(a), (3)(a), (4)(a)-(b), 6-1-1704(1). Not verified: the SB25B-004 act text (a scanned PDF; only the General Assembly's summary, extending SB24-205's requirements to 30 June 2026, was read), whether any other 2026 enactment changed SB24-205 before 1 January 2027, and the Attorney General's rules. Counsel to re-check.", sourceIds: ["us-colorado-sb26-189", "us-colorado-sb24-205"] },
  },
  {
    id: "us_ca_admt", group: "us_state", relevantIf: usGate, naAllowed: true, text: "Is the organisation a business subject to the CCPA that uses the system on California consumers' personal information, including automated decisionmaking for significant decisions?", ref: "CCPA, Cal. Civ. Code 1798.100 et seq.; CPPA regulations on automated decisionmaking technology (verify citation and application dates)",
    refCheck: { status: "partly", checked: CHECKED, note: "Verified: the CPPA regulations on ADMT exist, were approved by the Office of Administrative Law on 22 September 2025 and took effect on 1 January 2026 (Agency rulemaking page). Not verified: the CCPA text (leginfo.legislature.ca.gov refuses scripted requests) and the later compliance dates inside the regulations.", sourceIds: ["us-ca-cppa-admt-regulations"] },
  },
  {
    id: "us_biometric", group: "us_state", relevantIf: usGate, naAllowed: true, text: "Does it collect or use biometric identifiers (face geometry, voiceprints, fingerprints), for example in selfie or liveness checks?", ref: "Illinois BIPA, 740 ILCS 14; Texas Bus. & Com. Code 503.001; Washington RCW 19.375",
    refCheck: { status: "partly", checked: CHECKED, note: "Verified as a citation: RCW chapter 19.375 'Biometric identifiers' (sections .010-.040). Not verified: 740 ILCS 14 (ilga.gov did not answer) and Tex. Bus. & Com. Code 503.001 (the statute page renders without its text for scripts).", sourceIds: ["us-wa-rcw-19-375"] },
  },
  {
    id: "us_nyc_employment", group: "us_state", relevantIf: usGate, naAllowed: true, text: "Is it used to substantially assist hiring or promotion decisions for candidates or employees in New York City?", ref: "NYC Local Law 144 of 2021, N.Y.C. Admin. Code 20-870 et seq.",
    refCheck: { status: "partly", checked: CHECKED, note: "Verified: DCWP's enforcement page describes Local Law 144 of 2021 (bias audit within one year, public audit summary, notices). Not verified: the Administrative Code text at 20-870 et seq.", sourceIds: ["us-nyc-ll144-aedt"] },
  },
];

export const QUESTIONS: Question[] = [...BASE_QUESTIONS, ...US_QUESTIONS];

export const US_MODULE_CAVEAT =
  `US module: references were checked against primary text on ${CHECKED} (Colorado on ${CHECKED_COLORADO}) where an official copy could be obtained. A finding marked UNVERIFIED or PARTLY VERIFIED rests on references that could not all be checked: treat them as pointers and confirm the current text, effective dates and any state enactment before relying on it.`;

/** The caveat a finding carries when its question's references are not all verified. */
export function refCaveat(check: RefCheck | undefined): string | undefined {
  if (!check) return "UNVERIFIED reference: not checked against primary text.";
  if (check.status === "verified") return undefined;
  return `${check.status === "partly" ? "PARTLY VERIFIED" : "UNVERIFIED"} reference (checked ${check.checked}): ${check.note}`;
}

export const GROUP_LABELS: Record<QuestionGroup, string> = {
  scope: "Applicability and scope",
  roles: "AI Act role analysis",
  prohibited: "Prohibited-practice screening",
  high_risk: "High-risk screening",
  transparency: "Transparency obligations",
  gpai: "General-purpose AI considerations",
  privacy: "Privacy and data protection",
  sector: "Other sectoral regulation (EU)",
  us_federal: "US module — federal",
  us_state: "US module — state",
};

/** caveat: set when the reference behind the finding could not be (fully) checked against primary text. */
export type Finding = { text: string; ref: string; caveat?: string };
export type Indication = "indicated" | "not_indicated_on_answers" | "undetermined";

export type NotApplicable = { text: string; ref: string; reason: string };
export type ModuleResult = {
  id: "us";
  label: string;
  rulesetVersion: string;
  gate: Indication;
  findings: Finding[];
  caveat: string;
};

export type ScreeningResult = {
  rulesetVersion: string;
  disclaimer: string;
  applicability: Indication;
  /** Added in aia-screening-2026-11-01.2; absent on older saved results. */
  euNexus?: { status: Indication; basis: Finding[] };
  notApplicable?: NotApplicable[];
  modules?: ModuleResult[];
  roles: { provider: Indication; deployer: Indication; notes: Finding[] };
  prohibited: { status: Indication; flags: Finding[] };
  highRisk: { status: Indication; route: string | null; findings: Finding[]; applicationDate: string | null };
  /** The key-dates file the stated dates came from; absent on results saved before it existed. */
  keyDatesVersion?: string;
  transparency: Finding[];
  gpai: Finding[];
  privacy: Finding[];
  sectoral: Finding[];
  outstandingQuestions: Finding[];
};

const DISCLAIMER =
  "Screening indication only. It is not a legal classification, does not establish compliance or non-compliance, and must be reviewed by a qualified lawyer against the current consolidated text.";

function a(answers: ScreeningAnswers, id: string): Answer {
  const v = answers[id];
  return v === "yes" || v === "no" || v === "na" ? v : "unknown";
}

/** Whether a question still needs a factual answer, given the other answers. */
export function isRelevant(question: Question, answers: ScreeningAnswers): boolean {
  return question.relevantIf ? question.relevantIf(answers) : true;
}

/** "na" with a recorded reason counts as answered; "na" without one does not. */
function naReason(answers: ScreeningAnswers, id: string): string {
  return (answers[naReasonKey(id)] ?? "").trim();
}

function q(id: string): Question {
  const found = QUESTIONS.find((x) => x.id === id);
  if (!found) throw new Error(`unknown question ${id}`);
  return found;
}

export function screen(answers: ScreeningAnswers): ScreeningResult {
  const outstanding: Finding[] = [];
  const notApplicable: NotApplicable[] = [];
  for (const question of QUESTIONS) {
    if (!isRelevant(question, answers)) continue;
    const v = answers[question.id];
    if (question.kind !== "select" && a(answers, question.id) === "na") {
      const reason = naReason(answers, question.id);
      if (question.naAllowed && reason) notApplicable.push({ text: question.text, ref: question.ref, reason });
      else outstanding.push({ text: `${question.naAllowed ? "Marked not applicable without a reason" : "Not applicable is not an available answer here"}: ${question.text}`, ref: question.ref });
      continue;
    }
    const unknown = question.kind === "select" ? !v || v === "unknown" : a(answers, question.id) === "unknown";
    if (unknown) outstanding.push({ text: `Unanswered: ${question.text}`, ref: question.ref });
  }

  // EU nexus — Art. 2(1)(a)-(c) facts. Older answer sets carry a single "eu_nexus" answer.
  const facts = ["nx_placed_in_eu", "nx_deployer_in_eu", "nx_output_in_eu"].map((id) => [id, a(answers, id)] as const);
  const legacy = a(answers, "eu_nexus");
  const nexusBasis: Finding[] = facts.filter(([, v]) => v === "yes").map(([id]) => ({ text: `Yes: ${q(id).text}`, ref: q(id).ref }));
  let nexus: Answer;
  if (facts.some(([, v]) => v === "yes")) nexus = "yes";
  else if (facts.every(([, v]) => v === "no")) nexus = "no";
  else if (facts.every(([, v]) => v === "unknown") && (legacy === "yes" || legacy === "no")) {
    nexus = legacy;
    nexusBasis.push({ text: `Recorded as a single answer (older ruleset): ${legacy}`, ref: "Art. 2(1)" });
  } else nexus = "unknown";
  if (nexus === "no") nexusBasis.push({ text: "None of the Art. 2(1)(a)-(c) connecting facts applies on the answers given.", ref: "Art. 2(1)" });
  if (nexus === "unknown") nexusBasis.push({ text: "Depends on facts not yet established: " + facts.filter(([, v]) => v !== "no").map(([id]) => q(id).ref).join(", "), ref: "Art. 2(1)" });

  // Applicability
  const isAi = a(answers, "is_ai_system");
  const excluded = a(answers, "excluded_scope");
  let applicability: Indication;
  if (nexus === "no" || isAi === "no" || excluded === "yes") applicability = "not_indicated_on_answers";
  else if (nexus === "yes" && isAi === "yes" && excluded === "no") applicability = "indicated";
  else applicability = "undetermined";

  // Roles
  const toInd = (v: Answer): Indication => (v === "yes" ? "indicated" : v === "no" ? "not_indicated_on_answers" : "undetermined");
  const roleNotes: Finding[] = [];
  if (a(answers, "role_modified") === "yes")
    roleNotes.push({ text: "A substantial modification or change of intended purpose may make the organisation a provider of the modified system.", ref: "Art. 25" });
  if (a(answers, "role_provider") === "yes" && a(answers, "role_deployer") === "yes")
    roleNotes.push({ text: "The organisation appears to be both provider and deployer of this system; obligations of both roles need to be mapped.", ref: "Art. 3(3)-(4)" });

  // Prohibited
  const prohibitedIds = QUESTIONS.filter((x) => x.group === "prohibited").map((x) => x.id);
  const flags: Finding[] = prohibitedIds
    .filter((id) => a(answers, id) === "yes")
    .map((id) => ({ text: `Possible prohibited practice: ${q(id).text}`, ref: q(id).ref }));
  // An N/A without a reason is still an open question.
  const prohibitedUnknown = prohibitedIds.some((id) => a(answers, id) === "unknown" || (a(answers, id) === "na" && !naReason(answers, id)));
  const prohibitedStatus: Indication = flags.length ? "indicated" : prohibitedUnknown ? "undetermined" : "not_indicated_on_answers";

  // High-risk
  const findings: Finding[] = [];
  let hrStatus: Indication = "undetermined";
  let route: string | null = null;
  let applicationDate: string | null = null;
  let applicationKey: typeof DATES.annexIII | null = null;
  // N/A on Annex I means "not a product or safety component" (treated as no). For the Annex III
  // decision questions, N/A while an Annex III area is selected contradicts that answer, so the
  // decision treats it as unknown and says so.
  const annexIRaw = a(answers, "hr_annex_i");
  const annexI: Answer = annexIRaw === "na" ? "no" : annexIRaw;
  const area = answers["hr_annex_iii_area"] ?? "unknown";
  const asDecision = (id: string): Answer => {
    const v = a(answers, id);
    if (v !== "na") return v;
    if (area !== "none" && area !== "unknown") findings.push({ text: `"${q(id).text}" was marked not applicable, but an Annex III area is selected; treated as unknown.`, ref: q(id).ref });
    return "unknown";
  };
  const listed = asDecision("hr_annex_iii_listed");
  const profiling = asDecision("hr_profiling");
  const derogation = asDecision("hr_derogation");

  if (annexI === "yes") {
    hrStatus = "indicated";
    route = "Art. 6(1) / Annex I";
    applicationKey = DATES.annexI;
    findings.push({ text: "Annex I route indicated (safety component or product requiring third-party conformity assessment).", ref: "Art. 6(1)" });
  }
  const annexIIIMatch = area !== "none" && area !== "unknown" && listed === "yes";
  if (annexIIIMatch) {
    if (profiling === "yes") {
      hrStatus = "indicated";
      route = route ?? `Art. 6(2) / Annex III point ${area}`;
      applicationKey = applicationKey ?? DATES.annexIII;
      findings.push({ text: "Annex III use case with profiling of natural persons: the Art. 6(3) derogation cannot apply.", ref: "Art. 6(3), last subparagraph" });
    } else if (profiling === "no" && derogation === "yes") {
      if (hrStatus !== "indicated") hrStatus = "not_indicated_on_answers";
      findings.push({ text: "Annex III use case, but answers indicate an Art. 6(3) derogation. The provider must document this assessment before placing on the market and register under Art. 49(2).", ref: "Art. 6(3)-(4)" });
    } else if (profiling === "no" && derogation === "no") {
      hrStatus = "indicated";
      route = route ?? `Art. 6(2) / Annex III point ${area}`;
      applicationKey = applicationKey ?? DATES.annexIII;
      findings.push({ text: "Annex III use case with no applicable derogation on the answers given.", ref: "Art. 6(2)" });
    } else if (hrStatus !== "indicated") {
      hrStatus = "undetermined";
      findings.push({ text: "Annex III use case; profiling or derogation facts are missing, so the outcome cannot be screened.", ref: "Art. 6(3)" });
    }
  } else if (annexI === "no" && (area === "none" || listed === "no")) {
    hrStatus = "not_indicated_on_answers";
    findings.push({ text: "Neither the Annex I nor the Annex III route is indicated on the answers given.", ref: "Art. 6" });
  } else if (hrStatus !== "indicated") {
    findings.push({ text: "Facts needed to screen high-risk status are missing.", ref: "Art. 6" });
  }
  if (applicationKey) {
    applicationDate = applicationKey.date;
    findings.push({
      text: `${applicationKey.label}: from ${applicationDate} (${applicationKey.provision}). Check Art. 111 for systems already in use.`,
      ref: "Art. 111, Art. 113",
    });
  }

  // Transparency
  const transparency: Finding[] = [];
  if (a(answers, "t_interacts") === "yes") transparency.push({ text: "Inform people that they are interacting with an AI system unless obvious (provider design obligation).", ref: "Art. 50(1)" });
  if (a(answers, "t_synthetic") === "yes") transparency.push({ text: `Mark synthetic outputs in a machine-readable format and make them detectable (provider). Systems placed on the market before ${fmt(DATES.general)} have until ${fmt(DATES.art50ExistingSystems)}.`, ref: "Art. 50(2); Art. 111(4)" });
  if (a(answers, "t_emotion_biometric") === "yes") transparency.push({ text: "Deployer must inform exposed persons of the operation of the system.", ref: "Art. 50(3)" });
  if (a(answers, "t_deepfake") === "yes") transparency.push({ text: "Deployer must disclose deep fakes / AI-generated public-interest text, subject to the stated exceptions.", ref: "Art. 50(4)" });

  // GPAI
  const gpai: Finding[] = [];
  if (a(answers, "g_is_gpai_model") === "yes") gpai.push({ text: `Provider of a general-purpose AI model: Chapter V obligations (applicable since ${fmt(DATES.gpai)}) need separate analysis, including systemic-risk designation.`, ref: "Chapter V" });
  if (a(answers, "g_built_on_gpai") === "yes") gpai.push({ text: "Built on a third-party general-purpose AI model: check information flows from the model provider and whether integration makes the organisation a provider.", ref: "Art. 25; Chapter V" });

  // Privacy
  const privacy: Finding[] = [];
  if (a(answers, "d_personal_data") === "yes") privacy.push({ text: "GDPR applies to the personal data processing; consider whether a DPIA is required.", ref: "GDPR Art. 35" });
  if (a(answers, "d_solely_automated") === "yes") privacy.push({ text: "Solely automated decisions with legal or similarly significant effects: identify an Art. 22(2) basis and the Art. 22(3) safeguards.", ref: "GDPR Art. 22; C-634/21" });
  if (a(answers, "d_special_categories") === "yes") privacy.push({ text: "Possible special-category processing (including inference): GDPR Art. 9 conditions; AI Act Art. 4a only for bias detection under its conditions.", ref: "GDPR Art. 9; AI Act Art. 4a" });

  // Sector
  const sectoral: Finding[] = [];
  if (a(answers, "s_consumer_credit") === "yes") {
    sectoral.push({ text: `Consumer credit: creditworthiness assessment rules under the national law transposing Directive (EU) 2023/2225 (applicable from ${fmt(DATES.ccd2)}); special categories excluded from assessment information.`, ref: "CCD2 Art. 18" });
    if (hrStatus === "indicated" && area === "5")
      sectoral.push({ text: "Deployers of Annex III 5(b) systems must carry out a fundamental rights impact assessment before deployment.", ref: "AI Act Art. 27(1)" });
  }

  return {
    rulesetVersion: RULESET_VERSION,
    disclaimer: DISCLAIMER,
    applicability,
    euNexus: { status: toInd(nexus), basis: nexusBasis },
    notApplicable,
    modules: [screenUs(answers)],
    roles: { provider: toInd(a(answers, "role_provider")), deployer: toInd(a(answers, "role_deployer")), notes: roleNotes },
    prohibited: { status: prohibitedStatus, flags },
    highRisk: { status: hrStatus, route, findings, applicationDate },
    keyDatesVersion: KEY_DATES_VERSION,
    transparency,
    gpai,
    privacy,
    sectoral,
    outstandingQuestions: outstanding,
  };
}

/** US federal and state module (US_RULESET_VERSION). Indications only; a finding whose reference is not fully verified carries its refCaveat, and the module carries US_MODULE_CAVEAT. */
function screenUs(answers: ScreeningAnswers): ModuleResult {
  const gate = a(answers, "us_nexus");
  const findings: Finding[] = [];
  const yes = (id: string) => gate === "yes" && a(answers, id) === "yes";
  const finding = (id: string, text: string): Finding => {
    const caveat = refCaveat(q(id).refCheck);
    return caveat ? { text, ref: q(id).ref, caveat } : { text, ref: q(id).ref };
  };
  if (yes("us_ai_claims")) findings.push(finding("us_ai_claims", "Claims about AI capabilities, accuracy, autonomy or safeguards must be truthful and substantiated; review marketing and customer-facing statements against the system's tested performance."));
  if (yes("us_credit_decisions")) findings.push(finding("us_credit_decisions", "Credit decisions: adverse action notices must state specific principal reasons, including where a model drives the decision; check model explainability against that requirement and fair-lending testing."));
  if (yes("us_consumer_reports")) findings.push(finding("us_consumer_reports", "Consumer report information: permissible purpose, accuracy and adverse action duties may apply; check whether the organisation is a user of consumer reports or a consumer reporting agency."));
  if (yes("us_payments")) findings.push(finding("us_payments", "Payments: identify the regime per payment type — consumer electronic fund transfers (unauthorised-transfer liability and error resolution), wholesale funds transfers (security procedures and loss allocation) and ACH rules — and map who bears the loss when the system initiates an unauthorised or erroneous payment. State money-transmission licensing may also be relevant."));
  if (yes("us_securities")) findings.push(finding("us_securities", "Capital raising or investor matching: check general-solicitation limits for private offerings, broker-dealer registration (transaction-based activity) and investment-adviser status."));
  if (yes("us_financial_customer_data")) findings.push(finding("us_financial_customer_data", "Financial institution customer data: privacy notice and information-security program duties may apply to the system and its vendors."));
  if (yes("us_legal_services")) findings.push(finding("us_legal_services", "Legal documents or guidance for customers: assess unauthorized-practice-of-law risk state by state, and the disclaimers and attorney review offered."));
  if (yes("us_co_consequential")) findings.push(finding("us_co_consequential", `Colorado: for consequential decisions before ${fmt(DATES.coSb26189)}, SB24-205's duties for high-risk AI systems apply, as postponed to ${fmt(DATES.coSb24205)} by SB25B-004 (developers and deployers use reasonable care against algorithmic discrimination; deployers keep a risk management policy and programme, complete impact assessments and give consumer notices). For consequential decisions made on or after ${fmt(DATES.coSb26189)}, SB26-189 replaces them with rules on automated decision-making technology that materially influences the decision: developer documentation and notice of material updates; records kept for three years; a point-of-interaction notice before use; after an adverse outcome, within 30 days, a plain-language explanation of the technology's role and how to exercise consumer rights; correction of inaccurate personal data and meaningful human review on request. Enforced by the Attorney General as a deceptive trade practice.`));
  if (yes("us_ca_admt")) findings.push(finding("us_ca_admt", "California: CCPA duties apply to the personal information processed; check the CPPA automated-decisionmaking rules (pre-use notice, opt-out and access) for significant decisions and their application dates."));
  if (yes("us_biometric")) findings.push(finding("us_biometric", "Biometric identifiers: state biometric privacy statutes require notice and consent (written release in Illinois), retention schedules and limits on disclosure; Illinois provides a private right of action."));
  if (yes("us_nyc_employment")) findings.push(finding("us_nyc_employment", "NYC employment decisions: an automated employment decision tool needs a bias audit within the prior year, a published summary and candidate notices."));
  return {
    id: "us",
    label: "United States (federal and state)",
    rulesetVersion: US_RULESET_VERSION,
    gate: gate === "yes" ? "indicated" : gate === "no" ? "not_indicated_on_answers" : "undetermined",
    findings,
    caveat: US_MODULE_CAVEAT,
  };
}

export const INDICATION_LABELS: Record<Indication, string> = {
  indicated: "Indicated — requires legal review",
  not_indicated_on_answers: "Not indicated on the answers given",
  undetermined: "Undetermined — facts missing",
};
