/**
 * getContextPack action handler.
 * Returns the full ContextPack for a Jira issue.
 */
import { fetchIssue, fetchRemoteLinks, fetchPullRequests, fetchBlockers } from '../adapters/jira.js';
import { findSpecsForIssue } from '../adapters/confluence.js';
import { buildPack, annotateSpecStaleness } from '../core/buildPack.js';
import { mergeSettings } from '../core/defaults.js';
import { kvs as storage } from '@forge/kvs';
import { findLastDescriptionChange } from '../core/staleness.js';

export async function handler(payload) {
  const { issueKey, detail = 'full' } = payload || {};

  if (!issueKey || typeof issueKey !== 'string') {
    return { error: 'INVALID_INPUT', message: 'issueKey is required' };
  }

  const key = issueKey.trim().toUpperCase();

  try {
    // Load settings
    const rawSettings = await storage.get('preflight-settings').catch(() => null);
    const settings = mergeSettings(rawSettings);

    // Parallel fetch: issue and remote links
    const [issue, remoteLinks] = await Promise.all([
      fetchIssue(key),
      fetchRemoteLinks(key),
    ]);

    // Pull requests (best effort)
    const prs = await fetchPullRequests(issue.id || '', key).catch(() => []);

    // Specs
    const rawSpecs = await findSpecsForIssue(remoteLinks, issue.descriptionText, key);
    const lastDescChange = findLastDescriptionChange(issue.changelog, issue.created || null);
    const specs = annotateSpecStaleness(rawSpecs, issue, lastDescChange, settings.staleDays);

    // Blockers (best effort — R05 needs them in the pack)
    const blockers = await fetchBlockers(key, 2).catch(() => []);

    // Build pack
    const pack = buildPack({ issue, remoteLinks, prs, specs, blockers, settings, detail });

    return pack;
  } catch (err) {
    console.error('[Preflight] getContextPack error:', err.stack || err);
    return { error: err.status === 404 ? 'NOT_FOUND' : 'JIRA_ERROR', message: err.message };
  }
}
