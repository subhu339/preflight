/**
 * Tests for all 11 rules.
 * Each test covers: fires-on-pass case, does-not-fire case, and boundary.
 */
import { describe, it, expect } from 'vitest';
import { r01 } from '../src/core/rules/r01.js';
import { r02 } from '../src/core/rules/r02.js';
import { r03 } from '../src/core/rules/r03.js';
import { r04 } from '../src/core/rules/r04.js';
import { r05 } from '../src/core/rules/r05.js';
import { r06 } from '../src/core/rules/r06.js';
import { r07 } from '../src/core/rules/r07.js';
import { r08, extractNumericTokens } from '../src/core/rules/r08.js';
import { r09 } from '../src/core/rules/r09.js';
import { r10 } from '../src/core/rules/r10.js';
import { r11 } from '../src/core/rules/r11.js';

const issue = { key: 'PAY-1', url: 'https://example.atlassian.net/browse/PAY-1', status: 'In Progress', statusCategory: 'indeterminate', assignee: 'Alice', descriptionText: 'Some description' };

// ── R01: No acceptance criteria ───────────────────────────────────────────────
describe('r01 NO_ACCEPTANCE_CRITERIA', () => {
  it('fires when AC not found', () => {
    const pack = { issue, acceptanceCriteria: { found: false } };
    expect(r01(pack, {})).not.toBeNull();
    expect(r01(pack, {}).severity).toBe('high');
  });

  it('does not fire when AC found', () => {
    const pack = { issue, acceptanceCriteria: { found: true, items: ['User can log in'] } };
    expect(r01(pack, {})).toBeNull();
  });
});

// ── R02: Vague AC ─────────────────────────────────────────────────────────────
describe('r02 VAGUE_ACCEPTANCE_CRITERIA', () => {
  it('fires when vague items exist', () => {
    const pack = { issue, acceptanceCriteria: { vagueItems: [{ text: 'fast', reason: 'vague' }] } };
    expect(r02(pack, {})).not.toBeNull();
  });

  it('does not fire when no vague items', () => {
    const pack = { issue, acceptanceCriteria: { vagueItems: [] } };
    expect(r02(pack, {})).toBeNull();
  });

  it('does not fire when vagueItems is undefined', () => {
    const pack = { issue, acceptanceCriteria: {} };
    expect(r02(pack, {})).toBeNull();
  });
});

// ── R03: No spec ──────────────────────────────────────────────────────────────
describe('r03 NO_SPEC_LINKED', () => {
  it('fires when specs is empty', () => {
    expect(r03({ issue, specs: [] }, {})).not.toBeNull();
  });

  it('fires when specs is undefined', () => {
    expect(r03({ issue }, {})).not.toBeNull();
  });

  it('does not fire when spec exists', () => {
    expect(r03({ issue, specs: [{ title: 'Spec', url: 'http://x' }] }, {})).toBeNull();
  });
});

// ── R04: Stale spec ───────────────────────────────────────────────────────────
describe('r04 STALE_SPEC', () => {
  it('fires when a spec is stale', () => {
    const pack = { issue, specs: [{ title: 'Spec', url: 'http://x', staleVsIssue: true, staleDays: 30 }] };
    expect(r04(pack, {})).not.toBeNull();
    expect(r04(pack, {}).severity).toBe('high');
  });

  it('does not fire when spec is not stale', () => {
    const pack = { issue, specs: [{ title: 'Spec', url: 'http://x', staleVsIssue: false, staleDays: 2 }] };
    expect(r04(pack, {})).toBeNull();
  });
});

// ── R05: Open blocker ─────────────────────────────────────────────────────────
describe('r05 OPEN_BLOCKER', () => {
  it('fires for an unresolved blocker', () => {
    const pack = { issue, blockers: [{ key: 'PAY-2', summary: 'Dep', resolved: false, url: 'http://x' }] };
    expect(r05(pack, {})).not.toBeNull();
  });

  it('does not fire when all blockers resolved', () => {
    const pack = { issue, blockers: [{ key: 'PAY-2', resolved: true }] };
    expect(r05(pack, {})).toBeNull();
  });

  it('does not fire when blockers is empty', () => {
    expect(r05({ issue, blockers: [] }, {})).toBeNull();
  });
});

// ── R06: Unassigned ───────────────────────────────────────────────────────────
describe('r06 UNASSIGNED', () => {
  it('fires when in progress and unassigned', () => {
    const pack = { issue: { ...issue, assignee: null, statusCategory: 'indeterminate' } };
    expect(r06(pack, {})).not.toBeNull();
  });

  it('does not fire when assigned', () => {
    expect(r06({ issue }, {})).toBeNull();
  });

  it('does not fire when in backlog (new)', () => {
    const pack = { issue: { ...issue, assignee: null, statusCategory: 'new' } };
    expect(r06(pack, {})).toBeNull();
  });
});

