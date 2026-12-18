import { describe, it, expect } from 'vitest';
import {
  computeStaleness,
  findLastDescriptionChange,
  detectScopeChange,
} from '../src/core/staleness.js';
import { buildPack, annotateSpecStaleness } from '../src/core/buildPack.js';
import { mergeSettings } from '../src/core/defaults.js';

// ── computeStaleness (new signature: spec, lastDescChange, issueCreated, days)

describe('computeStaleness', () => {

  // ── The three required new tests ─────────────────────────────────────────

  it('fresh spec created at the same time as the ticket is NOT stale', () => {
    // PFD-1 scenario: spec and ticket created minutes apart, no desc edits
    const spec  = { lastModified: '2026-12-15T10:00:00Z' };
    const r = computeStaleness(spec, null, '2026-12-15T10:05:00Z', 14);
    expect(r.staleVsIssue).toBe(false);
  });

  it('description edited after the spec IS stale (PFD-2 scenario)', () => {
    // Spec created 2026-12-15, description edited 2026-12-16 → stale
    const spec = { lastModified: '2026-12-15T10:00:00Z' };
    const r = computeStaleness(spec, '2026-12-16T09:00:00Z', '2026-12-15T10:00:00Z', 14);
    expect(r.staleVsIssue).toBe(true);
  });

  it('spec 20+ days older than description change IS stale', () => {
    const spec = { lastModified: '2026-11-25T00:00:00Z' }; // 20 days before
    const descChange = '2026-12-15T00:00:00Z';
    const r = computeStaleness(spec, descChange, '2026-11-25T00:00:00Z', 14);
    expect(r.staleVsIssue).toBe(true);
    expect(r.staleDays).toBeGreaterThanOrEqual(20);
  });

  // ── Boundary cases ────────────────────────────────────────────────────────

  it('exactly staleDays old relative to descChange is NOT stale (must be strictly >)', () => {
    // 14 days difference → not stale
    const spec = { lastModified: '2026-12-01T00:00:00Z' };
    const r = computeStaleness(spec, null, '2026-12-15T00:00:00Z', 14);
    expect(r.staleVsIssue).toBe(false);
    expect(r.staleDays).toBe(14);
  });

  it('15 days old is stale when staleDays = 14', () => {
    const spec = { lastModified: '2026-11-30T00:00:00Z' };
    const r = computeStaleness(spec, null, '2026-12-15T00:00:00Z', 14);
    expect(r.staleVsIssue).toBe(true);
    expect(r.staleDays).toBe(15);
  });

  it('no description change and spec is fresh: not stale', () => {
    const spec = { lastModified: '2026-12-14T00:00:00Z' };
    const r = computeStaleness(spec, null, '2026-12-15T00:00:00Z', 14);
    expect(r.staleVsIssue).toBe(false);
  });

  it('no description change and no issueCreatedAt: not stale', () => {
    const spec = { lastModified: '2026-12-14T00:00:00Z' };
    const r = computeStaleness(spec, null, null, 14);
    expect(r.staleVsIssue).toBe(false);
    expect(r.staleDays).toBe(0);
  });

  it('adding a comment or remote link does NOT make spec stale', () => {
    // Simulate: spec and ticket created same day; later a comment was added
    // (which would have advanced the old issue.updated).
    // With the new logic, lastDescriptionChangeAt is null (no desc edits),
    // and issueCreatedAt is the same day as the spec → not stale.
    const spec = { lastModified: '2026-12-15T10:00:00Z' };
    // No description change; creation same day as spec
    const r = computeStaleness(spec, null, '2026-12-15T10:05:00Z', 14);
    expect(r.staleVsIssue).toBe(false);
  });

  it('returns false for missing spec', () => {
    expect(computeStaleness(null, null, null, 14).staleVsIssue).toBe(false);
    expect(computeStaleness({}, null, null, 14).staleVsIssue).toBe(false);
  });

  it('reports which condition made the spec stale', () => {
    const descEdit = computeStaleness(
      { lastModified: '2026-12-15T10:00:00Z' }, '2026-12-16T09:00:00Z', '2026-12-15T10:00:00Z', 14);
    expect(descEdit.staleReason).toBe('desc-change-after-spec');

    const age = computeStaleness(
      { lastModified: '2026-11-30T00:00:00Z' }, null, '2026-12-15T00:00:00Z', 14);
    expect(age.staleReason).toBe('spec-older-than-14d');

    const fresh = computeStaleness(
      { lastModified: '2026-12-15T10:00:00Z' }, null, '2026-12-15T10:05:00Z', 14);
    expect(fresh.staleReason).toBeNull();
  });

  // ── PFD-1 end-to-end shape: spec predates ticket, creation-noise changelog ──

  it('PFD-1 shape: spec created before ticket + creation-time changelog entry → NOT stale', () => {
    const created = '2026-12-15T10:05:00.000Z';
    const spec = { lastModified: '2026-12-15T10:00:00.000Z' }; // spec page made first
    const changelog = [
      { created, items: [{ field: 'summary', fromString: '', toString: 'x' }, { field: 'description', fromString: '', toString: 'y' }] },
      { created: '2026-12-15T10:06:00.000Z', items: [{ field: 'Comment' }] },
      { created: '2026-12-15T10:07:00.000Z', items: [{ field: 'remoteIssueLink' }] },
    ];
    const lastDesc = findLastDescriptionChange(changelog, created);
    expect(lastDesc).toBeNull();
    const r = computeStaleness(spec, lastDesc, created, 14);
    expect(r.staleVsIssue).toBe(false);
    expect(r.staleReason).toBeNull();
  });

  // ── PFD-2 shape: real description edit after the spec → stale ─────────────

  it('PFD-2 shape: description edited after spec (and after creation) → stale', () => {
    const created = '2026-12-15T10:05:00.000Z';
    const spec = { lastModified: '2026-12-15T10:02:00.000Z' };
    const changelog = [
      { created, items: [{ field: 'description', fromString: '', toString: 'v1' }] },
      { created: '2026-12-15T10:20:00.000Z', items: [{ field: 'description', fromString: 'v1', toString: 'v2 — now includes SMS' }] },
    ];
    const lastDesc = findLastDescriptionChange(changelog, created);
    expect(lastDesc).toBe('2026-12-15T10:20:00.000Z');
    const r = computeStaleness(spec, lastDesc, created, 14);
    expect(r.staleVsIssue).toBe(true);
    expect(r.staleReason).toBe('desc-change-after-spec');
  });
});

