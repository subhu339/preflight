import { describe, it, expect } from 'vitest';
import { defaults, mergeSettings } from '../src/core/defaults.js';

describe('mergeSettings', () => {
  it('returns defaults for null', () => {
    expect(mergeSettings(null)).toEqual(defaults);
  });

  it('returns defaults for undefined', () => {
    expect(mergeSettings(undefined)).toEqual(defaults);
  });

  it('overrides staleDays', () => {
    expect(mergeSettings({ staleDays: 7 }).staleDays).toBe(7);
  });

  it('keeps default staleDays for non-number', () => {
    expect(mergeSettings({ staleDays: 'bad' }).staleDays).toBe(defaults.staleDays);
  });

  it('overrides a single rule toggle', () => {
    const s = mergeSettings({ rules: { R01: false } });
    expect(s.rules.R01).toBe(false);
    expect(s.rules.R02).toBe(true);
  });

  it('overrides extraVagueWords', () => {
    const s = mergeSettings({ extraVagueWords: ['enterprise-grade'] });
    expect(s.extraVagueWords).toContain('enterprise-grade');
  });

  it('ignores non-array extraVagueWords', () => {
    const s = mergeSettings({ extraVagueWords: 'bad' });
    expect(s.extraVagueWords).toEqual(defaults.extraVagueWords);
  });

  it('defaults has all 11 rules enabled', () => {
    expect(Object.keys(defaults.rules)).toHaveLength(11);
    Object.values(defaults.rules).forEach(v => expect(v).toBe(true));
  });
});
