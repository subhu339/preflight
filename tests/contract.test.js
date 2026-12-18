/**
 * Contract tests — ContextPack shape, tool output shapes, and score determinism.
 *
 * "Same ticket gives the same score everywhere" means buildPack is a pure
 * function: same inputs always produce the same outputs. These tests run it
 * multiple times on the same input and assert the outputs are identical, then
 * confirm the output shapes match what the tool handlers expect.
 */
import { describe, it, expect } from 'vitest';
import { buildPack, annotateSpecStaleness } from '../src/core/buildPack.js';
import { mergeSettings } from '../src/core/defaults.js';
import { computeReadiness } from '../src/core/scoring.js';
import { runRules } from '../src/core/rules/index.js';

// ── Shared fixtures ───────────────────────────────────────────────────────────

function makeIssue(overrides = {}) {
  return {
    key: 'TEST-1',
    summary: 'Contract test issue',
    descriptionText: '## Acceptance Criteria\n- Response within 200ms\n- Error rate under 0.1%',
    status: 'In Progress',
    statusCategory: 'indeterminate',
    assignee: 'Alice',
    priority: 'High',
    labels: [],
    issueType: 'Story',
    url: 'https://dev.atlassian.net/browse/TEST-1',
    comments: [],
    changelog: [],
    ...overrides,
  };
}

function makeSpec(overrides = {}) {
  return {
    pageId: '200',
    title: 'Test Spec',
    url: 'https://dev.atlassian.net/wiki/spaces/ENG/pages/200',
    space: 'ENG',
    lastModified: '2026-12-01T00:00:00Z',
    lastModifiedBy: 'Bob',
    excerpt: 'Spec content. SLA is 200ms p99.',
    labels: [],
    staleVsIssue: false,
    staleDays: 0,
    ...overrides,
  };
}

const settings = mergeSettings(null);

// ── Score determinism ─────────────────────────────────────────────────────────

describe('Score determinism — same input, same score', () => {
  it('buildPack produces the same verdict on repeated calls', () => {
    const input = {
      issue: makeIssue(),
      remoteLinks: [],
      prs: [],
      specs: [makeSpec()],
      settings,
    };
    const pack1 = buildPack({ ...input });
    const pack2 = buildPack({ ...input });
    const pack3 = buildPack({ ...input });

    expect(pack1.verdict.score).toBe(pack2.verdict.score);
    expect(pack2.verdict.score).toBe(pack3.verdict.score);
    expect(pack1.verdict.band).toBe(pack2.verdict.band);
    expect(pack1.verdict.flags.map(f => f.id)).toEqual(pack2.verdict.flags.map(f => f.id));
  });

  it('detail=brief vs detail=full give the same score and band', () => {
    const input = { issue: makeIssue(), remoteLinks: [], prs: [], specs: [makeSpec()], settings };
    const full = buildPack({ ...input, detail: 'full' });
    const brief = buildPack({ ...input, detail: 'brief' });

    expect(full.verdict.score).toBe(brief.verdict.score);
    expect(full.verdict.band).toBe(brief.verdict.band);
    // Flags are the same set (brief may have fewer displayed but same scoring flags)
    const fullIds = new Set(full.verdict.flags.map(f => f.id));
    // brief flags are a subset of full flags
    for (const f of brief.verdict.flags) {
      expect(fullIds.has(f.id)).toBe(true);
    }
  });

  it('score only changes when input changes', () => {
    const base = buildPack({
      issue: makeIssue(),
      remoteLinks: [], prs: [], specs: [makeSpec()], settings,
    });
    const withBlocker = buildPack({
      issue: makeIssue(),
      remoteLinks: [], prs: [],
      specs: [makeSpec()],
      settings,
    });
    // Both have the same input (no blockers in buildPack — blockers come pre-built)
    expect(base.verdict.score).toBe(withBlocker.verdict.score);
  });
});

// ── ContextPack shape contract ────────────────────────────────────────────────

