/**
 * Markdown export builders. Pure functions over plain records so they can be
 * unit-tested and reused by route handlers and CLI scripts.
 */
import type { ScreeningResult } from "@/lib/assessment/classification";
import { INDICATION_LABELS } from "@/lib/assessment/classification";
import type { Gap } from "@/lib/services/compliance";

type SourceLite = { id: string; title: string; url: string | null; verificationStatus: string; lastVerifiedDate?: string | null };

const esc = (s: string) => s.replace(/\r\n/g, "\n");

function sourceLine(src: SourceLite) {
  const link = src.url ? ` <${src.url}>` : "";
  const verified = src.lastVerifiedDate ? `, checked ${src.lastVerifiedDate}` : "";
  return `- ${src.title}${link} — **${src.verificationStatus}**${verified} (library id \`${src.id}\`)`;
}

export function writtenWorkToMarkdown(input: {
  title: string;
  kind: string;
  contextLabel: string;
  prompt?: string;
  body: string;
  wordCount: number;
  createdAt: string;
  updatedAt: string;
  revisions: number;
  rubric?: { id: string; criterion: string; maxScore: number }[];
  rubricSelfScores?: Record<string, number>;
  feedback?: string;
  feedbackSource?: string;
  sources?: SourceLite[];
}): string {
  const lines: string[] = [];
  lines.push(`# ${input.title}`, "");
  lines.push(`- Type: ${input.kind}`, `- Context: ${input.contextLabel}`, `- Words: ${input.wordCount}`, `- Created: ${input.createdAt}`, `- Last saved: ${input.updatedAt}`, `- Saved revisions: ${input.revisions}`);
  lines.push(`- Exported: ${new Date().toISOString()} from AI Governance Lab (local)`, "");
  if (input.prompt) lines.push("## Assignment", "", esc(input.prompt), "");
  lines.push("## Answer", "", esc(input.body) || "_(empty)_", "");
  if (input.rubric?.length) {
    lines.push("## Rubric self-assessment", "", "| Criterion | Score |", "|---|---|");
    for (const r of input.rubric) {
      const v = input.rubricSelfScores?.[r.id];
      lines.push(`| ${r.criterion} | ${v === undefined ? "not scored" : `${v} / ${r.maxScore}`} |`);
    }
    lines.push("", "_Scores are the author's self-assessment, not an external grade._", "");
  }
  if (input.feedback?.trim()) {
    const who = input.feedbackSource === "manual" ? "manual reviewer feedback" : input.feedbackSource === "self" ? "self-review notes" : "feedback";
    lines.push(`## Feedback (${who})`, "", esc(input.feedback), "");
  }
  if (input.sources?.length) {
    lines.push("## Source references", "", ...input.sources.map(sourceLine), "");
  }
  return lines.join("\n");
}

export function researchProjectToMarkdown(input: {
  project: { title: string; theme: string; stage: string; question: string; scope: string; hypotheses: string; literatureReview: string; argument: string; methodology: string; outline: string; finalOutput: string; updatedAt: string };
  sources: (SourceLite & { role: string; reviewStatus: string })[];
  milestones: { title: string; completedAt: string | null; dueDate: string | null }[];
  latestDraft: { version: number; body: string } | null;
  feedback: { reviewer: string; body: string; draftVersion: number | null; createdAt: string }[];
}): string {
  const p = input.project;
  const section = (title: string, body: string) => [`## ${title}`, "", body.trim() ? esc(body) : "_Not yet written._", ""];
  const lines = [`# ${p.title}`, "", `- Theme: ${p.theme || "—"}`, `- Stage: ${p.stage}`, `- Last updated: ${p.updatedAt}`, `- Exported: ${new Date().toISOString()}`, ""];
  lines.push(...section("Research question", p.question), ...section("Scope", p.scope), ...section("Hypotheses", p.hypotheses));
  lines.push(...section("Literature review", p.literatureReview), ...section("Argument", p.argument), ...section("Methodology", p.methodology), ...section("Outline", p.outline));
  lines.push("## Bibliography (library records)", "");
  if (input.sources.length) lines.push(...input.sources.map((s) => `${sourceLine(s)} — ${s.role}, ${s.reviewStatus}`), "");
  else lines.push("_No sources linked._", "");
  lines.push("## Milestones", "", ...input.milestones.map((m) => `- [${m.completedAt ? "x" : " "}] ${m.title}${m.dueDate ? ` (due ${m.dueDate})` : ""}`), "");
  if (input.latestDraft) lines.push(`## Draft v${input.latestDraft.version}`, "", esc(input.latestDraft.body), "");
  if (input.feedback.length) {
    lines.push("## Reviewer feedback", "");
    for (const f of input.feedback) lines.push(`- **${f.reviewer}** (${f.createdAt}${f.draftVersion ? `, on draft v${f.draftVersion}` : ""}): ${esc(f.body)}`);
    lines.push("");
  }
  lines.push(...section("Final output", p.finalOutput));
  lines.push("---", "_Sources marked UNVERIFIED or REQUIRES_UPDATE must be checked against an authoritative copy before this work is relied on._", "");
  return lines.join("\n");
}

