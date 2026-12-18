import { fetchIssue, fetchRemoteLinks, fetchPullRequests, fetchBlockers } from '../adapters/jira.js';
import { findSpecsForIssue } from '../adapters/confluence.js';
import { buildPack, annotateSpecStaleness } from '../core/buildPack.js';
import { mergeSettings } from '../core/defaults.js';
import { kvs as storage } from '@forge/kvs';
import { findLastDescriptionChange } from '../core/staleness.js';
import { renderAgentBrief } from '../core/agentBrief.js';

export async function handler(payload) {
  const { issueKey } = payload || {};

  if (!issueKey || typeof issueKey !== 'string') {
    return { error: 'INVALID_INPUT', message: 'issueKey is required' };
  }

  const key = issueKey.trim().toUpperCase();

  try {
    const rawSettings = await storage.get('preflight-settings').catch(() => null);
    const settings = mergeSettings(rawSettings);

    const [issue, remoteLinks] = await Promise.all([
      fetchIssue(key),
      fetchRemoteLinks(key),
    ]);

    const prs = await fetchPullRequests(issue.id || '', key).catch(() => []);
    const rawSpecs = await findSpecsForIssue(remoteLinks, issue.descriptionText, key);
    const lastDescChange = findLastDescriptionChange(issue.changelog, issue.created || null);
    const specs = annotateSpecStaleness(rawSpecs, issue, lastDescChange, settings.staleDays);
    const blockers = await fetchBlockers(key, 2).catch(() => []);

    const pack = buildPack({ issue, remoteLinks, prs, specs, blockers, settings, detail: 'full' });

    return {
      issueKey: key,
      markdown: renderAgentBrief(pack, key),
      verdict: pack.verdict.band,
      score: pack.verdict.score,
    };
  } catch (err) {
    return { error: err.status === 404 ? 'NOT_FOUND' : 'JIRA_ERROR', message: err.message };
  }
}