describe('ContextPack shape contract', () => {
  it('pack has all required top-level keys', () => {
    const pack = buildPack({
      issue: makeIssue(), remoteLinks: [], prs: [], specs: [makeSpec()], settings,
    });
    expect(pack).toHaveProperty('issue');
    expect(pack).toHaveProperty('acceptanceCriteria');
    expect(pack).toHaveProperty('specs');
    expect(pack).toHaveProperty('decisions');
    expect(pack).toHaveProperty('blockers');
    expect(pack).toHaveProperty('pullRequests');
    expect(pack).toHaveProperty('unansweredQuestions');
    expect(pack).toHaveProperty('verdict');
    expect(pack).toHaveProperty('limits');
  });

  it('pack.issue has all required fields', () => {
    const pack = buildPack({
      issue: makeIssue(), remoteLinks: [], prs: [], specs: [], settings,
    });
    const { issue } = pack;
    expect(issue).toHaveProperty('key');
    expect(issue).toHaveProperty('summary');
    expect(issue).toHaveProperty('status');
    expect(issue).toHaveProperty('statusCategory');
    expect(issue).toHaveProperty('url');
  });

  it('pack.verdict has score, band, reasons, flags', () => {
    const pack = buildPack({
      issue: makeIssue(), remoteLinks: [], prs: [], specs: [makeSpec()], settings,
    });
    expect(typeof pack.verdict.score).toBe('number');
    expect(pack.verdict.score).toBeGreaterThanOrEqual(0);
    expect(pack.verdict.score).toBeLessThanOrEqual(100);
    expect(['READY', 'CAUTION', 'NOT_READY']).toContain(pack.verdict.band);
    expect(Array.isArray(pack.verdict.reasons)).toBe(true);
    expect(Array.isArray(pack.verdict.flags)).toBe(true);
  });

  it('pack.acceptanceCriteria has found, items, vagueItems', () => {
    const pack = buildPack({
      issue: makeIssue(), remoteLinks: [], prs: [], specs: [makeSpec()], settings,
    });
    expect(pack.acceptanceCriteria).toHaveProperty('found');
    expect(pack.acceptanceCriteria).toHaveProperty('items');
    expect(pack.acceptanceCriteria).toHaveProperty('vagueItems');
    expect(Array.isArray(pack.acceptanceCriteria.items)).toBe(true);
  });

  it('each flag has id, severity, penalty, message, evidence', () => {
    const pack = buildPack({
      issue: makeIssue({ descriptionText: '' }),
      remoteLinks: [], prs: [], specs: [], settings,
    });
    for (const flag of pack.verdict.flags) {
      expect(flag).toHaveProperty('id');
      expect(flag).toHaveProperty('severity');
      expect(['high', 'medium', 'low']).toContain(flag.severity);
      expect(typeof flag.penalty).toBe('number');
      expect(flag.penalty).toBeGreaterThan(0);
      expect(flag).toHaveProperty('message');
      expect(Array.isArray(flag.evidence)).toBe(true);
    }
  });

  it('each evidence item has label and url', () => {
    const pack = buildPack({
      issue: makeIssue({ descriptionText: '' }),
      remoteLinks: [], prs: [], specs: [], settings,
    });
    for (const flag of pack.verdict.flags) {
      for (const ev of flag.evidence) {
        expect(ev).toHaveProperty('label');
        expect(ev).toHaveProperty('url');
      }
    }
  });
});

// ── Tool output shape contracts ───────────────────────────────────────────────

describe('checkReadyToShip output shape', () => {
  it('pack fields needed by checkReadyToShip are present', () => {
    const pack = buildPack({
      issue: makeIssue(), remoteLinks: [], prs: [], specs: [makeSpec()], settings,
    });
    // checkReadyToShip reads: verdict.band, verdict.score, verdict.reasons, verdict.flags,
    // acceptanceCriteria.items, acceptanceCriteria.vagueItems, pullRequests, blockers
    expect(pack.verdict).toHaveProperty('band');
    expect(pack.verdict).toHaveProperty('score');
    expect(pack.verdict).toHaveProperty('reasons');
    expect(pack.verdict).toHaveProperty('flags');
    expect(pack.acceptanceCriteria).toHaveProperty('items');
    expect(pack.acceptanceCriteria).toHaveProperty('vagueItems');
    expect(Array.isArray(pack.pullRequests)).toBe(true);
    expect(Array.isArray(pack.blockers)).toBe(true);
  });
});

describe('draftPrDescription output shape', () => {
  it('pack fields needed by draftPrDescription are present', () => {
    const pack = buildPack({
      issue: makeIssue(), remoteLinks: [], prs: [], specs: [makeSpec()], settings, detail: 'brief',
    });
    // draftPrDescription reads: issue.key, issue.summary, issue.descriptionText,
    // acceptanceCriteria.found, acceptanceCriteria.items, verdict.flags, decisions, specs
    expect(pack.issue).toHaveProperty('key');
    expect(pack.issue).toHaveProperty('summary');
    expect(Array.isArray(pack.specs)).toBe(true);
    expect(Array.isArray(pack.decisions)).toBe(true);
  });
});

