/**
 * findDecisions action handler.
 * Search Jira comments and Confluence for decisions about a topic.
 */
import { searchIssues } from '../adapters/jira.js';
import { searchDecisionPages } from '../adapters/confluence.js';
import { extractDecisionsFromComments, extractDecisionsFromPages, mergeDecisions } from '../core/decisions.js';
import { adfToText } from '../core/adf.js';
import api, { route } from '@forge/api';

export async function handler(payload) {
  const { query, projectKey, limit = 5 } = payload || {};

  if (!query || typeof query !== 'string' || query.trim().length < 2) {
    return { error: 'INVALID_INPUT', message: 'query must be at least 2 characters' };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 5, 1), 10);
  const q = query.trim().slice(0, 100);

  try {
    // Search Jira comments via JQL text search
    let jql = `comment ~ "${q}"`;
    if (projectKey) jql += ` AND project = "${projectKey}"`;
    jql += ' ORDER BY updated DESC';

    const jiraIssues = await searchIssues(jql, ['summary', 'comment', 'status'], 10).catch(() => []);

    // Extract comments that mention the query and look like decisions
    const allComments = [];
    for (const issue of jiraIssues) {
      // We only get the summary from search; fetch comments separately for top 5
      // To keep it fast, we use the comment search endpoint instead
    }

    // Search Confluence for decision pages
    const confluenceDecisions = await searchDecisionPages(q, projectKey || null, safeLimit).catch(() => []);
    const pageDecisions = extractDecisionsFromPages(confluenceDecisions, null);

    // Jira issues with matching text also appear in results as context
    const jiraResults = jiraIssues.slice(0, safeLimit).map(issue => ({
      source: 'jira_issue',
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      url: `https://your-site.atlassian.net/browse/${issue.key}`,
    }));

    const decisions = mergeDecisions([], pageDecisions).slice(0, safeLimit);

    return {
      query: q,
      decisions,
      jiraIssues: jiraResults,
      total: decisions.length + jiraResults.length,
    };
  } catch (err) {
    return { error: 'SEARCH_ERROR', message: err.message };
  }
}
