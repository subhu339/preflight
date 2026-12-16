/**
 * Adapter normaliser tests.
 *
 * These tests cover the data-shaping logic inside the adapters without
 * making any network calls. They import the normaliser helpers directly
 * by re-exporting them from a test-only export, or by testing the shapes
 * the adapters produce via thin stubs.
 *
 * Because the adapters import @forge/api (which isn't available in the
 * test environment) we test the pure helper functions that live in the
 * core modules instead, and verify the expected normalised shapes via
 * the buildPack assembler with stubbed adapter output.
 */
import { describe, it, expect } from 'vitest';
import { buildPack, annotateSpecStaleness } from '../src/core/buildPack.js';
import { findLastDescriptionChange } from '../src/core/staleness.js';
import { mergeSettings } from '../src/core/defaults.js';
import { adfToText } from '../src/core/adf.js';

// ── Shared fixtures ───────────────────────────────────────────────────────────

function makeIssue(overrides = {}) {
  return {
    key: 'PAY-1',
    summary: 'Implement checkout',
    descriptionText: '## Acceptance Criteria\n- User can pay\n- Confirmation within 3s',
    status: 'In Progress',
    statusCategory: 'indeterminate',
    assignee: 'Alice',
    priority: 'High',
    labels: ['backend'],
    issueType: 'Story',
    url: 'https://dev.atlassian.net/browse/PAY-1',
    comments: [],
    changelog: [],
    ...overrides,
  };
}

function makeSpec(overrides = {}) {
  return {
    pageId: '100',
    title: 'PAY Checkout Spec',
    url: 'https://dev.atlassian.net/wiki/spaces/ENG/pages/100',
    space: 'ENG',
    lastModified: '2026-12-10T00:00:00Z',
    lastModifiedBy: 'Bob',
    excerpt: 'This spec describes the checkout flow. Version 2 applies from Jan 2027.',
    labels: [],
    staleVsIssue: false,
    staleDays: 0,
    ...overrides,
  };
}

const settings = mergeSettings(null);

// ── Jira normalisation shapes ─────────────────────────────────────────────────

describe('Jira adapter normalisation (via buildPack fixtures)', () => {
  it('buildPack accepts a well-formed issue and returns a verdict', () => {
    const pack = buildPack({
      issue: makeIssue(),
      remoteLinks: [],
      prs: [],
      specs: [makeSpec()],
      settings,
    });
    expect(pack.issue.key).toBe('PAY-1');
    expect(typeof pack.verdict.score).toBe('number');
    expect(['READY', 'CAUTION', 'NOT_READY']).toContain(pack.verdict.band);
  });

  it('issue with no description produces an R11 flag', () => {
    const pack = buildPack({
      issue: makeIssue({ descriptionText: '' }),
      remoteLinks: [],
      prs: [],
      specs: [],
      settings,
    });
    const r11 = pack.verdict.flags.find(f => f.id === 'R11_NO_DESCRIPTION');
    expect(r11).toBeDefined();
    expect(r11.penalty).toBe(30);
  });

  it('issue with no assignee in indeterminate status produces R06', () => {
    const pack = buildPack({
      issue: makeIssue({ assignee: null }),
      remoteLinks: [],
      prs: [],
      specs: [makeSpec()],
      settings,
    });
    const r06 = pack.verdict.flags.find(f => f.id === 'R06_UNASSIGNED');
    expect(r06).toBeDefined();
  });

  it('statusCategory mapping: "new" does not trigger R06 even without assignee', () => {
    const pack = buildPack({
      issue: makeIssue({ assignee: null, statusCategory: 'new' }),
      remoteLinks: [],
      prs: [],
      specs: [makeSpec()],
      settings,
    });
    expect(pack.verdict.flags.find(f => f.id === 'R06_UNASSIGNED')).toBeUndefined();
  });

  it('statusCategory "indeterminate" with no PRs fires R07', () => {
    const pack = buildPack({
      issue: makeIssue({ statusCategory: 'indeterminate' }),
      remoteLinks: [],
      prs: [],
      specs: [makeSpec()],
      settings,
    });
    const r07 = pack.verdict.flags.find(f => f.id === 'R07_NO_PULL_REQUEST');
    expect(r07).toBeDefined();
  });
});

