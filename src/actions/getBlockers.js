/**
 * getBlockers action handler.
 * Returns the dependency chain blocking a ticket, up to maxDepth levels.
 */
import { fetchBlockers } from '../adapters/jira.js';

export async function handler(payload) {
  const { issueKey, maxDepth = 2 } = payload || {};

  if (!issueKey || typeof issueKey !== 'string') {
    return { error: 'INVALID_INPUT', message: 'issueKey is required' };
  }

  const key = issueKey.trim().toUpperCase();
  const depth = Math.min(Math.max(Number(maxDepth) || 2, 1), 3);

  try {
    const blockers = await fetchBlockers(key, depth, 0);

    const openCount = countOpen(blockers);

    return {
      issueKey: key,
      blockers,
      openCount,
      message: openCount === 0
        ? `No open blockers found for ${key}.`
        : `${openCount} open blocker${openCount > 1 ? 's' : ''} found for ${key}.`,
    };
  } catch (err) {
    return { error: err.status === 404 ? 'NOT_FOUND' : 'JIRA_ERROR', message: err.message };
  }
}

function countOpen(blockers) {
  let count = 0;
  for (const b of blockers) {
    if (!b.resolved) count++;
    if (Array.isArray(b.children)) count += countOpen(b.children);
  }
  return count;
}