// ── annotateSpecStaleness — integration: uses issue.created, not issue.updated

describe('annotateSpecStaleness', () => {
  function makeIssue(overrides = {}) {
    return {
      key: 'PFD-1', summary: 'Test', descriptionText: '',
      status: 'To Do', statusCategory: 'new',
      assignee: null, priority: 'Medium', labels: [], issueType: 'Story',
      url: 'https://test.atlassian.net/browse/PFD-1',
      comments: [], changelog: [],
      created: '2026-12-15T10:00:00Z',
      ...overrides,
    };
  }

  it('PFD-1 scenario: spec and ticket created same day, no desc edit → not stale', () => {
    const issue = makeIssue({ created: '2026-12-15T10:00:00Z' });
    const specs = [{ lastModified: '2026-12-15T10:02:00Z', staleVsIssue: false, staleDays: 0 }];
    const lastDescChange = findLastDescriptionChange(issue.changelog); // null
    annotateSpecStaleness(specs, issue, lastDescChange, 14);
    expect(specs[0].staleVsIssue).toBe(false);
  });

  it('PFD-2 scenario: description edited after spec → stale', () => {
    const issue = makeIssue({
      created: '2026-12-15T10:00:00Z',
      changelog: [
        { created: '2026-12-16T09:00:00Z', items: [{ field: 'description' }] },
      ],
    });
    const specs = [{ lastModified: '2026-12-15T10:02:00Z', staleVsIssue: false, staleDays: 0 }];
    const lastDescChange = findLastDescriptionChange(issue.changelog);
    annotateSpecStaleness(specs, issue, lastDescChange, 14);
    expect(specs[0].staleVsIssue).toBe(true);
  });

  it('adding only a remote link (no desc change) does not make spec stale', () => {
    // Changelog has only a 'remoteIssueLink' or 'attachment' entry — no description
    const issue = makeIssue({
      created: '2026-12-15T10:00:00Z',
      changelog: [
        { created: '2026-12-16T09:00:00Z', items: [{ field: 'remoteIssueLink' }] },
        { created: '2026-12-16T09:01:00Z', items: [{ field: 'Comment' }] },
      ],
    });
    const specs = [{ lastModified: '2026-12-15T10:02:00Z', staleVsIssue: false, staleDays: 0 }];
    const lastDescChange = findLastDescriptionChange(issue.changelog); // null
    expect(lastDescChange).toBeNull();
    annotateSpecStaleness(specs, issue, lastDescChange, 14);
    expect(specs[0].staleVsIssue).toBe(false);
  });
});

