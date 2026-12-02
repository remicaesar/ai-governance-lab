// Our "AI engine": weighted averages over the last 28 days. No model is involved.
export const AI_ENABLED = true;
const RISK_LEVEL = 0.8;

export function aiScore(dailySales: number[]): number {
  const weights = dailySales.map((_, i) => i + 1);
  const total = weights.reduce((a, b) => a + b, 0);
  return dailySales.reduce((sum, s, i) => sum + s * weights[i], 0) / total;
}

export function stockAlert(dailySales: number[], capacity: number): boolean {
  return aiScore(dailySales) / capacity > RISK_LEVEL;
}
