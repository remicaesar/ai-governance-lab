/**
 * Model integration status for the app (M11.5).
 *
 * The application works fully without a model, and the app server never calls
 * one. The only model integration is the opt-in assist for repository scans,
 * which runs from the command line (`npm run assist`, scripts/assist.ts), off
 * by default: it needs a key stored with `npm run assist:key -- set`, prints
 * the exact request before sending it, and stores what comes back as
 * suggestions labelled model-generated (origin "model") that change nothing
 * until a person accepts one (lib/services/model-assist.ts; docs/ARCHITECTURE.md,
 * "Model assist").
 *
 * Rubric feedback on written work stays disabled: no AI grade is ever produced
 * for open-ended work, and `rubricFeedback` always throws.
 */

export type ModelStatus = { enabled: false; reason: string } | { enabled: true; provider: string; model: string };

export interface ModelService {
  status(): ModelStatus;
  /** Rubric feedback on a written answer. Throws: model grading is not offered. */
  rubricFeedback(input: { prompt: string; answer: string; rubric: { id: string; criterion: string; description: string }[] }): Promise<never>;
}

export const MODEL_ASSIST_NOTE =
  "The app server never calls a model. The opt-in Claude assist for repository scans runs only from the command line (npm run assist), shows the exact request before sending it, and stores its output as model-generated suggestions that change nothing until you accept one.";

class DisabledModelService implements ModelService {
  status(): ModelStatus {
    return { enabled: false, reason: `No model is called from the app; written work is never graded by a model. ${MODEL_ASSIST_NOTE}` };
  }
  async rubricFeedback(_input: Parameters<ModelService["rubricFeedback"]>[0]): Promise<never> {
    void _input;
    throw new Error("Model-assisted feedback is disabled. Use the rubric for self-assessment or record manual feedback.");
  }
}

export function getModelService(): ModelService {
  return new DisabledModelService();
}
