/**
 * R11 – NO_DESCRIPTION
 * Fires when the ticket has no description at all (or only whitespace).
 * This is the most basic check and should fire first.
 */
export function r11(pack, _settings) {
  const desc = pack.issue && pack.issue.descriptionText;
  if (typeof desc === 'string' && desc.trim().length > 0) return null;

  return {
    id: 'R11_NO_DESCRIPTION',
    severity: 'high',
    penalty: 30,
    message: `${pack.issue.key} has no description. Without a description there is nothing to build or review.`,
    evidence: [{ label: pack.issue.key, url: pack.issue.url }],
    suggestedAction: 'Add a description that explains what this ticket is about, what the expected behaviour is, and the acceptance criteria.',
  };
}