export function auditReportToMarkdown(input: {
  organization: { name: string; isFictional: boolean };
  system: { name: string; businessPurpose: string; lifecycleStage: string; responsibleOwner: string; jurisdiction: string };
  classification: ScreeningResult | null;
  classificationDate: string | null;
  impactAssessment: Record<string, string> | null;
  obligations: { provision: string; obligation: string; actor: string; implementationStatus: string; verificationStatus: string; evidence: string; openQuestion: string; deadline: string | null }[];
  controls: { description: string; status: string; evidence: string; testingMethod: string }[];
  gaps: Gap[];
  sources: SourceLite[];
  preparedOn: string;
}): string {
  const L: string[] = [];
  L.push(`# Draft AI audit report — ${input.system.name}`, "");
  L.push("> **DRAFT FOR INTERNAL REVIEW.** This report is generated from records in a local study environment. It is not an audit opinion, a certification or a statement that the organisation is compliant or non-compliant with any law. All findings require independent legal review.", "");
  if (input.organization.isFictional) L.push(`> The organisation (${input.organization.name}) is fictional and used for teaching.`, "");
  L.push("## 1. Scope", "", `- Organisation: ${input.organization.name}`, `- System: ${input.system.name}`, `- Purpose: ${input.system.businessPurpose}`, `- Jurisdiction(s): ${input.system.jurisdiction}`, `- Lifecycle stage: ${input.system.lifecycleStage}`, `- Responsible owner: ${input.system.responsibleOwner || "not recorded"}`, `- Prepared on: ${input.preparedOn}`, "");
  L.push("## 2. Assumptions", "", "- The records in the obligations matrix, control register and impact assessment are complete and accurate as entered.", "- Legal sources are read as recorded in the library on the preparation date; statuses other than VERIFIED have not been checked.", "- No testing of the system itself was performed; findings concern documentation and records only.", "");
  L.push("## 3. Regulatory classification (screening)", "");
  if (input.classification) {
    const c = input.classification;
    L.push(`Screening recorded ${input.classificationDate} with ruleset \`${c.rulesetVersion}\`.`, "", `- Applicability: ${INDICATION_LABELS[c.applicability]}`, `- Prohibited practices: ${INDICATION_LABELS[c.prohibited.status]}`, `- High-risk: ${INDICATION_LABELS[c.highRisk.status]}${c.highRisk.route ? ` (${c.highRisk.route})` : ""}`, `- Outstanding factual questions: ${c.outstandingQuestions.length}`, "", `_${c.disclaimer}_`, "");
  } else L.push("_No screening recorded._", "");
  L.push("## 4. Findings", "");
  if (input.gaps.length) {
    L.push("| Severity | Finding |", "|---|---|");
    for (const g of input.gaps) L.push(`| ${g.severity} | ${g.message.replace(/\|/g, "\\|")} |`);
    L.push("");
  } else L.push("_No gaps detected in the recorded data. This does not mean no gaps exist._", "");
  L.push("## 5. Evidence", "", "| Control | Status | Testing method | Evidence recorded |", "|---|---|---|---|");
  for (const c of input.controls) L.push(`| ${c.description.replace(/\|/g, "\\|")} | ${c.status} | ${c.testingMethod || "—"} | ${c.evidence || "**none**"} |`);
  L.push("");
  L.push("## 6. Risk assessment", "");
  if (input.impactAssessment) {
    for (const [k, v] of Object.entries(input.impactAssessment)) L.push(`**${k}.** ${v?.trim() ? esc(v) : "_not completed_"}`, "");
  } else L.push("_No impact assessment recorded._", "");
  L.push("## 7. Obligations matrix (summary)", "", "| Provision | Actor | Status | Basis | Deadline |", "|---|---|---|---|---|");
  for (const o of input.obligations) L.push(`| ${o.provision} | ${o.actor} | ${o.implementationStatus} | ${o.verificationStatus} | ${o.deadline ?? "—"} |`);
  L.push("");
  L.push("## 8. Recommendations", "");
  const highs = input.gaps.filter((g) => g.severity === "high");
  if (highs.length) L.push(...highs.slice(0, 10).map((g) => `- Address: ${g.message}`), "");
  L.push("- Resolve every open legal or factual question listed in the findings before relying on the classification.", "- Re-verify every legal source not marked VERIFIED.", "");
  L.push("## 9. Limitations", "", "- Generated mechanically from recorded data; it cannot detect issues that were never recorded.", "- No interviews, system testing or document inspection were performed.", "- Application dates reflect the sources as checked on the preparation date and may change.", "");
  L.push("## 10. Items requiring independent legal review", "");
  const openQs = input.obligations.filter((o) => o.openQuestion.trim());
  if (openQs.length) L.push(...openQs.map((o) => `- ${o.provision}: ${o.openQuestion}`));
  L.push("- The screening classification and every applicability rationale.", "");
  L.push("## Sources", "", ...input.sources.map(sourceLine), "");
  return L.join("\n");
}

export function journalToMarkdown(entries: { createdAt: string; studied: string; struggles: string; nextSteps: string }[], context: { generatedAt: string; summaryLines: string[] }): string {
  const L = ["# Learning journal (generated)", "", `Generated ${context.generatedAt} from the local database. Do not edit this file — it is regenerated.`, "", "## Current state", "", ...context.summaryLines.map((l) => `- ${l}`), "", "## Entries (newest first)", ""];
  if (!entries.length) L.push("_No journal entries recorded yet._");
  for (const e of entries) {
    L.push(`### ${e.createdAt.slice(0, 16).replace("T", " ")}`, "", `**Studied:** ${esc(e.studied)}`, "");
    if (e.struggles.trim()) L.push(`**Struggled with:** ${esc(e.struggles)}`, "");
    if (e.nextSteps.trim()) L.push(`**Next:** ${esc(e.nextSteps)}`, "");
  }
  return L.join("\n");
}

export function safeFilename(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "export";
}
