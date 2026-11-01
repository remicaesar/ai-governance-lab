import { COMPETENCIES, COMPETENCY_LABELS, type Competency } from "@/lib/models/taxonomy";
import type { AssessedCompetency } from "@/lib/assessment/competency";

/**
 * Two separate measures per competency, never merged:
 *  - assessed: % correct on objective questions in the latest attempt of each quiz
 *  - self-reported: the user's latest 1–5 rating
 */
export function CompetencyBars({ assessed, selfRatings }: { assessed: AssessedCompetency[]; selfRatings: Record<Competency, { rating: number; at: string } | null> }) {
  return (
    <div>
      <div className="overflow-x-auto">
      <table className="table" data-testid="competency-table">
        <thead>
          <tr>
            <th scope="col">Competency</th>
            <th scope="col">Assessed (objective questions)</th>
            <th scope="col">Self-reported</th>
          </tr>
        </thead>
        <tbody>
          {COMPETENCIES.map((c) => {
            const a = assessed.find((x) => x.competency === c)!;
            const s = selfRatings[c];
            return (
              <tr key={c}>
                <th scope="row" className="!normal-case !text-sm !font-medium !text-ink">
                  {COMPETENCY_LABELS[c]}
                </th>
                <td>
                  {a.percent === null ? (
                    <span className="text-xs text-muted">no evidence yet</span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-28 rounded bg-surface-2" role="img" aria-label={`${a.percent}% correct`}>
                        <div className="h-2 rounded bg-accent" style={{ width: `${a.percent}%` }} />
                      </div>
                      <span className="text-xs tabular-nums">
                        {a.percent}% ({a.correct}/{a.answered})
                      </span>
                    </div>
                  )}
                </td>
                <td>
                  {s ? (
                    <span className="text-xs tabular-nums">
                      {s.rating}/5 <span className="text-muted">({s.at.slice(0, 10)})</span>
                    </span>
                  ) : (
                    <span className="text-xs text-muted">not rated</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      <p className="mt-2 text-xs text-muted">Assessed values use only the most recent attempt of each quiz. Self-ratings are recorded on the Progress page. The two are shown side by side and never combined.</p>
    </div>
  );
}
