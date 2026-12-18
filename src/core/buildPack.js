/**
 * buildPack — assemble a full ContextPack for a Jira issue.
 *
 * This is the central orchestration function. It calls both adapters,
 * runs all heuristics, and returns a fully-formed ContextPack.
 *
 * It is called by all tool handlers; it must not import @forge/api directly
 * (keep this file unit-testable with mocked adapters).
 */
import { extractAcceptanceCriteria, classifyVagueness } from './ac.js';
import { extractDecisionsFromComments, extractDecisionsFromPages, mergeDecisions, findUnansweredQuestions } from './decisions.js';
import { computeStaleness, findLastDescriptionChange, detectScopeChange } from './staleness.js';
import { runRulesWithDiagnostics } from './rules/index.js';
import { computeReadiness } from './scoring.js';

/**
 * @param {object} opts
 * @param {object} opts.issue          – from jira.fetchIssue()
 * @param {object[]} opts.remoteLinks  – from jira.fetchRemoteLinks()
 * @param {object[]} opts.prs          – from jira.fetchPullRequests()
 * @param {object[]} opts.specs        – from confluence.findSpecsForIssue() with staleness already set
 * @param {object} opts.settings       – merged settings
 * @param {'full'|'brief'} opts.detail
 * @returns {object} ContextPack
 */
export function buildPack({ issue, remoteLinks, prs, specs, blockers: blockersArg, settings, detail = 'full' }) {
  const isBrief = detail === 'brief';

  // Guard every field that could be undefined if the adapter returned a partial object
  const safeIssue = {
    id: issue.id || '',
    key: issue.key || '',
    summary: issue.summary || '',
    descriptionText: issue.descriptionText || '',
    status: issue.status || '',
    statusCategory: issue.statusCategory || 'new',
    assignee: issue.assignee ?? null,
    priority: issue.priority || 'Medium',
    labels: Array.isArray(issue.labels) ? issue.labels : [],
    issueType: issue.issueType || 'Task',
    url: issue.url || '',
    comments: Array.isArray(issue.comments) ? issue.comments : [],
    changelog: Array.isArray(issue.changelog) ? issue.changelog : [],
    issuelinks: Array.isArray(issue.issuelinks) ? issue.issuelinks : [],
    created: issue.created || '',
    updated: issue.updated || '',
  };

  // ── Acceptance Criteria (always computed at full fidelity for scoring) ────
  const acResult = extractAcceptanceCriteria(
    safeIssue.descriptionText,
    settings.acHeadingNames,
  );
  const vagueItems = classifyVagueness(acResult.items, settings.extraVagueWords);

  // ── Decisions (always full set for scoring) ───────────────────────────────
  const specLastModified = specs.length > 0
    ? specs.reduce((latest, s) => {
        if (!latest) return s.lastModified;
        return new Date(s.lastModified) > new Date(latest) ? s.lastModified : latest;
      }, null)
    : null;

  const commentDecisions = extractDecisionsFromComments(safeIssue.comments, specLastModified);
  const pageDecisions = extractDecisionsFromPages(specs, specLastModified);
  const allDecisions = mergeDecisions(commentDecisions, pageDecisions);

  // ── Unanswered questions (full for scoring) ───────────────────────────────
  const unansweredQuestions = findUnansweredQuestions(safeIssue.comments);

  // ── Scope change detection ────────────────────────────────────────────────
  const scopeChangedAfterStart = detectScopeChange(safeIssue.changelog);

  // ── Last description change ───────────────────────────────────────────────
  // Creation-time changelog histories (initial summary/description values) are
  // ignored so a spec that predates the ticket is not treated as stale.
  const lastDescriptionChangeAt = findLastDescriptionChange(
    safeIssue.changelog,
    safeIssue.created || null,
  );

  // ── Blockers (pre-fetched by action handlers; default empty) ─────────────
  const blockers = blockersArg || [];

  // ── Build the scoring pack (always full fidelity — rules must see all data)
  const scoringPack = {
    issue: {
      key: safeIssue.key,
      summary: safeIssue.summary,
      descriptionText: safeIssue.descriptionText,
      status: safeIssue.status,
      statusCategory: safeIssue.statusCategory,
      assignee: safeIssue.assignee,
      priority: safeIssue.priority,
      labels: safeIssue.labels,
      issueType: safeIssue.issueType,
      url: safeIssue.url,
    },
    acceptanceCriteria: {
      found: acResult.found,
      source: acResult.source,
      items: acResult.items,
      vagueItems,
    },
    specs,
    decisions: allDecisions,
    blockers,
    pullRequests: prs,
    unansweredQuestions,
    scopeChangedAfterStart,
    lastDescriptionChangeAt,
    limits: { truncated: false },
  };

  // ── Scoring ───────────────────────────────────────────────────────────────
  const { flags, errors: ruleErrors } = runRulesWithDiagnostics(scoringPack, settings);
  const { score, band, reasons } = computeReadiness(flags);

  // ── Staleness debug notes (surface in the tool result, not only logs) ────
  const stalenessNotes = specs.map(s => {
    const d = s.staleDebug || {};
    return [
      `staleness: spec "${s.title || s.pageId}"`,
      `specLastModified=${d.specLastModified || s.lastModified || ''}`,
      `issueCreated=${d.issueCreated || ''}`,
      `issueUpdated=${d.issueUpdated || ''}`,
      `lastDescChange=${d.lastDescriptionChangeAt === undefined ? lastDescriptionChangeAt : d.lastDescriptionChangeAt}`,
      `staleVsIssue=${s.staleVsIssue}`,
      `staleDays=${s.staleDays}`,
      `reason=${s.staleReason || 'none'}`,
    ].join(' ');
  });
  const notes = [
    `issueCreated=${safeIssue.created || ''}`,
    `issueUpdated=${safeIssue.updated || ''}`,
    `lastDescriptionChange=${lastDescriptionChangeAt || 'none'}`,
    ...stalenessNotes,
  ];

  // ── Apply brief truncation to the response pack (not to scoring data) ─────
  const pack = {
    issue: {
      ...scoringPack.issue,
      descriptionText: isBrief ? undefined : safeIssue.descriptionText,
    },
    acceptanceCriteria: {
      found: acResult.found,
      source: acResult.source,
      items: isBrief ? acResult.items.slice(0, 3) : acResult.items,
      vagueItems: isBrief ? vagueItems.slice(0, 2) : vagueItems,
    },
    specs: isBrief
      ? specs.slice(0, 2).map(s => ({ ...s, excerpt: s.excerpt ? s.excerpt.slice(0, 200) : '' }))
      : specs,
    decisions: isBrief ? allDecisions.slice(0, 3) : allDecisions,
    blockers,
    pullRequests: isBrief ? prs.slice(0, 2) : prs,
    unansweredQuestions: isBrief ? unansweredQuestions.slice(0, 2) : unansweredQuestions,
    scopeChangedAfterStart,
    lastDescriptionChangeAt,
    limits: { truncated: isBrief, notes, ruleErrors },
    verdict: { score, band, reasons, flags: isBrief ? flags.slice(0, 3) : flags },
  };

  return pack;
}

