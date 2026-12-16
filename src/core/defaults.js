/**
 * Default settings for the Preflight rules engine.
 * These values are used when no site-level settings have been saved.
 */
export const defaults = {
  // A spec is considered stale if it is older than the issue's last
  // description/summary change, OR if it is more than staleDays old
  // relative to issue.updated.
  staleDays: 14,

  // Rule toggles — set false to disable a rule entirely.
  rules: {
    R01: true,
    R02: true,
    R03: true,
    R04: true,
    R05: true,
    R06: true,
    R07: true,
    R08: true,
    R09: true,
    R10: true,
    R11: true,
  },

  // Additional vague words the site admin wants to flag beyond the built-in list.
  extraVagueWords: [],

  // Additional heading names that signal the start of an AC section.
  // The built-in list covers common variants; admins can add their own.
  acHeadingNames: [],
};

/**
 * Merge user-supplied settings with defaults.
 * Unknown keys in userSettings are ignored.
 * @param {object} userSettings – raw value from Forge storage (may be null/undefined)
 * @returns {object} merged settings
 */
export function mergeSettings(userSettings) {
  if (!userSettings || typeof userSettings !== 'object') return defaults;
  return {
    staleDays: typeof userSettings.staleDays === 'number' ? userSettings.staleDays : defaults.staleDays,
    rules: { ...defaults.rules, ...(userSettings.rules || {}) },
    extraVagueWords: Array.isArray(userSettings.extraVagueWords)
      ? userSettings.extraVagueWords
      : defaults.extraVagueWords,
    acHeadingNames: Array.isArray(userSettings.acHeadingNames)
      ? userSettings.acHeadingNames
      : defaults.acHeadingNames,
  };
}
