import { describe, it, expect } from 'vitest';
import {
  extractDecisionsFromComments,
  extractDecisionsFromPages,
  mergeDecisions,
  findUnansweredQuestions,
} from '../src/core/decisions.js';

const baseComment = {
  id: '1',
  author: 'Alice',
  date: '2026-12-10T10:00:00Z',
  text: 'We decided to use React for the frontend.',
  url: 'https://example.atlassian.net/browse/PAY-1?focusedCommentId=1',
};

describe('extractDecisionsFromComments', () => {
  it('extracts a decision comment', () => {
    const r = extractDecisionsFromComments([baseComment], null);
    expect(r).toHaveLength(1);
    expect(r[0].source).toBe('jira_comment');
    expect(r[0].author).toBe('Alice');
  });

  it('ignores comments without decision language', () => {
    const r = extractDecisionsFromComments([{
      ...baseComment,
      text: 'Here is an update on the ticket.',
    }], null);
    expect(r).toHaveLength(0);
  });

  it('marks newerThanSpec correctly', () => {
    const r = extractDecisionsFromComments([baseComment], '2026-12-01T00:00:00Z');
    expect(r[0].newerThanSpec).toBe(true);
  });

  it('marks newerThanSpec false when spec is newer', () => {
    const r = extractDecisionsFromComments([baseComment], '2026-12-20T00:00:00Z');
    expect(r[0].newerThanSpec).toBe(false);
  });

  it('truncates text at 400 chars', () => {
    const longText = 'We decided to ' + 'x'.repeat(500);
    const r = extractDecisionsFromComments([{ ...baseComment, text: longText }], null);
    expect(r[0].text.length).toBeLessThanOrEqual(401);
    expect(r[0].text.endsWith('…')).toBe(true);
  });

  it('sorts by date descending', () => {
    const c1 = { ...baseComment, id: '1', date: '2026-12-01T00:00:00Z', text: 'We decided on alpha.' };
    const c2 = { ...baseComment, id: '2', date: '2026-12-10T00:00:00Z', text: 'We decided on beta.' };
    const r = extractDecisionsFromComments([c1, c2], null);
    expect(r[0].date).toBe('2026-12-10T00:00:00Z');
  });

  it('returns empty for null input', () => {
    expect(extractDecisionsFromComments(null, null)).toHaveLength(0);
  });
});

describe('extractDecisionsFromPages', () => {
  const basePage = {
    pageId: '123',
    title: 'ADR-001: Choose database',
    url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/123',
    space: 'ENG',
    lastModified: '2026-12-05T00:00:00Z',
    lastModifiedBy: 'Bob',
    excerpt: 'We decided to use PostgreSQL.',
    labels: [],
  };

  it('extracts a page with ADR in the title', () => {
    const r = extractDecisionsFromPages([basePage], null);
    expect(r).toHaveLength(1);
    expect(r[0].source).toBe('confluence');
  });

  it('extracts a page with "decision" label', () => {
    const r = extractDecisionsFromPages([{ ...basePage, title: 'DB choice', labels: ['decision'] }], null);
    expect(r).toHaveLength(1);
  });

  it('ignores pages without decision signals', () => {
    const r = extractDecisionsFromPages([{ ...basePage, title: 'Sprint notes', labels: [] }], null);
    expect(r).toHaveLength(0);
  });

  it('marks newerThanSpec correctly', () => {
    const r = extractDecisionsFromPages([basePage], '2026-12-01T00:00:00Z');
    expect(r[0].newerThanSpec).toBe(true);
  });
});

describe('mergeDecisions', () => {
  it('merges and sorts by date', () => {
    const a = [{ date: '2026-12-01T00:00:00Z', text: 'A' }];
    const b = [{ date: '2026-12-10T00:00:00Z', text: 'B' }];
    const r = mergeDecisions(a, b);
    expect(r[0].text).toBe('B');
  });

  it('caps at 8 results', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}T00:00:00Z`, text: String(i) }));
    expect(mergeDecisions(many, [])).toHaveLength(8);
  });
});

describe('findUnansweredQuestions', () => {
  it('finds a recent unanswered question', () => {
    const now = new Date().toISOString();
    const q = { id: '1', author: 'Alice', date: now, text: 'Should we use Redis?' };
    const r = findUnansweredQuestions([q]);
    expect(r).toHaveLength(1);
  });

  it('ignores questions older than 7 days', () => {
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    const q = { id: '1', author: 'Alice', date: old, text: 'Should we use Redis?' };
    expect(findUnansweredQuestions([q])).toHaveLength(0);
  });

  it('ignores questions that have a reply', () => {
    const now = new Date().toISOString();
    const later = new Date(Date.now() + 1000).toISOString();
    const q = { id: '1', author: 'Alice', date: now, text: 'Should we use Redis?' };
    const reply = { id: '2', author: 'Bob', date: later, text: 'Yes, Redis.' };
    expect(findUnansweredQuestions([q, reply])).toHaveLength(0);
  });
});