/**
 * Annotate specs with staleness info.
 * Call this after fetching specs and before buildPack.
 *
 * Only description/summary changes make a spec stale — not comments,
 * remote links, label changes, or any other Jira event.
 *
 * @param {object[]} specs
 * @param {object} issue                        – needs issue.created (ISO string)
 * @param {string|null} lastDescriptionChangeAt – from findLastDescriptionChange()
 * @param {number} staleDays
 * @returns {object[]} same array, mutated in place, returned for chaining
 */
export function annotateSpecStaleness(specs, issue, lastDescriptionChangeAt, staleDays) {
  // issue.created is the issue creation date — the baseline for condition (b)
  // when the description has never been changed.
  const issueCreatedAt = issue && issue.created ? issue.created : null;
  const issueUpdatedAt = issue && issue.updated ? issue.updated : null;

  for (const spec of specs) {
    const { staleVsIssue, staleDays: days, staleReason } = computeStaleness(
      spec,
      lastDescriptionChangeAt,
      issueCreatedAt,
      staleDays,
    );
    spec.staleVsIssue = staleVsIssue;
    spec.staleDays    = days;
    spec.staleReason = staleReason;
    spec.staleDebug  = {
      specLastModified: spec.lastModified || '',
      issueCreated: issueCreatedAt || '',
      issueUpdated: issueUpdatedAt || '',
      lastDescriptionChangeAt: lastDescriptionChangeAt || null,
      reason: staleReason || 'none',
    };
  }
  return specs;
}
