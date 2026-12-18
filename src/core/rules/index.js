/**
 * Rules index — exports all 11 rules and the runRules helper.
 *
 * Each rule is a pure function: (pack, settings) => flag | null
 * where `pack` is a ContextPack and `settings` is the merged site settings.
 */
import { r01 } from './r01.js';
import { r02 } from './r02.js';
import { r03 } from './r03.js';
import { r04 } from './r04.js';
import { r05 } from './r05.js';
import { r06 } from './r06.js';
import { r07 } from './r07.js';
import { r08 } from './r08.js';
import { r09 } from './r09.js';
import { r10 } from './r10.js';
import { r11 } from './r11.js';

export const ALL_RULES = [r11, r01, r02, r03, r04, r05, r06, r07, r08, r09, r10];

/**
 * Run enabled rules and collect both fired flags and rule failures.
 *
 * A broken rule must not crash the whole engine, but it must not disappear
 * either: callers get the flags plus a deterministic list of errors.
 *
 * @param {object} pack
 * @param {object} settings
 * @param {Array<function>} rules
 * @returns {{ flags: object[], errors: { rule: string, message: string }[] }}
 */
export function runRulesWithRules(pack, settings, rules = ALL_RULES) {
  const flags = [];
  const errors = [];
  const ruleSettings = settings?.rules || {};

  for (const rule of rules) {
    const ruleId = (rule.name || 'UNKNOWN').toUpperCase();
    if (ruleSettings[ruleId] === false) continue;
    try {
      const flag = rule(pack, settings);
      if (flag) flags.push(flag);
    } catch (err) {
      errors.push({ rule: ruleId, message: err?.message || String(err) });
    }
  }

  return { flags, errors };
}

export function runRulesWithDiagnostics(pack, settings) {
  return runRulesWithRules(pack, settings, ALL_RULES);
}

/**
 * Run all enabled rules against a context pack.
 *
 * @param {object} pack
 * @param {object} settings
 * @returns {object[]}
 */
export function runRules(pack, settings) {
  return runRulesWithRules(pack, settings).flags;
}
