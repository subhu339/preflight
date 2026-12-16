/**
 * checkReadyToShip action handler.
 * Returns a verdict, score, and AC checklist for a Jira issue.
 */
import { fetchIssue, fetchRemoteLinks, fetchPullRequests, fetchBlockers } from '../adapters/jira.js';
import { findSpecsForIssue } from '../adapters/confluence.js';
import { buildPack, annotateSpecStaleness } from '../core/buildPack.js';
import { mergeSettings } from '../core/defaults.js';
import { kvs as storage } from '@forge/kvs';
import { findLastDescriptionChange } from '../core/staleness.js';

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
    const blockers = await fetchBlockers(key, 2).catch(() => []);
    const rawSpecs = await findSpecsForIssue(remoteLinks, issue.descriptionText, key);
    const lastDescChange = findLastDescriptionChange(issue.changelog, issue.created || null);
    const specs = annotateSpecStaleness(rawSpecs, issue, lastDescChange, settings.staleDays);

    const pack = buildPack({ issue, remoteLinks, prs, specs, blockers, settings, detail: 'full' });

    // Build AC checklist
    const acItems = pack.acceptanceCriteria.items.map(item => {
      const isVague = pack.acceptanceCriteria.vagueItems.some(v => v.text === item);
      return { text: item, vague: isVague, checked: false };
    });

    return {
      issueKey: key,
      verdict: pack.verdict.band,
      score: pack.verdict.score,
      reasons: pack.verdict.reasons,
      flags: pack.verdict.flags,
      acChecklist: acItems,
      pullRequests: pack.pullRequests,
      blockers: pack.blockers,
      limits: pack.limits,
    };
  } catch (err) {
    console.error('[Preflight] checkReadyToShip error:', err.stack || err);
    return { error: err.status === 404 ? 'NOT_FOUND' : 'JIRA_ERROR', message: err.message };
  }
}
