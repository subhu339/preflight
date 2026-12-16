/**
 * Readiness scoring: aggregate flag penalties into a score and band.
 *
 * Band rules:
 *   READY     : score >= 80 AND no high-severity flag
 *   CAUTION   : (score >= 80 AND any high flag) OR (50 <= score <= 79)
 *   NOT_READY : score < 50
 */

/**
 * Compute the readiness result from a list of fired flags.
 *
 * @param {Array<{ id: string, severity: string, penalty: number, message: string }>} flags
 * @returns {{ score: number, band: 'READY' | 'CAUTION' | 'NOT_READY', reasons: string[] }}
 */
export function computeReadiness(flags) {
  if (!Array.isArray(flags)) flags = [];

  const totalPenalty = flags.reduce((sum, f) => sum + (f.penalty || 0), 0);
  const score = Math.max(0, 100 - totalPenalty);

  const hasHigh = flags.some(f => f.severity === 'high');

  let band;
  if (score >= 80 && !hasHigh) {
    band = 'READY';
  } else if (score < 50) {
    band = 'NOT_READY';
  } else {
    band = 'CAUTION';
  }

  // Top 3 flags by penalty (highest first) as short reason sentences
  const sorted = [...flags].sort((a, b) => (b.penalty || 0) - (a.penalty || 0));
  const reasons = sorted.slice(0, 3).map(f => f.message || f.id);

  return { score, band, reasons };
}
