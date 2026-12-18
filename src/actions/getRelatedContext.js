import { getRelatedContext } from '../adapters/teamworkGraph.js';
import { toErrorResponse, validateIssueKey } from './errors.js';

/**
 * Extract Jira cloud ID from Forge invocation context.
 * Order of precedence:
 *   (a) context.installation.contexts[] - find entry with resourceOwner === 'jira'
 *   (b) parse context.installContext ARI: ari:cloud:jira::site/<cloudId>
 *   (c) null (caller will fall back to serverInfo)
 */
export function extractJiraCloudId(context) {
  // (a) Structured installation contexts (preferred)
  const contexts = context?.installation?.contexts;
  if (Array.isArray(contexts)) {
    const jiraContext = contexts.find(c => c.resourceOwner === 'jira' && c.cloudId);
    if (jiraContext?.cloudId) {
      console.log('[Preflight] Resolved Jira cloudId from installation.contexts');
      return jiraContext.cloudId;
    }
  }

  // (b) Parse installContext ARI string
  const installContext = context?.installContext;
  if (typeof installContext === 'string') {
    // Format: ari:cloud:jira::site/<cloudId> or ari:cloud:confluence::site/<cloudId>
    const match = installContext.match(/^ari:cloud:(?:jira|confluence)::site\/([^/]+)/);
    if (match?.[1]) {
      console.log('[Preflight] Resolved Jira cloudId from installContext ARI');
      return match[1];
    }
  }

  console.log('[Preflight] No cloudId in context; will fall back to serverInfo');
  return null;
}

export async function handler(payload, context) {
  const { issueKey } = payload || {};

  const invalid = validateIssueKey(issueKey);
  if (invalid) return invalid;

  const cloudId = extractJiraCloudId(context);

  try {
    return await getRelatedContext(issueKey.trim(), cloudId);
  } catch (err) {
    return toErrorResponse(err);
  }
}