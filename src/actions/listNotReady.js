/**
 * listNotReady action handler.
 * Lists open tickets in a project/sprint that are NOT_READY, worst first.
 * Concurrency: 4 at a time, capped at 10 tickets, always uses brief detail.
 */
import { searchIssues, fetchRemoteLinks, fetchPullRequests } from '../adapters/jira.js';
import { findSpecsForIssue } from '../adapters/confluence.js';
import { buildPack, annotateSpecStaleness } from '../core/buildPack.js';
import { mergeSettings } from '../core/defaults.js';
import { findLastDescriptionChange } from '../core/staleness.js';
import { kvs as storage } from '@forge/kvs';

const CONCURRENCY = 4;

export async function handler(payload) {
  const { projectKey, limit = 10, sprint } = payload || {};

  if (!projectKey || typeof projectKey !== 'string') {
    return { error: 'INVALID_INPUT', message: 'projectKey is required' };
  }

  const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 15);
  const proj = projectKey.trim().toUpperCase();

  try {
    const rawSettings = await storage.get('preflight-settings').catch(() => null);
    const settings = mergeSettings(rawSettings);

    // Build JQL
    let jql = `project = "${proj}" AND statusCategory != done AND statusCategory != undefined`;
    if (sprint) {
      jql += ` AND sprint = "${sprint}"`;
    }
    jql += ' ORDER BY priority DESC, updated DESC';

    // Fetch candidate issues (fetch more than limit to find the worst ones)
    const candidates = await searchIssues(
      jql,
      ['summary', 'status', 'assignee', 'priority', 'description'],
      Math.min(safeLimit * 3, 30),
    );

    // Score each candidate in concurrency-4 batches
    const results = [];
    for (let i = 0; i < candidates.length; i += CONCURRENCY) {
      const batch = candidates.slice(i, i + CONCURRENCY);
      const scored = await Promise.all(batch.map(issue => scoreIssue(issue, settings)));
      results.push(...scored.filter(Boolean));
    }

    // Sort by score ascending (worst first), take top safeLimit
    results.sort((a, b) => a.score - b.score);
    const top = results.slice(0, safeLimit);

    return {
      projectKey: proj,
      sprint: sprint || null,
      tickets: top,
      total: top.length,
      message: top.length === 0
        ? `All open tickets in ${proj} appear ready.`
        : `${top.length} ticket${top.length > 1 ? 's are' : ' is'} not ready in ${proj}.`,
    };
  } catch (err) {
    return { error: 'SEARCH_ERROR', message: err.message };
  }
}

async function scoreIssue(issueSummary, settings) {
  try {
    // issueSummary has: key, summary, status, statusCategory, assignee, priority, descriptionText
    // We need a lightweight issue shape compatible with buildPack
    const issue = {
      key: issueSummary.key,
      summary: issueSummary.summary,
      descriptionText: issueSummary.descriptionText || '',
      status: issueSummary.status,
      statusCategory: issueSummary.statusCategory,
      assignee: issueSummary.assignee,
      priority: issueSummary.priority,
      labels: [],
      issueType: 'Task',
      url: `https://your-site.atlassian.net/browse/${issueSummary.key}`,
      comments: [],
      changelog: [],
    };

    const remoteLinks = await fetchRemoteLinks(issue.key).catch(() => []);
    const prs = await fetchPullRequests('', issue.key).catch(() => []);
    const rawSpecs = await findSpecsForIssue(remoteLinks, issue.descriptionText, issue.key).catch(() => []);
    const specs = annotateSpecStaleness(rawSpecs, issue, null, settings.staleDays);

    const pack = buildPack({ issue, remoteLinks, prs, specs, settings, detail: 'brief' });

    return {
      issueKey: issue.key,
      summary: issue.summary,
      status: issue.status,
      assignee: issue.assignee,
      score: pack.verdict.score,
      band: pack.verdict.band,
      reasons: pack.verdict.reasons,
      url: issue.url,
    };
  } catch (_err) {
    return null;
  }
}
