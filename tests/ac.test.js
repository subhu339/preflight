import { describe, it, expect } from 'vitest';
import { extractAcceptanceCriteria, classifyVagueness } from '../src/core/ac.js';

describe('extractAcceptanceCriteria', () => {
  it('returns not found for empty string', () => {
    const r = extractAcceptanceCriteria('');
    expect(r.found).toBe(false);
    expect(r.items).toHaveLength(0);
  });

  it('returns not found for null', () => {
    expect(extractAcceptanceCriteria(null).found).toBe(false);
  });

  it('extracts bullet list under "Acceptance Criteria" heading', () => {
    const text = `## Acceptance Criteria\n- User can log in\n- Password resets in < 5 seconds`;
    const r = extractAcceptanceCriteria(text);
    expect(r.found).toBe(true);
    expect(r.items).toContain('User can log in');
    expect(r.items).toContain('Password resets in < 5 seconds');
  });

  it('extracts under "Definition of Done" heading', () => {
    const text = `## Definition of Done\n- All unit tests pass\n- Coverage > 80%`;
    const r = extractAcceptanceCriteria(text);
    expect(r.found).toBe(true);
    expect(r.items.length).toBeGreaterThan(0);
  });

  it('extracts Gherkin without heading', () => {
    const text = `Given user is logged in\nWhen they click submit\nThen order is created`;
    const r = extractAcceptanceCriteria(text);
    expect(r.found).toBe(true);
    expect(r.items.some(i => i.startsWith('Given'))).toBe(true);
  });

  it('uses extra headings from settings', () => {
    const text = `## Exit Criteria\n- Tests pass`;
    const r = extractAcceptanceCriteria(text, ['exit criteria']);
    expect(r.found).toBe(true);
  });

  it('case insensitive heading match', () => {
    const text = `## ACCEPTANCE CRITERIA\n- item one`;
    const r = extractAcceptanceCriteria(text);
    expect(r.found).toBe(true);
  });

  it('handles checkbox format', () => {
    const text = `## Acceptance Criteria\n[ ] Feature works\n[x] Signed off`;
    const r = extractAcceptanceCriteria(text);
    expect(r.found).toBe(true);
    expect(r.items).toContain('Feature works');
    expect(r.items).toContain('Signed off');
  });

  it('stops at the next heading', () => {
    const text = `## Acceptance Criteria\n- AC item\n## Other Heading\n- not an AC`;
    const r = extractAcceptanceCriteria(text);
    expect(r.items).toContain('AC item');
    expect(r.items).not.toContain('not an AC');
  });
});

describe('classifyVagueness', () => {
  it('flags items with vague words and no numbers', () => {
    const r = classifyVagueness(['The app should be fast']);
    expect(r.length).toBe(1);
    expect(r[0].reason).toContain('fast');
  });

  it('does not flag vague word if it has a number', () => {
    const r = classifyVagueness(['Response time should be fast under 200ms']);
    expect(r).toHaveLength(0);
  });

  it('flags items with fewer than 4 words', () => {
    const r = classifyVagueness(['Works correctly']);
    expect(r.length).toBe(1);
    expect(r[0].reason).toContain('fewer than 4 words');
  });

  it('does not flag specific measurable items', () => {
    const r = classifyVagueness(['User can log in with email and password']);
    expect(r).toHaveLength(0);
  });

  it('uses extra vague words from settings', () => {
    const r = classifyVagueness(['The app should be enterprise-grade'], ['enterprise-grade']);
    expect(r.length).toBe(1);
  });

  it('handles empty array', () => {
    expect(classifyVagueness([])).toHaveLength(0);
  });

  it('handles null input', () => {
    expect(classifyVagueness(null)).toHaveLength(0);
  });
});
