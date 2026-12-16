/**
 * R01 – NO_ACCEPTANCE_CRITERIA
 * Fires when no acceptance criteria were found in the issue.
 */
export function r01(pack, _settings) {
  if (!pack.acceptanceCriteria || !pack.acceptanceCriteria.found) {
    return {
      id: 'R01_NO_ACCEPTANCE_CRITERIA',
      severity: 'high',
      penalty: 25,
      message: 'No acceptance criteria found. Add an "Acceptance Criteria" section to the ticket description.',
      evidence: [{ label: pack.issue.key, url: pack.issue.url }],
      suggestedAction: 'Add a clear "Acceptance Criteria" section with specific, verifiable items.',
    };
  }
  return null;
}
