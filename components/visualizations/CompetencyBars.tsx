import { scaleLinear } from "@visx/scale";
import { COMPETENCIES, COMPETENCY_LABELS, type Competency } from "@/lib/models/taxonomy";
import type { AssessedCompetency } from "@/lib/assessment/competency";

/** Below this share of correct answers a competency is listed for revision (lib/assessment/competency.ts). */
const REVISION_THRESHOLD = 70;

/**
 * Two separate measures per competency, never merged:
 *  - assessed: % correct on objective questions in the latest attempt of each quiz,
 *    drawn on a 0-100% scale (visx) with the 70% revision line marked
 *  - self-reported: the user's latest 1–5 rating
 */
export function CompetencyBars({ assessed, selfRatings }: { assessed: AssessedCompetency[]; selfRatings: Record<Competency, { rating: number; at: string } | null> }) {
  const x = scaleLinear<number>({ domain: [0, 100], range: [0, 100] });
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="table" data-testid="competency-table">
          <thead>
            <tr>
              <th scope="col">Competency</th>
              <th scope="col" className="w-[46%]">
                Assessed <span className="hidden sm:inline">(objective questions)</span>
              </th>
              <th scope="col" className="text-right">
                Self-rated
              </th>
            </tr>
          </thead>
          <tbody>
            {COMPETENCIES.map((c) => {
              const a = assessed.find((x) => x.competency === c)!;
              const s = selfRatings[c];
              const below = a.percent !== null && a.percent < REVISION_THRESHOLD;
              return (
                <tr key={c}>
                  <th scope="row" className="!border-rule !py-2.5 !text-[13px] !whitespace-normal !text-ink">
                    {COMPETENCY_LABELS[c]}
                  </th>
                  <td className="align-middle">
                    <div className="flex items-center gap-2.5">
                      <svg
                        width="100%"
                        height="12"
                        className="min-w-16 flex-1"
                        role="img"
                        aria-label={a.percent === null ? "No evidence yet" : `${a.percent}% correct; revision line at ${REVISION_THRESHOLD}%`}
                      >
                        <rect width="100%" height="12" rx="2" fill="var(--track)" />
                        {a.percent !== null ? <rect width={`${x(a.percent)}%`} height="12" rx="2" fill={below ? "var(--text)" : "var(--accent)"} /> : null}
                        <line x1={`${x(REVISION_THRESHOLD)}%`} x2={`${x(REVISION_THRESHOLD)}%`} y1="0" y2="12" stroke="var(--muted)" strokeWidth="1" strokeDasharray="2 2" />
                      </svg>
                      <span className="num w-24 shrink-0 text-right text-xs">
                        {a.percent === null ? (
                          <span className="text-muted">no evidence yet</span>
                        ) : (
                          <>
                            {a.percent}%{" "}
                            <span className="text-muted">
                              ({a.correct}/{a.answered})
                            </span>
                          </>
                        )}
                      </span>
                    </div>
                  </td>
                  <td className="num text-right align-middle text-xs">
                    {s ? (
                      <>
                        {s.rating}/5 <span className="text-muted">({s.at.slice(0, 10)})</span>
                      </>
                    ) : (
                      <span className="text-muted">not rated</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted">
        The dashed line is the {REVISION_THRESHOLD}% revision mark. Assessed values use only the most recent attempt of each quiz; self-ratings are recorded on the Progress page. The two are shown
        side by side and never combined.
      </p>
    </div>
  );
}
