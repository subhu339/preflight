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
 * Run all enabled rules against a context pack.
 *
 * @param {object} pack     – ContextPack
 * @param {object} settings – merged settings (from mergeSettings)
 * @returns {object[]}       – array of fired flags (non-null results)
 */
export function runRules(pack, settings) {
  const flags = [];
  for (const rule of ALL_RULES) {
    const ruleId = rule.name.toUpperCase(); // e.g. 'R01'
    if (settings.rules[ruleId] === false) continue;
    try {
      const flag = rule(pack, settings);
      if (flag) flags.push(flag);
    } catch (_err) {
      // A broken rule must not crash the whole engine
    }
  }
  return flags;
}