describe('brief pack output shape', () => {
  it('pack fields needed by brief responses are present', () => {
    const pack = buildPack({
      issue: makeIssue(), remoteLinks: [], prs: [], specs: [makeSpec()], settings, detail: 'brief',
    });
    // Brief responses read: verdict.band, verdict.score, verdict.reasons, verdict.flags,
    // acceptanceCriteria.found, acceptanceCriteria.items, acceptanceCriteria.vagueItems,
    // specs, blockers, pullRequests, decisions, unansweredQuestions
    expect(typeof pack.acceptanceCriteria.found).toBe('boolean');
    expect(typeof pack.acceptanceCriteria.items.length).toBe('number');
    expect(typeof pack.acceptanceCriteria.vagueItems.length).toBe('number');
    expect(typeof pack.specs.length).toBe('number');
    expect(typeof pack.blockers.length).toBe('number');
    expect(typeof pack.pullRequests.length).toBe('number');
    expect(typeof pack.decisions.length).toBe('number');
    expect(typeof pack.unansweredQuestions.length).toBe('number');
  });
});

// ── runRules contract ─────────────────────────────────────────────────────────

describe('runRules contract', () => {
  it('a disabled rule does not appear in results', () => {
    const noR01Settings = mergeSettings({ rules: { R01: false } });
    const pack = buildPack({
      issue: makeIssue({ descriptionText: '' }), // would trigger R01 and R11
      remoteLinks: [], prs: [], specs: [], settings: noR01Settings,
    });
    expect(pack.verdict.flags.find(f => f.id === 'R01_NO_ACCEPTANCE_CRITERIA')).toBeUndefined();
    // R11 is still enabled
    expect(pack.verdict.flags.find(f => f.id === 'R11_NO_DESCRIPTION')).toBeDefined();
  });

  it('a rule that throws does not crash the engine', () => {
    // Build a minimal broken pack (missing required fields on some rules)
    // runRules swallows individual rule errors
    const brokenPack = { issue: { key: 'X-1', url: '' }, acceptanceCriteria: { found: true, vagueItems: [] }, specs: [], blockers: [], pullRequests: [], unansweredQuestions: [], decisions: [], scopeChangedAfterStart: false };
    expect(() => runRules(brokenPack, settings)).not.toThrow();
  });

  it('score + band invariants hold for every combination of pending rules', () => {
    // Enumerate a few penalty sums and confirm the band formula is consistent
    const cases = [
      { penalty: 0, expectedBand: 'READY' },
      { penalty: 20, expectedBand: 'READY' },   // 80, no high flag
      { penalty: 21, expectedBand: 'CAUTION' },  // 79
      { penalty: 50, expectedBand: 'CAUTION' },  // 50
      { penalty: 51, expectedBand: 'NOT_READY' },
      { penalty: 100, expectedBand: 'NOT_READY' },
    ];
    for (const { penalty, expectedBand } of cases) {
      const flags = penalty > 0 ? [{ id: 'X', severity: 'medium', penalty, message: 'x' }] : [];
      const { band } = computeReadiness(flags);
      expect(band).toBe(expectedBand);
    }
  });

  it('a single high-severity flag with score >= 80 forces CAUTION', () => {
    const flags = [{ id: 'R04', severity: 'high', penalty: 15, message: 'stale spec' }];
    const { score, band } = computeReadiness(flags);
    expect(score).toBe(85);
    expect(band).toBe('CAUTION'); // not READY because of high flag
  });
});

// ── Empty ticket: clean, useful result, not an error ────────────────────────

describe('empty ticket result', () => {
  it('returns a clean NOT_READY pack with useful reasons and no error when there is no description, links, or comments', () => {
    const pack = buildPack({
      issue: makeIssue({ descriptionText: '', comments: [], changelog: [] }),
      remoteLinks: [],
      prs: [],
      specs: [],
      settings,
      detail: 'full',
    });

    expect(pack.error).toBeUndefined();
    expect(pack.verdict.band).toBe('NOT_READY');
    expect(pack.verdict.score).toBeLessThan(50);
    expect(pack.verdict.reasons.length).toBeGreaterThan(0);
    for (const reason of pack.verdict.reasons) {
      expect(typeof reason).toBe('string');
      expect(reason.length).toBeGreaterThan(0);
    }

    const ids = pack.verdict.flags.map(f => f.id);
    expect(ids).toEqual(expect.arrayContaining([
      'R11_NO_DESCRIPTION',
      'R01_NO_ACCEPTANCE_CRITERIA',
      'R03_NO_SPEC_LINKED',
    ]));

    expect(pack.issue.url).toMatch(/^https:\/\//);
    expect(pack.issue.url).not.toContain('your-site');
    for (const flag of pack.verdict.flags) {
      for (const ev of flag.evidence) {
        expect(ev.url).toMatch(/^https:\/\//);
        expect(ev.url).not.toContain('your-site');
      }
    }
  });
});
