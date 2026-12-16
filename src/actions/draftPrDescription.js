/**
 * draftPrDescription action handler.
 * Produces a structured PR description from a Jira ticket.
 * Deterministic — no LLM calls.
 */
import { fetchIssue, fetchRemoteLinks, fetchPullRequests } from '../adapters/jira.js';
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
    const rawSpecs = await findSpecsForIssue(remoteLinks, issue.descriptionText, key);
    const lastDescChange = findLastDescriptionChange(issue.changelog, issue.created || null);
    const specs = annotateSpecStaleness(rawSpecs, issue, lastDescChange, settings.staleDays);
    const pack = buildPack({ issue, remoteLinks, prs, specs, settings, detail: 'brief' });

    // Build the PR description markdown
    const lines = [];

    lines.push(`## ${key}: ${issue.summary}`);
    lines.push('');
    lines.push(`**Jira:** [${key}](${issue.url})`);
    if (specs.length > 0) {
      lines.push(`**Spec:** ${specs.map(s => `[${s.title}](${s.url})`).join(', ')}`);
    }
    lines.push('');

    lines.push('### What this PR does');
    lines.push(issue.descriptionText
      ? issue.descriptionText.split('\n').slice(0, 5).join('\n')
      : '_No description provided._');
    lines.push('');

    if (pack.acceptanceCriteria.found && pack.acceptanceCriteria.items.length > 0) {
      lines.push('### Acceptance criteria checklist');
      for (const item of pack.acceptanceCriteria.items) {
        lines.push(`- [ ] ${item}`);
      }
      lines.push('');
    }

    if (pack.verdict.flags.length > 0) {
      const highFlags = pack.verdict.flags.filter(f => f.severity === 'high');
      if (highFlags.length > 0) {
        lines.push('### ⚠ Risk flags');
        for (const f of highFlags) {
          lines.push(`- **${f.id}**: ${f.message}`);
        }
        lines.push('');
      }
    }

    lines.push('### Testing');
    lines.push('- [ ] Unit tests added / updated');
    lines.push('- [ ] Manual smoke test completed');
    lines.push('- [ ] Acceptance criteria verified');
    lines.push('');

    if (pack.decisions.length > 0) {
      lines.push('### Key decisions');
      for (const d of pack.decisions.slice(0, 3)) {
        lines.push(`- ${d.text.slice(0, 150)}${d.text.length > 150 ? '…' : ''} — _${d.author}, ${d.date ? d.date.slice(0, 10) : ''}_`);
      }
      lines.push('');
    }

    return {
      issueKey: key,
      markdown: lines.join('\n'),
      verdict: pack.verdict.band,
      score: pack.verdict.score,
    };
  } catch (err) {
    return { error: err.status === 404 ? 'NOT_FOUND' : 'JIRA_ERROR', message: err.message };
  }
}
