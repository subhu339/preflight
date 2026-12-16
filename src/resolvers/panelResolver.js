/**
 * Panel resolver — called by the Forge UI Kit frontend (src/frontend/panel).
 * Provides data for the Preflight issue panel in Jira.
 */
import Resolver from '@forge/resolver';
import { fetchIssue, fetchRemoteLinks, fetchPullRequests } from '../adapters/jira.js';
import { findSpecsForIssue } from '../adapters/confluence.js';
import { buildPack, annotateSpecStaleness } from '../core/buildPack.js';
import { mergeSettings } from '../core/defaults.js';
import { kvs as storage } from '@forge/kvs';
import { findLastDescriptionChange } from '../core/staleness.js';

const resolver = new Resolver();

resolver.define('getReadiness', async ({ context }) => {
  // The issue key is at context.platformContext.issueKey (flat, from platform context)
  // or context.extension.issue.key (nested, from UI Kit extension data).
  // Try both paths so the panel works regardless of which Forge runtime version delivers it.
  const issueKey =
    (context.platformContext && context.platformContext.issueKey) ||
    (context.extension && context.extension.issue && context.extension.issue.key);
  if (!issueKey) {
    return { error: 'NO_ISSUE_KEY', message: 'No issue key in context' };
  }

  try {
    const rawSettings = await storage.get('preflight-settings').catch(() => null);
    const settings = mergeSettings(rawSettings);

    const [issue, remoteLinks] = await Promise.all([
      fetchIssue(issueKey),
      fetchRemoteLinks(issueKey),
    ]);

    const prs = await fetchPullRequests(issue.id || '', issueKey).catch(() => []);
    const rawSpecs = await findSpecsForIssue(remoteLinks, issue.descriptionText, issueKey);
    const lastDescChange = findLastDescriptionChange(issue.changelog);
    const specs = annotateSpecStaleness(rawSpecs, issue, lastDescChange, settings.staleDays);
    const pack = buildPack({ issue, remoteLinks, prs, specs, settings, detail: 'brief' });

    return {
      issueKey,
      verdict: pack.verdict.band,
      score: pack.verdict.score,
      reasons: pack.verdict.reasons,
      flags: pack.verdict.flags,
      acFound: pack.acceptanceCriteria.found,
      acItemCount: pack.acceptanceCriteria.items.length,
      vagueItemCount: pack.acceptanceCriteria.vagueItems.length,
      specCount: pack.specs.length,
      blockerCount: pack.blockers.filter(b => !b.resolved).length,
      prCount: pack.pullRequests.length,
      decisionCount: pack.decisions.length,
      unansweredCount: pack.unansweredQuestions.length,
    };
  } catch (err) {
    return {
      error: err.status === 404 ? 'NOT_FOUND' : 'ERROR',
      message: err.message,
    };
  }
});

export const handler = resolver.getDefinitions();
