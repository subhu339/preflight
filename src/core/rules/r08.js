/**
 * R08 – DECISION_DRIFT
 * Fires when a decision comment that is newer than the linked spec contains
 * a numeric value that does not appear in the spec text.
 *
 * Tokenization: extract numbers with optional units from both texts and compare.
 * A match requires the same digit string (e.g. "14" in both).
 * This is a heuristic — documented known false-positive case:
 *   If a spec mentions "version 2" and a decision says "2 days", the number "2"
 *   appears in both and the flag will NOT fire even though the contexts differ.
 *   We document this and add a test for it.
 *
 * Penalty: 15 (capped in computeReadiness as a single flag).
 */

/**
 * Extract all numeric tokens from a string.
 * Returns an array of number strings, e.g. ["14", "30", "2.5"].
 * @param {string} text
 * @returns {string[]}
 */
export function extractNumericTokens(text) {
  if (!text || typeof text !== 'string') return [];
  const matches = text.match(/\b\d+(\.\d+)?\b/g);
  return matches ? [...new Set(matches)] : [];
}

/**
 * @param {object} pack
 * @param {object} _settings
 * @returns {object|null}
 */
export function r08(pack, _settings) {
  const decisions = pack.decisions || [];
  const specs = pack.specs || [];

  // Only consider decisions newer than the most recent spec
  const driftDecisions = decisions.filter(d => d.newerThanSpec);
  if (driftDecisions.length === 0) return null;

  // Combine all spec text into one blob
  const specText = specs.map(s => s.excerpt || '').join(' ');
  const specNumbers = new Set(extractNumericTokens(specText));

  // Find decisions that contain a number NOT in the spec text
  const drifted = driftDecisions.filter(d => {
    const decisionNumbers = extractNumericTokens(d.text);
    // If the decision has numbers, at least one must be absent from the spec
    if (decisionNumbers.length === 0) return false;
    return decisionNumbers.some(n => !specNumbers.has(n));
  });

  if (drifted.length === 0) return null;

  const first = drifted[0];
  const newNumbers = extractNumericTokens(first.text).filter(n => !specNumbers.has(n));

  return {
    id: 'R08_DECISION_DRIFT',
    severity: 'high',
    penalty: 15,
    message: `A decision by ${first.author} (${first.date ? first.date.slice(0, 10) : 'unknown date'}) contains "${newNumbers[0]}" which does not appear in the linked spec. The spec may be out of date.`,
    evidence: [
      { label: `Decision by ${first.author}`, url: first.url || '' },
      ...(specs[0] ? [{ label: specs[0].title, url: specs[0].url }] : []),
    ],
    suggestedAction: `Verify the value "${newNumbers[0]}" against the spec "${specs[0] ? specs[0].title : 'linked spec'}" and update whichever is wrong.`,
  };
}
