import { describe, it, expect } from 'vitest';
import { buildTwoTicketPacks, twoTicketScenario } from './fixtures/twoTicketFixtures.js';

function flagIds(pack) {
  return pack.verdict.flags.map(flag => flag.id);
}

describe('PAY-101 vs PAY-102 contrast fixtures', () => {
  it('PAY-101 is risky: NOT_READY with open blocker, stale spec, vague AC, decision drift, and scope change', () => {
    const packs = buildTwoTicketPacks();
    const risky = packs['PAY-101'];

    expect(risky.issue.key).toBe('PAY-101');
    expect(risky.verdict.band).toBe('NOT_READY');
    expect(risky.verdict.score).toBeLessThan(50);

    const ids = flagIds(risky);
    expect(ids).toEqual(expect.arrayContaining([
      'R02_VAGUE_ACCEPTANCE_CRITERIA',
      'R04_STALE_SPEC',
      'R05_OPEN_BLOCKER',
      'R08_DECISION_DRIFT',
      'R10_SCOPE_CHANGE_AFTER_START',
    ]));

    expect(risky.acceptanceCriteria.vagueItems.length).toBeGreaterThan(0);
    expect(risky.blockers.some(blocker => !blocker.resolved)).toBe(true);
    expect(risky.specs[0].staleVsIssue).toBe(true);
    expect(risky.decisions.some(decision => decision.newerThanSpec)).toBe(true);
    expect(risky.scopeChangedAfterStart).toBe(true);
  });

  it('PAY-102 is clean: READY with high score, concrete AC, fresh spec, and no blockers', () => {
    const packs = buildTwoTicketPacks();
    const clean = packs['PAY-102'];

    expect(clean.issue.key).toBe('PAY-102');
    expect(clean.verdict.band).toBe('READY');
    expect(clean.verdict.score).toBeGreaterThanOrEqual(90);

    expect(clean.verdict.flags).toEqual([]);
    expect(clean.acceptanceCriteria.vagueItems).toEqual([]);
    expect(clean.blockers).toEqual([]);
    expect(clean.specs[0].staleVsIssue).toBe(false);
    expect(clean.decisions).toEqual([]);
    expect(clean.scopeChangedAfterStart).toBe(false);
  });

  it('the two tickets have a clear verdict and score contrast', () => {
    const packs = buildTwoTicketPacks();
    const risky = packs['PAY-101'];
    const clean = packs['PAY-102'];

    expect(risky.verdict.band).not.toBe(clean.verdict.band);
    expect(risky.verdict.score).toBeLessThan(clean.verdict.score);
    expect(risky.verdict.score).toBeLessThan(50);
    expect(clean.verdict.score).toBeGreaterThanOrEqual(90);
    expect(flagIds(risky).length).toBeGreaterThan(flagIds(clean).length);
  });

  it('is deterministic across builds', () => {
    const first = buildTwoTicketPacks();
    const second = buildTwoTicketPacks();

    for (const issueKey of ['PAY-101', 'PAY-102']) {
      expect(first[issueKey].verdict.score).toBe(second[issueKey].verdict.score);
      expect(first[issueKey].verdict.band).toBe(second[issueKey].verdict.band);
      expect(flagIds(first[issueKey])).toEqual(flagIds(second[issueKey]));
      expect(first[issueKey].verdict.reasons).toEqual(second[issueKey].verdict.reasons);
    }
  });

  it('fixture seeds contain both keys and no placeholder hosts', () => {
    const scenario = twoTicketScenario();
    expect(Object.keys(scenario).sort()).toEqual(['PAY-101', 'PAY-102']);

    for (const data of Object.values(scenario)) {
      expect(data.issue.url).toMatch(/^https:\/\/example\.atlassian\.net\/browse\//);
      expect(data.issue.url).not.toContain('your-site');
      for (const spec of data.specs) {
        expect(spec.url).toMatch(/^https:\/\/example\.atlassian\.net\/wiki\//);
        expect(spec.url).not.toContain('your-site');
      }
    }
  });
});