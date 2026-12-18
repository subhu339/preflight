import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  kvsGet: vi.fn(),
  fetchIssue: vi.fn(),
  fetchRemoteLinksDetailed: vi.fn(),
  fetchPullRequestsDetailed: vi.fn(),
  fetchBlockersDetailed: vi.fn(),
  findSpecsForIssueDetailed: vi.fn(),
}));

vi.mock('@forge/kvs', () => ({
  kvs: { get: mocks.kvsGet },
}));

vi.mock('../src/adapters/jira.js', () => ({
  fetchIssue: mocks.fetchIssue,
  fetchRemoteLinksDetailed: mocks.fetchRemoteLinksDetailed,
  fetchPullRequestsDetailed: mocks.fetchPullRequestsDetailed,
  fetchBlockersDetailed: mocks.fetchBlockersDetailed,
}));

vi.mock('../src/adapters/confluence.js', () => ({
  findSpecsForIssueDetailed: mocks.findSpecsForIssueDetailed,
}));

import { handler } from '../src/actions/getContextPack.js';
import { runRulesWithRules } from '../src/core/rules/index.js';
import { buildTwoTicketPacks } from './fixtures/twoTicketFixtures.js';

const baseIssue = {
  id: '10101',
  key: 'PAY-101',
  summary: 'Checkout retry and retention rollout',
  descriptionText: '## Acceptance Criteria\n- Payments should be fast and easy\n- Failed payments show an error code and retry option',
  status: 'In Progress',
  statusCategory: 'indeterminate',
  assignee: 'Alice',
  priority: 'High',
  labels: ['checkout'],
  issueType: 'Story',
  url: 'https://example.atlassian.net/browse/PAY-101',
  created: '2026-11-20T00:00:00.000Z',
  updated: '2026-12-10T12:00:00.000Z',
  comments: [],
  changelog: [],
  issuelinks: [],
};

const baseSpec = {
  pageId: '1010',
  title: 'PAY-101 Checkout Spec',
  url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/1010',
  lastModified: '2026-11-01T00:00:00Z',
  lastModifiedBy: 'Bob',
  excerpt: 'Retention is 90 days.',
  labels: [],
  staleVsIssue: true,
  staleDays: 39,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.kvsGet.mockResolvedValue(null);
  mocks.fetchIssue.mockResolvedValue(baseIssue);
  mocks.fetchRemoteLinksDetailed.mockResolvedValue({ links: [], error: null });
  mocks.fetchPullRequestsDetailed.mockResolvedValue({ prs: [], error: null, skipped: false });
  mocks.fetchBlockersDetailed.mockResolvedValue({ blockers: [], error: null, warnings: [] });
  mocks.findSpecsForIssueDetailed.mockResolvedValue({
    specs: [baseSpec],
    restricted: [],
    missing: [],
    warnings: [],
    partial: false,
  });
});

describe('getContextPack error handling', () => {
  it('returns BAD_INPUT for an invalid key and never calls Jira', async () => {
    const result = await handler({ issueKey: 'abc' });

    expect(result).toEqual({
      error: 'BAD_INPUT',
      message: 'issueKey must look like ABC-123',
    });
    expect(mocks.fetchIssue).not.toHaveBeenCalled();
  });

  it('returns INVALID_INPUT when the key is missing', async () => {
    const result = await handler({});

    expect(result).toEqual({ error: 'INVALID_INPUT', message: 'issueKey is required' });
    expect(mocks.fetchIssue).not.toHaveBeenCalled();
  });

  it('returns NOT_FOUND for a non-existent issue', async () => {
    mocks.fetchIssue.mockRejectedValueOnce(Object.assign(new Error('issue not found'), { status: 404 }));

    const result = await handler({ issueKey: 'PAY-9999' });

    expect(result).toEqual({ error: 'NOT_FOUND', message: 'issue not found' });
  });

  it('returns FORBIDDEN when Jira returns 403 for the issue', async () => {
    mocks.fetchIssue.mockRejectedValueOnce(Object.assign(new Error('permission denied'), { status: 403 }));

    const result = await handler({ issueKey: 'PAY-101' });

    expect(result).toEqual({ error: 'FORBIDDEN', message: 'permission denied' });
  });

  it('returns BAD_INPUT for an unsupported detail level', async () => {
    const result = await handler({ issueKey: 'PAY-101', detail: 'massive' });

    expect(result).toEqual({
      error: 'BAD_INPUT',
      message: 'detail must be either "full" or "brief"',
    });
    expect(mocks.fetchIssue).not.toHaveBeenCalled();
  });
});

