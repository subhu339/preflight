import { fetchIssue, fetchRemoteLinksDetailed, fetchPullRequestsDetailed, fetchBlockersDetailed } from '../adapters/jira.js';
import { findSpecsForIssueDetailed } from '../adapters/confluence.js';
import { buildPack, annotateSpecStaleness } from '../core/buildPack.js';
import { mergeSettings } from '../core/defaults.js';
import { kvs as storage } from '@forge/kvs';
import { findLastDescriptionChange } from '../core/staleness.js';

export async function loadContextPack(issueKey, detail = 'full') {
  const rawSettings = await storage.get('preflight-settings').catch(() => null);
  const settings = mergeSettings(rawSettings);

  const warnings = [];
  const restricted = [];
  const missing = [];

  const [issue, remoteLinksResult] = await Promise.all([
    fetchIssue(issueKey),
    fetchRemoteLinksDetailed(issueKey),
  ]);

  if (remoteLinksResult.error) warnings.push(remoteLinksResult.error.message);

  const prsResult = await fetchPullRequestsDetailed(issue.id || '', issueKey)
    .catch(err => ({ prs: [], error: { status: 0, message: err.message }, warnings: [] }));
  if (prsResult.error) warnings.push(prsResult.error.message);

  const blockersResult = await fetchBlockersDetailed(issueKey, 2)
    .catch(err => ({ blockers: [], error: { status: 0, message: err.message }, warnings: [] }));
  if (blockersResult.error) warnings.push(blockersResult.error.message);
  warnings.push(...(blockersResult.warnings || []));

  const specsResult = await findSpecsForIssueDetailed(remoteLinksResult.links, issue.descriptionText, issueKey)
    .catch(err => ({ specs: [], restricted: [], missing: [], warnings: [err.message], partial: true }));

  restricted.push(...specsResult.restricted.map(ref => ({
    pageId: ref.pageId,
    url: ref.url,
    status: ref.status,
  })));
  missing.push(...specsResult.missing.map(ref => ({ pageId: ref.pageId, url: ref.url })));
  warnings.push(...specsResult.warnings);

  const lastDescChange = findLastDescriptionChange(issue.changelog, issue.created || null);
  const specs = annotateSpecStaleness(specsResult.specs, issue, lastDescChange, settings.staleDays);

  const pack = buildPack({
    issue,
    remoteLinks: remoteLinksResult.links,
    prs: prsResult.prs,
    specs,
    blockers: blockersResult.blockers,
    settings,
    detail,
  });

  const coverage = {
    partial: Boolean(warnings.length || restricted.length || missing.length),
    restricted,
    missing,
    truncated: pack.limits?.truncated === true,
    warnings: [...new Set(warnings)],
  };

  return {
    pack: { ...pack, coverage, warnings: coverage.warnings },
    coverage,
  };
}