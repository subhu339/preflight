import { describe, it, expect } from 'vitest';
import { computeReadiness } from '../src/core/scoring.js';

describe('computeReadiness', () => {
  it('returns READY for no flags', () => {
    const r = computeReadiness([]);
    expect(r.score).toBe(100);
    expect(r.band).toBe('READY');
    expect(r.reasons).toHaveLength(0);
  });

  it('score 80 with no high flags → READY', () => {
    const flags = [{ id: 'R02', severity: 'medium', penalty: 20, message: 'Vague' }];
    const r = computeReadiness(flags);
    expect(r.score).toBe(80);
    expect(r.band).toBe('READY');
  });

  it('score 79 → CAUTION', () => {
    const flags = [{ id: 'R03', severity: 'medium', penalty: 21, message: 'No spec' }];
    const r = computeReadiness(flags);
    expect(r.score).toBe(79);
    expect(r.band).toBe('CAUTION');
  });

  it('score 50 → CAUTION', () => {
    const flags = [{ id: 'R01', severity: 'medium', penalty: 50, message: 'No AC' }];
    const r = computeReadiness(flags);
    expect(r.score).toBe(50);
    expect(r.band).toBe('CAUTION');
  });

  it('score 49 → NOT_READY', () => {
    const flags = [{ id: 'R01', severity: 'medium', penalty: 51, message: 'No AC' }];
    const r = computeReadiness(flags);
    expect(r.score).toBe(49);
    expect(r.band).toBe('NOT_READY');
  });

  it('score >= 80 but has high flag → CAUTION (high flag override)', () => {
    const flags = [{ id: 'R04', severity: 'high', penalty: 15, message: 'Stale spec' }];
    const r = computeReadiness(flags);
    expect(r.score).toBe(85);
    expect(r.band).toBe('CAUTION');
  });

  it('score 0 (over-penalised) → NOT_READY', () => {
    const flags = [
      { id: 'R01', severity: 'high', penalty: 25, message: 'No AC' },
      { id: 'R05', severity: 'high', penalty: 20, message: 'Blocker' },
      { id: 'R04', severity: 'high', penalty: 15, message: 'Stale' },
      { id: 'R03', severity: 'medium', penalty: 10, message: 'No spec' },
      { id: 'R11', severity: 'high', penalty: 30, message: 'No desc' },
    ];
    const r = computeReadiness(flags);
    expect(r.score).toBe(0);
    expect(r.band).toBe('NOT_READY');
  });

  it('returns top 3 reasons sorted by penalty', () => {
    const flags = [
      { id: 'R01', severity: 'high', penalty: 25, message: 'A' },
      { id: 'R02', severity: 'medium', penalty: 10, message: 'B' },
      { id: 'R03', severity: 'medium', penalty: 15, message: 'C' },
      { id: 'R04', severity: 'high', penalty: 20, message: 'D' },
    ];
    const r = computeReadiness(flags);
    expect(r.reasons[0]).toBe('A'); // highest penalty first
    expect(r.reasons[1]).toBe('D');
    expect(r.reasons[2]).toBe('C');
    expect(r.reasons).toHaveLength(3);
  });

  it('handles null input', () => {
    const r = computeReadiness(null);
    expect(r.band).toBe('READY');
  });
});
