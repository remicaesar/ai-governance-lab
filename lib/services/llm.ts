/**
 * Optional model integration — DISABLED in this release.
 *
 * The application must work fully without a model. Any future feature that
 * calls a model (for example, rubric-based feedback on written work) must go
 * through this interface so that:
 *   1. it is off unless explicitly configured,
 *   2. the exact data sent off the machine is documented (docs/ARCHITECTURE.md),
 *   3. every stored output records that a model produced it (feedbackSource =
 *      "model") — the app never presents model output as human feedback, and
 *      never shows an AI grade when no model was called.
 *
 * No code path in this release calls a remote model. `getModelService()`
 * always returns the disabled implementation, even if ANTHROPIC_API_KEY is set,
 * because no reviewed integration exists yet.
 */

export type ModelStatus = { enabled: false; reason: string } | { enabled: true; provider: string; model: string };

export interface ModelService {
  status(): ModelStatus;
  /** Rubric feedback on a written answer. Throws when disabled. */
  rubricFeedback(input: { prompt: string; answer: string; rubric: { id: string; criterion: string; description: string }[] }): Promise<never>;
}

class DisabledModelService implements ModelService {
  status(): ModelStatus {
    const keyPresent = Boolean(process.env.ANTHROPIC_API_KEY);
    return {
      enabled: false,
      reason: keyPresent
        ? "An API key is present in the environment, but no model integration is implemented in this release, so nothing is sent."
        : "No model integration is configured. All features work locally without one.",
    };
  }
  async rubricFeedback(_input: Parameters<ModelService["rubricFeedback"]>[0]): Promise<never> {
    void _input;
    throw new Error("Model-assisted feedback is disabled. Use the rubric for self-assessment or record manual feedback.");
  }
}

export function getModelService(): ModelService {
  return new DisabledModelService();
}