// ── Confluence normalisation shapes ──────────────────────────────────────────

describe('Confluence adapter normalisation (via buildPack fixtures)', () => {
  it('a spec with staleVsIssue=true fires R04', () => {
    const pack = buildPack({
      issue: makeIssue(),
      remoteLinks: [],
      prs: [],
      specs: [makeSpec({ staleVsIssue: true, staleDays: 20 })],
      settings,
    });
    const r04 = pack.verdict.flags.find(f => f.id === 'R04_STALE_SPEC');
    expect(r04).toBeDefined();
    expect(r04.severity).toBe('high');
  });

  it('a spec with staleVsIssue=false does not fire R04', () => {
    const pack = buildPack({
      issue: makeIssue(),
      remoteLinks: [],
      prs: [],
      specs: [makeSpec({ staleVsIssue: false })],
      settings,
    });
    expect(pack.verdict.flags.find(f => f.id === 'R04_STALE_SPEC')).toBeUndefined();
  });

  it('no specs fires R03', () => {
    const pack = buildPack({
      issue: makeIssue(),
      remoteLinks: [],
      prs: [],
      specs: [],
      settings,
    });
    expect(pack.verdict.flags.find(f => f.id === 'R03_NO_SPEC_LINKED')).toBeDefined();
  });

  it('annotateSpecStaleness marks a spec stale when days > staleDays', () => {
    const issue = makeIssue();
    issue.created = '2026-12-15T00:00:00Z'; // spec is 44 days older than creation date
    const specs = [makeSpec({ lastModified: '2026-11-01T00:00:00Z' })];
    annotateSpecStaleness(specs, issue, null, 14);
    expect(specs[0].staleVsIssue).toBe(true);
    expect(specs[0].staleDays).toBeGreaterThan(14);
  });

  it('annotateSpecStaleness does not mark fresh spec stale', () => {
    const issue = makeIssue();
    issue.created = '2026-12-15T00:00:00Z';
    const specs = [makeSpec({ lastModified: '2026-12-14T00:00:00Z' })];
    annotateSpecStaleness(specs, issue, null, 14);
    expect(specs[0].staleVsIssue).toBe(false);
  });
});

// ── ADF field normalisation ───────────────────────────────────────────────────

describe('ADF normalisation for description field', () => {
  it('converts a Jira ADF description to plain text', () => {
    const adf = {
      type: 'doc', version: 1,
      content: [{
        type: 'heading', attrs: { level: 2 },
        content: [{ type: 'text', text: 'Acceptance Criteria' }],
      }, {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'User can pay' }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Confirmation within 3s' }] }] },
        ],
      }],
    };
    const text = adfToText(adf);
    expect(text).toContain('Acceptance Criteria');
    expect(text).toContain('User can pay');
    expect(text).toContain('Confirmation within 3s');
  });

  it('adfToText output feeds AC extraction correctly', () => {
    const adf = {
      type: 'doc', version: 1,
      content: [{
        type: 'heading', attrs: { level: 2 },
        content: [{ type: 'text', text: 'Acceptance Criteria' }],
      }, {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'User can pay with card or wallet' }] }] },
        ],
      }],
    };
    const text = adfToText(adf);
    // Feed into buildPack via issue descriptionText
    const pack = buildPack({
      issue: makeIssue({ descriptionText: text }),
      remoteLinks: [],
      prs: [],
      specs: [makeSpec()],
      settings,
    });
    expect(pack.acceptanceCriteria.found).toBe(true);
    expect(pack.acceptanceCriteria.items.length).toBeGreaterThan(0);
  });
});