describe('getContextPack partial and restricted states', () => {
  it('surfaces restricted specs in coverage without leaking page content', async () => {
    mocks.findSpecsForIssueDetailed.mockResolvedValueOnce({
      specs: [baseSpec],
      restricted: [{
        pageId: '9999',
        url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/9999',
        status: 403,
        excerpt: 'RESTRICTED-SECRET-CONTENT',
      }],
      missing: [],
      warnings: [],
      partial: true,
    });

    const result = await handler({ issueKey: 'PAY-101' });

    expect(result.error).toBeUndefined();
    expect(result.coverage.partial).toBe(true);
    expect(result.coverage.restricted).toEqual([{
      pageId: '9999',
      url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/9999',
      status: 403,
    }]);
    expect(result.specs.some(spec => spec.pageId === '9999')).toBe(false);
    expect(JSON.stringify(result)).not.toContain('RESTRICTED-SECRET-CONTENT');
  });

  it('surfaces non-fatal PR and blocker failures as partial warnings', async () => {
    mocks.fetchPullRequestsDetailed.mockResolvedValueOnce({
      prs: [],
      error: { status: 0, message: 'PR status unavailable' },
      skipped: false,
    });
    mocks.fetchBlockersDetailed.mockResolvedValueOnce({
      blockers: [],
      error: { status: 0, message: 'Blocker lookup failed' },
      warnings: ['Blocker lookup failed'],
    });

    const result = await handler({ issueKey: 'PAY-101' });

    expect(result.error).toBeUndefined();
    expect(result.coverage.partial).toBe(true);
    expect(result.coverage.warnings).toEqual(expect.arrayContaining([
      'PR status unavailable',
      'Blocker lookup failed',
    ]));
    expect(result.specs.length).toBe(1);
  });

  it('surfaces a spec lookup failure as a clean warning instead of throwing', async () => {
    mocks.findSpecsForIssueDetailed.mockRejectedValueOnce(new Error('Confluence unavailable'));

    const result = await handler({ issueKey: 'PAY-101' });

    expect(result.error).toBeUndefined();
    expect(result.coverage.partial).toBe(true);
    expect(result.coverage.warnings).toContain('Confluence unavailable');
  });
});

describe('rule safety and deterministic scoring', () => {
  it('records a broken rule instead of swallowing it or crashing the pack', async () => {
    const { runRulesWithRules } = await import('../src/core/rules/index.js');
    const { buildTwoTicketPacks } = await import('./fixtures/twoTicketFixtures.js');

    function R99_INTENTIONAL_FAILURE() {
      throw new Error('intentional rule failure');
    }

    const packs = buildTwoTicketPacks();
    const result = runRulesWithRules(packs['PAY-102'], packs['PAY-102'], [R99_INTENTIONAL_FAILURE]);

    expect(result.flags).toEqual([]);
    expect(result.errors).toEqual([{ rule: 'R99_INTENTIONAL_FAILURE', message: 'intentional rule failure' }]);
  });

  it('keeps PAY-101 and PAY-102 deterministic after rule diagnostics are attached', async () => {
    const { buildTwoTicketPacks } = await import('./fixtures/twoTicketFixtures.js');

    const first = buildTwoTicketPacks();
    const second = buildTwoTicketPacks();

    expect(first['PAY-101'].limits.ruleErrors).toEqual([]);
    expect(first['PAY-102'].limits.ruleErrors).toEqual([]);
    expect(first['PAY-101'].verdict.score).toBe(second['PAY-101'].verdict.score);
    expect(first['PAY-102'].verdict.score).toBe(second['PAY-102'].verdict.score);
  });
});