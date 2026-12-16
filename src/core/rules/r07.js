/**
 * R07 – NO_PULL_REQUEST
 * Fires when the ticket is in progress (indeterminate status category)
 * but has no linked pull request.
 */
export function r07(pack, _settings) {
  const issue = pack.issue;
  if (!issue) return null;
  if (issue.statusCategory !== 'indeterminate') return null;
  if (Array.isArray(pack.pullRequests) && pack.pullRequests.length > 0) return null;

  return {
    id: 'R07_NO_PULL_REQUEST',
    severity: 'low',
    penalty: 5,
    message: `${issue.key} is in progress but has no linked pull request.`,
    evidence: [{ label: issue.key, url: issue.url }],
    suggestedAction: 'Link the pull request to the Jira ticket so reviewers can find it.',
  };
}