// ── findLastDescriptionChange ──────────────────────────────────────────────────

describe('findLastDescriptionChange', () => {
  it('finds the most recent description change', () => {
    const changelog = [
      { created: '2026-12-01T00:00:00Z', items: [{ field: 'description' }] },
      { created: '2026-12-10T00:00:00Z', items: [{ field: 'description' }] },
      { created: '2026-12-05T00:00:00Z', items: [{ field: 'status' }] },
    ];
    expect(findLastDescriptionChange(changelog)).toBe('2026-12-10T00:00:00Z');
  });

  it('picks up summary changes', () => {
    const changelog = [
      { created: '2026-12-08T00:00:00Z', items: [{ field: 'summary' }] },
    ];
    expect(findLastDescriptionChange(changelog)).toBe('2026-12-08T00:00:00Z');
  });

  it('ignores comment, label, remoteIssueLink changes', () => {
    const changelog = [
      { created: '2026-12-05T00:00:00Z', items: [{ field: 'Comment' }] },
      { created: '2026-12-06T00:00:00Z', items: [{ field: 'labels' }] },
      { created: '2026-12-07T00:00:00Z', items: [{ field: 'remoteIssueLink' }] },
    ];
    expect(findLastDescriptionChange(changelog)).toBeNull();
  });

  // ── Creation-time changelog noise (the PFD-1 false positive) ──────────────

  it('ignores the creation-time history entry when issueCreatedAt is supplied', () => {
    // Jira records initial summary/description values as the first changelog
    // history, timestamped at issue creation. Spec pages are created before
    // the ticket, so this entry must NOT count as a requirement change.
    const created = '2026-12-15T10:05:00.000Z';
    const changelog = [
      { created, items: [{ field: 'summary', fromString: '', toString: 'Checkout flow' }, { field: 'description', fromString: '', toString: 'ADF…' }] },
      { created: '2026-12-15T10:00:00.000Z', items: [{ field: 'assignee' }] },
    ];
    expect(findLastDescriptionChange(changelog, created)).toBeNull();
  });

  it('keeps a strictly-later edit even when it happens seconds after creation', () => {
    const created = '2026-12-15T10:05:00.000Z';
    const changelog = [
      { created, items: [{ field: 'description', fromString: '', toString: 'v1' }] },
      { created: '2026-12-15T10:05:07.000Z', items: [{ field: 'description', fromString: 'v1', toString: 'v2' }] },
    ];
    expect(findLastDescriptionChange(changelog, created)).toBe('2026-12-15T10:05:07.000Z');
  });

  it('ignores an initial creation entry Jira timestamps slightly after issue creation', () => {
    const created = '2026-12-15T10:05:00.000Z';
    const changelog = [
      { created: '2026-12-15T10:05:00.750Z', items: [
        { field: 'summary', fromString: '', toString: 'Checkout flow' },
        { field: 'description', fromString: '', toString: '...' },
      ]},
      { created: '2026-12-15T10:06:00.000Z', items: [{ field: 'Comment' }] },
    ];
    expect(findLastDescriptionChange(changelog, created)).toBeNull();
  });

  it('still counts a real description edit a few seconds after creation', () => {
    const created = '2026-12-15T10:05:00.000Z';
    const changelog = [
      { created, items: [{ field: 'description', fromString: '', toString: 'v1' }] },
      { created: '2026-12-15T10:05:03.000Z', items: [{ field: 'description', fromString: 'v1', toString: 'v2' }] },
    ];
    expect(findLastDescriptionChange(changelog, created)).toBe('2026-12-15T10:05:03.000Z');
  });

  it('without issueCreatedAt the caller filters nothing (back-compat)', () => {
    const changelog = [
      { created: '2026-12-15T10:05:00.000Z', items: [{ field: 'summary' }] },
    ];
    expect(findLastDescriptionChange(changelog)).toBe('2026-12-15T10:05:00.000Z');
  });

  it('returns null for empty / null changelog', () => {
    expect(findLastDescriptionChange([])).toBeNull();
    expect(findLastDescriptionChange(null)).toBeNull();
  });
});