// ── searchIssues response shape (POST /rest/api/3/search/jql) ────────────────

describe('searchIssues response shape normalisation', () => {
  // The adapter transforms raw Jira search responses to the internal shape.
  // These tests verify the mapping directly using the same logic the adapter
  // applies, without calling Forge (we test the pure mapping, not the fetch).

  function normaliseSearchIssue(raw) {
    // Mirrors the mapping in src/adapters/jira.js searchIssues()
    return {
      id: raw.id,
      key: raw.key,
      summary: (raw.fields && raw.fields.summary) || '',
      status: (raw.fields && raw.fields.status && raw.fields.status.name) || '',
      statusCategory: (raw.fields && raw.fields.status && raw.fields.status.statusCategory && raw.fields.status.statusCategory.key) || 'new',
      assignee: (raw.fields && raw.fields.assignee && raw.fields.assignee.displayName) || null,
      priority: (raw.fields && raw.fields.priority && raw.fields.priority.name) || 'Medium',
      descriptionText: '', // description field absent in search fixture
    };
  }

  it('maps a full /search/jql response issue to the internal shape', () => {
    // Recorded fixture from POST /rest/api/3/search/jql
    const rawIssue = {
      id: '10001',
      key: 'PFD-1',
      self: 'https://dev.atlassian.net/rest/api/3/issue/10001',
      fields: {
        summary: '[PFD] Implement checkout payment flow',
        status: {
          name: 'In Progress',
          statusCategory: { key: 'indeterminate', name: 'In Progress' },
        },
        assignee: { displayName: 'Subhash Kumar', accountId: 'abc123' },
        priority: { name: 'High' },
        description: null,
      },
    };

    const normalised = normaliseSearchIssue(rawIssue);
    expect(normalised.key).toBe('PFD-1');
    expect(normalised.summary).toBe('[PFD] Implement checkout payment flow');
    expect(normalised.status).toBe('In Progress');
    expect(normalised.statusCategory).toBe('indeterminate');
    expect(normalised.assignee).toBe('Subhash Kumar');
    expect(normalised.priority).toBe('High');
  });

  it('defaults statusCategory to "new" when field is absent', () => {
    const rawIssue = {
      id: '10002',
      key: 'PFD-2',
      fields: {
        summary: 'Missing status category',
        status: { name: 'Open' }, // no statusCategory key
        assignee: null,
        priority: null,
      },
    };
    const normalised = normaliseSearchIssue(rawIssue);
    expect(normalised.statusCategory).toBe('new');
    expect(normalised.assignee).toBeNull();
    expect(normalised.priority).toBe('Medium');
  });

  it('handles a /search/jql response with nextPageToken (pagination shape)', () => {
    // The response may include nextPageToken; the adapter uses only .issues
    const response = {
      issues: [
        { id: '10003', key: 'PFD-3', fields: { summary: 'Issue 3', status: { name: 'Open', statusCategory: { key: 'new' } }, assignee: null, priority: { name: 'Low' } } },
        { id: '10004', key: 'PFD-4', fields: { summary: 'Issue 4', status: { name: 'Done', statusCategory: { key: 'done' } }, assignee: { displayName: 'Alice' }, priority: { name: 'Medium' } } },
      ],
      nextPageToken: 'eyJsaW1pdCI6MiwianVtcCI6Mn0=',
      total: 42,
    };
    const normalised = response.issues.map(normaliseSearchIssue);
    expect(normalised).toHaveLength(2);
    expect(normalised[0].key).toBe('PFD-3');
    expect(normalised[1].statusCategory).toBe('done');
  });
});

// ── Blocker link direction ────────────────────────────────────────────────────