// ── R07: No PR while in progress ─────────────────────────────────────────────
describe('r07 NO_PULL_REQUEST', () => {
  it('fires when in progress with no PRs', () => {
    const pack = { issue: { ...issue, statusCategory: 'indeterminate' }, pullRequests: [] };
    expect(r07(pack, {})).not.toBeNull();
  });

  it('does not fire when PR exists', () => {
    const pack = { issue: { ...issue, statusCategory: 'indeterminate' }, pullRequests: [{ url: 'http://pr' }] };
    expect(r07(pack, {})).toBeNull();
  });

  it('does not fire when status is not indeterminate', () => {
    const pack = { issue: { ...issue, statusCategory: 'new' }, pullRequests: [] };
    expect(r07(pack, {})).toBeNull();
  });
});

// ── R08: Decision drift ───────────────────────────────────────────────────────
describe('r08 DECISION_DRIFT', () => {
  it('fires when a decision has a number not in the spec', () => {
    const pack = {
      issue,
      decisions: [{ newerThanSpec: true, text: 'We decided to use 30 days retention.', author: 'Alice', date: '2026-12-10', url: 'http://d' }],
      specs: [{ title: 'Spec', url: 'http://s', excerpt: 'Retention policy is 90 days.' }],
    };
    // "30" is not in "90", so this should fire
    expect(r08(pack, {})).not.toBeNull();
  });

  it('does not fire when no decisions are newer than spec', () => {
    const pack = {
      issue,
      decisions: [{ newerThanSpec: false, text: 'We decided on 30 days.', author: 'Alice', date: '2026-12-01', url: '' }],
      specs: [],
    };
    expect(r08(pack, {})).toBeNull();
  });

  it('does not fire when decision numbers all appear in spec (known false-positive case)', () => {
    // "2" appears in both: spec says "version 2", decision says "2 days"
    // The flag should NOT fire (documented known false-positive)
    const pack = {
      issue,
      decisions: [{ newerThanSpec: true, text: 'We decided 2 days turnaround.', author: 'Bob', date: '2026-12-10', url: '' }],
      specs: [{ title: 'Spec', url: '', excerpt: 'Ship version 2 on Monday.' }],
    };
    expect(r08(pack, {})).toBeNull();
  });
});

describe('extractNumericTokens', () => {
  it('extracts integers and decimals', () => {
    expect(extractNumericTokens('Use 14 days or 2.5 hours')).toContain('14');
    expect(extractNumericTokens('Use 14 days or 2.5 hours')).toContain('2.5');
  });

  it('deduplicates', () => {
    const tokens = extractNumericTokens('14 items and 14 more');
    expect(tokens.filter(t => t === '14')).toHaveLength(1);
  });

  it('returns empty for no numbers', () => {
    expect(extractNumericTokens('no numbers here')).toHaveLength(0);
  });

  it('returns empty for null', () => {
    expect(extractNumericTokens(null)).toHaveLength(0);
  });
});

// ── R09: Unanswered questions ─────────────────────────────────────────────────
describe('r09 UNANSWERED_QUESTION', () => {
  it('fires when unanswered questions exist', () => {
    const pack = { issue, unansweredQuestions: [{ author: 'Alice', date: '', text: 'Should we use Redis?' }] };
    expect(r09(pack, {})).not.toBeNull();
    expect(r09(pack, {}).severity).toBe('low');
  });

  it('does not fire when no unanswered questions', () => {
    expect(r09({ issue, unansweredQuestions: [] }, {})).toBeNull();
  });
});

// ── R10: Scope change after start ─────────────────────────────────────────────
describe('r10 SCOPE_CHANGE_AFTER_START', () => {
  it('fires when scope changed after start', () => {
    const pack = { issue, scopeChangedAfterStart: true };
    expect(r10(pack, {})).not.toBeNull();
    expect(r10(pack, {}).severity).toBe('medium');
  });

  it('does not fire when scope not changed', () => {
    expect(r10({ issue, scopeChangedAfterStart: false }, {})).toBeNull();
  });
});

// ── R11: No description ───────────────────────────────────────────────────────
describe('r11 NO_DESCRIPTION', () => {
  it('fires when descriptionText is empty', () => {
    const pack = { issue: { ...issue, descriptionText: '' } };
    expect(r11(pack, {})).not.toBeNull();
    expect(r11(pack, {}).severity).toBe('high');
    expect(r11(pack, {}).penalty).toBe(30);
  });

  it('fires when descriptionText is whitespace', () => {
    const pack = { issue: { ...issue, descriptionText: '   \n ' } };
    expect(r11(pack, {})).not.toBeNull();
  });

  it('fires when descriptionText is undefined', () => {
    const pack = { issue: { ...issue, descriptionText: undefined } };
    expect(r11(pack, {})).not.toBeNull();
  });

  it('does not fire when description exists', () => {
    const pack = { issue: { ...issue, descriptionText: 'This ticket fixes the login bug.' } };
    expect(r11(pack, {})).toBeNull();
  });
});