// ── detectScopeChange ─────────────────────────────────────────────────────────

describe('detectScopeChange', () => {
  it('detects description change after in-progress transition', () => {
    const changelog = [
      { created: '2026-12-01T00:00:00Z', items: [{ field: 'status', fromString: 'To Do', toString: 'In Progress' }] },
      { created: '2026-12-05T00:00:00Z', items: [{ field: 'description', fromString: 'old', toString: 'new' }] },
    ];
    expect(detectScopeChange(changelog)).toBe(true);
  });

  it('does not flag description change before work started', () => {
    const changelog = [
      { created: '2026-12-05T00:00:00Z', items: [{ field: 'description' }] },
      { created: '2026-12-10T00:00:00Z', items: [{ field: 'status', fromString: 'To Do', toString: 'In Progress' }] },
    ];
    expect(detectScopeChange(changelog)).toBe(false);
  });

  it('returns false if work never started', () => {
    const changelog = [
      { created: '2026-12-05T00:00:00Z', items: [{ field: 'description' }] },
    ];
    expect(detectScopeChange(changelog)).toBe(false);
  });

  it('returns false for null', () => {
    expect(detectScopeChange(null)).toBe(false);
  });
});

// ── PFD-1 end-to-end: spec predates ticket, creation-noise changelog entry ──

describe('PFD-1 end-to-end', () => {
  const created = '2026-12-15T10:05:00.000Z';
  const issue = {
    key: 'PFD-1',
    summary: 'Implement checkout payment flow',
    descriptionText: '## Acceptance Criteria\n- User can select payment method: card, wallet, or bank transfer\n- Payment confirmation shown within 3 seconds of authorisation\n- Failed payments show error code and retry option\n- All transactions logged to audit trail',
    status: 'To Do',
    statusCategory: 'new',
    assignee: 'Alice',
    priority: 'High',
    labels: [],
    issueType: 'Story',
    url: 'https://one-atlas-gogx.atlassian.net/browse/PFD-1',
    comments: [],
    changelog: [{
      created: '2026-12-15T10:05:00.750Z',
      items: [
        { field: 'summary', fromString: '', toString: 'Implement checkout payment flow' },
        { field: 'description', fromString: '', toString: '...' },
      ],
    }],
    created,
    updated: created,
  };
  const spec = {
    pageId: '1',
    title: '[PFD] Payment Checkout Spec v2',
    url: 'https://one-atlas-gogx.atlassian.net/wiki/spaces/ENG/pages/1',
    lastModified: '2026-12-15T10:00:00.000Z',
    lastModifiedBy: 'Bob',
    excerpt: '',
    labels: [],
    staleVsIssue: false,
    staleDays: 0,
  };

  it('is READY when the spec predates the ticket and the only description entry is creation noise', () => {
    const last = findLastDescriptionChange(issue.changelog, issue.created);
    const specs = annotateSpecStaleness([spec], issue, last, 14);
    const pack = buildPack({
      issue,
      remoteLinks: [],
      prs: [],
      specs,
      settings: mergeSettings(null),
      detail: 'full',
    });

    expect(last).toBeNull();
    expect(specs[0].staleVsIssue).toBe(false);
    expect(pack.verdict.band).toBe('READY');
    expect(pack.verdict.score).toBe(100);
    expect(pack.verdict.flags.find(f => f.id === 'R04_STALE_SPEC')).toBeUndefined();
  });
});
