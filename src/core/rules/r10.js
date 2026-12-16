/**
 * R10 – SCOPE_CHANGE_AFTER_START
 * Fires when the ticket description changed after work began (after the
 * first transition to an "in progress" / indeterminate status).
 */
export function r10(pack, _settings) {
  if (!pack.scopeChangedAfterStart) return null;

  return {
    id: 'R10_SCOPE_CHANGE_AFTER_START',
    severity: 'medium',
    penalty: 10,
    message: `The description of ${pack.issue.key} was changed after work started. Requirements may have shifted.`,
    evidence: [{ label: pack.issue.key, url: pack.issue.url }],
    suggestedAction: 'Review the description change with the team to confirm scope is still correct.',
  };
}