describe('blocker link direction detection', () => {
  // R05 fires when there is an open blocker.
  // The "is blocked by" direction: link.type.name === "Blocks" AND link.inwardIssue is set.
  // The "blocks" direction: link.type.name === "Blocks" AND link.outwardIssue is set.
  // We want INWARD (this issue is blocked by the inwardIssue).

  function extractBlockersFromLinks(issuelinks) {
    // Mirrors the logic in src/adapters/jira.js fetchBlockers()
    const blockers = [];
    for (const link of issuelinks) {
      const type = (link.type && link.type.name) || '';
      if (/block/i.test(type) && link.inwardIssue) {
        const b = link.inwardIssue;
        const statusCategory = (b.fields && b.fields.status && b.fields.status.statusCategory && b.fields.status.statusCategory.key) || 'new';
        blockers.push({
          key: b.key,
          summary: (b.fields && b.fields.summary) || '',
          statusCategory,
          resolved: statusCategory === 'done',
        });
      }
    }
    return blockers;
  }

  it('detects an inward "Blocks" link as a blocker', () => {
    const issuelinks = [{
      id: '1',
      type: { id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: {
        key: 'PFD-4',
        fields: {
          summary: 'API contract must be defined first',
          status: { name: 'Open', statusCategory: { key: 'new' } },
        },
      },
    }];
    const blockers = extractBlockersFromLinks(issuelinks);
    expect(blockers).toHaveLength(1);
    expect(blockers[0].key).toBe('PFD-4');
    expect(blockers[0].resolved).toBe(false);
  });

  it('does NOT treat an outward "Blocks" link as a blocker (this issue blocks others)', () => {
    const issuelinks = [{
      id: '2',
      type: { id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      outwardIssue: {
        key: 'PFD-5',
        fields: {
          summary: 'Downstream issue',
          status: { name: 'To Do', statusCategory: { key: 'new' } },
        },
      },
      // No inwardIssue — this issue blocks PFD-5, not the other way around
    }];
    const blockers = extractBlockersFromLinks(issuelinks);
    expect(blockers).toHaveLength(0);
  });

  it('a resolved blocker (statusCategory done) is flagged resolved=true', () => {
    const issuelinks = [{
      id: '3',
      type: { name: 'Blocks' },
      inwardIssue: {
        key: 'PFD-6',
        fields: {
          summary: 'Already closed blocker',
          status: { name: 'Done', statusCategory: { key: 'done' } },
        },
      },
    }];
    const blockers = extractBlockersFromLinks(issuelinks);
    expect(blockers[0].resolved).toBe(true);
  });

  it('blocker detection feeds R05 correctly via buildPack', () => {
    // R05 fires when there is at least one open blocker
    const pack = buildPack({
      issue: {
        key: 'PFD-3',
        summary: 'Blocked story',
        descriptionText: '## Acceptance Criteria\n- Processes refunds correctly',
        status: 'Open',
        statusCategory: 'new',
        assignee: 'Alice',
        priority: 'High',
        labels: [],
        issueType: 'Story',
        url: 'https://dev.atlassian.net/browse/PFD-3',
        comments: [],
        changelog: [],
      },
      remoteLinks: [],
      prs: [],
      blockers: [{ key: 'PFD-4', summary: 'API contract', statusCategory: 'new', resolved: false, url: 'https://dev.atlassian.net/browse/PFD-4', children: [] }],
      specs: [{ pageId: '1', title: 'Spec', url: 'https://dev.atlassian.net/wiki/spaces/ENG/pages/1', space: 'ENG', lastModified: '2026-12-15T00:00:00Z', lastModifiedBy: 'Bob', excerpt: 'Spec text', labels: [], staleVsIssue: false, staleDays: 0 }],
      settings: mergeSettings(null),
    });
    const r05 = pack.verdict.flags.find(f => f.id === 'R05_OPEN_BLOCKER');
    expect(r05).toBeDefined();
    expect(r05.severity).toBe('high');
  });
});

// ── extractPageIdFromUrl — spec resolution (Bug 1) ───────────────────────────

import { extractPageIdFromUrl } from '../src/adapters/confluence.js';
import { siteBaseFromSelf } from '../src/adapters/jira.js';

describe('extractPageIdFromUrl', () => {
  it('extracts page ID from /wiki/spaces/KEY/pages/<id>', () => {
    expect(extractPageIdFromUrl(
      'https://one-atlas-gogx.atlassian.net/wiki/spaces/ENGS/pages/4456449'
    )).toBe('4456449');
  });

  it('extracts page ID from /wiki/spaces/KEY/pages/<id>/Title', () => {
    expect(extractPageIdFromUrl(
      'https://one-atlas-gogx.atlassian.net/wiki/spaces/ENGS/pages/4456449/Notification+Service+Spec'
    )).toBe('4456449');
  });

  it('extracts page ID from ?pageId= query param', () => {
    expect(extractPageIdFromUrl(
      'https://one-atlas-gogx.atlassian.net/wiki/pages/viewpage.action?pageId=4456449'
    )).toBe('4456449');
  });

  it('returns null when no page ID present', () => {
    expect(extractPageIdFromUrl('https://one-atlas-gogx.atlassian.net/wiki/spaces/ENGS')).toBeNull();
  });

  it('returns null for empty / null input', () => {
    expect(extractPageIdFromUrl('')).toBeNull();
    expect(extractPageIdFromUrl(null)).toBeNull();
  });

  // Real remote-link URL shape from Jira remotelink API response
  it('handles the real Jira remote-link object.url shape', () => {
    // The seed script set: `${BASE}/wiki/spaces/${spaceKey}/pages/${spec1.id}`
    // which produces: https://one-atlas-gogx.atlassian.net/wiki/spaces/ENGS/pages/4456449
    const remoteLinkUrl = 'https://one-atlas-gogx.atlassian.net/wiki/spaces/ENGS/pages/4456449';
    expect(extractPageIdFromUrl(remoteLinkUrl)).toBe('4456449');
  });
});

// ── Confluence v2 page response URL building (Bug 1 + Bug 2) ─────────────────

describe('Confluence v2 page URL built from _links.base + _links.webui', () => {
  // Mirrors normaliseV2Page logic — tested via buildPack with a spec fixture
  // that uses a URL built the same way.

  it('buildPack uses spec.url as-is from the normalised spec shape', () => {
    // Simulate what normaliseV2Page produces with real _links values
    const spec = {
      pageId: '4456449',
      title: '[PFD] Notification Service Spec (DRAFT)',
      // URL built as _links.base + _links.webui (what the fixed adapter produces)
      url: 'https://one-atlas-gogx.atlassian.net/wiki/spaces/ENGS/pages/4456449',
      space: 'ENGS',
      lastModified: '2026-12-15T00:00:00Z',
      lastModifiedBy: 'Subhash Kumar',
      excerpt: 'Covers push notification delivery for order events.',
      labels: [],
      staleVsIssue: false,
      staleDays: 0,
    };
    const pack = buildPack({
      issue: {
        key: 'PFD-2', summary: 'Build notification service',
        descriptionText: '## Acceptance Criteria\n- Notifications should be fast',
        status: 'To Do', statusCategory: 'new',
        assignee: null, priority: 'Medium', labels: [], issueType: 'Story',
        url: 'https://one-atlas-gogx.atlassian.net/browse/PFD-2',
        comments: [], changelog: [],
      },
      remoteLinks: [], prs: [], specs: [spec],
      settings: mergeSettings(null),
    });
    // R03 must NOT fire — spec is linked
    expect(pack.verdict.flags.find(f => f.id === 'R03_NO_SPEC_LINKED')).toBeUndefined();
    // spec URL is real, not a placeholder
    expect(pack.specs[0].url).toBe('https://one-atlas-gogx.atlassian.net/wiki/spaces/ENGS/pages/4456449');
    expect(pack.specs[0].url).not.toContain('your-site');
  });
});

// ── siteBaseFromSelf — URL building (Bug 2) ───────────────────────────────────

describe('siteBaseFromSelf', () => {
  it('extracts base URL from a Jira self link', () => {
    expect(siteBaseFromSelf(
      'https://one-atlas-gogx.atlassian.net/rest/api/3/issue/10001'
    )).toBe('https://one-atlas-gogx.atlassian.net');
  });

  it('returns fallback for empty string', () => {
    expect(siteBaseFromSelf('')).toBe('https://your-site.atlassian.net');
  });

  it('returns fallback for null', () => {
    expect(siteBaseFromSelf(null)).toBe('https://your-site.atlassian.net');
  });

  it('returns fallback for invalid URL', () => {
    expect(siteBaseFromSelf('not-a-url')).toBe('https://your-site.atlassian.net');
  });

  // Verify that issue URLs built from siteBase never contain the placeholder
  it('issue URL built from siteBase does not contain your-site', () => {
    const base = siteBaseFromSelf('https://one-atlas-gogx.atlassian.net/rest/api/3/issue/10001');
    const issueUrl = `${base}/browse/PFD-1`;
    expect(issueUrl).toBe('https://one-atlas-gogx.atlassian.net/browse/PFD-1');
    expect(issueUrl).not.toContain('your-site');
  });
});

// ── Staleness debug notes in pack.limits (surfaced in the tool result) ────────

describe('pack.limits.notes staleness debug output', () => {
  it('includes spec lastModified, issue dates, lastDescChange and reason', () => {
    const issue = makeIssue({
      created: '2026-12-15T10:05:00.000Z',
      updated: '2026-12-15T10:07:00.000Z',
      changelog: [
        { created: '2026-12-15T10:05:00.000Z', items: [{ field: 'summary', fromString: '', toString: 's' }] },
        { created: '2026-12-15T10:06:30.000Z', items: [{ field: 'Comment' }] },
      ],
    });
    const specs = annotateSpecStaleness(
      [makeSpec({ lastModified: '2026-12-15T10:00:00.000Z' })],
      issue,
      findLastDescriptionChange(issue.changelog, issue.created),
      14,
    );
    const pack = buildPack({ issue, remoteLinks: [], prs: [], specs, settings });
    expect(Array.isArray(pack.limits.notes)).toBe(true);
    const joined = pack.limits.notes.join('\n');
    expect(joined).toContain('specLastModified=2026-12-15T10:00:00.000Z');
    expect(joined).toContain('issueCreated=2026-12-15T10:05:00.000Z');
    expect(joined).toContain('issueUpdated=2026-12-15T10:07:00.000Z');
    expect(joined).toContain('lastDescriptionChange=none');
    expect(joined).toContain('staleVsIssue=false');
    expect(joined).toContain('reason=none');
    // Creation-time summary entry must not have been counted as a change
    expect(joined).not.toContain('lastDescriptionChange=2026-12-15T10:05');
    // R04 must not fire for this fresh-spec ticket
    expect(pack.verdict.flags.find(f => f.id === 'R04_STALE_SPEC')).toBeUndefined();
  });

  it('flags reason=desc-change-after-spec for a post-creation description edit', () => {
    const issue = makeIssue({
      created: '2026-12-15T10:05:00.000Z',
      changelog: [
        { created: '2026-12-15T10:20:00.000Z', items: [{ field: 'description', fromString: 'v1', toString: 'v2' }] },
      ],
    });
    const specs = annotateSpecStaleness(
      [makeSpec({ lastModified: '2026-12-15T10:02:00.000Z' })],
      issue,
      findLastDescriptionChange(issue.changelog, issue.created),
      14,
    );
    const pack = buildPack({ issue, remoteLinks: [], prs: [], specs, settings });
    expect(pack.verdict.flags.find(f => f.id === 'R04_STALE_SPEC')).toBeDefined();
    expect(pack.limits.notes.join('\n')).toContain('reason=desc-change-after-spec');
  });
});
