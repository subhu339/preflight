/**
 * Settings resolver — called by the Forge UI Kit settings admin page.
 * Saves and loads site-level Preflight configuration.
 */
import Resolver from '@forge/resolver';
import { kvs as storage } from '@forge/kvs';
import { mergeSettings, defaults } from '../core/defaults.js';

const resolver = new Resolver();

resolver.define('getSettings', async () => {
  const raw = await storage.get('preflight-settings').catch(() => null);
  return mergeSettings(raw);
});

resolver.define('saveSettings', async ({ payload }) => {
  const { staleDays, rules, extraVagueWords, acHeadingNames } = payload || {};

  const toSave = {};

  if (typeof staleDays === 'number' && staleDays > 0 && staleDays <= 365) {
    toSave.staleDays = staleDays;
  }

  if (rules && typeof rules === 'object') {
    // Only allow toggling known rule IDs
    const knownIds = Object.keys(defaults.rules);
    const filtered = {};
    for (const id of knownIds) {
      if (typeof rules[id] === 'boolean') filtered[id] = rules[id];
    }
    toSave.rules = filtered;
  }

  if (Array.isArray(extraVagueWords)) {
    toSave.extraVagueWords = extraVagueWords
      .filter(w => typeof w === 'string' && w.trim())
      .map(w => w.trim().toLowerCase())
      .slice(0, 50);
  }

  if (Array.isArray(acHeadingNames)) {
    toSave.acHeadingNames = acHeadingNames
      .filter(h => typeof h === 'string' && h.trim())
      .map(h => h.trim().toLowerCase())
      .slice(0, 20);
  }

  await storage.set('preflight-settings', toSave);
  return { ok: true, saved: toSave };
});

resolver.define('resetSettings', async () => {
  await storage.delete('preflight-settings');
  return { ok: true, settings: defaults };
});

export const handler = resolver.getDefinitions();
