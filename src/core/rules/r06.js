/**
 * R06 – UNASSIGNED
 * Fires when the ticket has no assignee and is not in a "new" (backlog) status.
 */
export function r06(pack, _settings) {
  const issue = pack.issue;
  if (!issue) return null;
  if (issue.assignee !== null && issue.assignee !== undefined && issue.assignee !== '') return null;
  // Don't flag unassigned if still in backlog/new
  if (issue.statusCategory === 'new') return null;

  return {
    id: 'R06_UNASSIGNED',
    severity: 'low',
    penalty: 5,
    message: `${issue.key} is in "${issue.status}" status but has no assignee.`,
    evidence: [{ label: issue.key, url: issue.url }],
    suggestedAction: `Assign ${issue.key} to the developer who will implement it.`,
  };
}
