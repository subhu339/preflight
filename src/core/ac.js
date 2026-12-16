/**
 * Acceptance Criteria extraction and vagueness classification.
 */

/**
 * Built-in vague words. An item is vague if it contains one of these words
 * and no number/unit, OR if it is fewer than 4 words.
 */
const BUILT_IN_VAGUE_WORDS = [
  'fast', 'quick', 'quickly', 'slow', 'user-friendly', 'user friendly',
  'intuitive', 'robust', 'scalable', 'appropriate', 'as needed',
  'etc', 'tbd', 'should work', 'properly', 'nice', 'better', 'improve',
  'improved', 'seamless', 'seamlessly', 'easy', 'easily', 'reasonable',
  'reasonably', 'adequate', 'adequately', 'sufficient', 'sufficiently',
  'good', 'well', 'correct', 'correctly', 'efficient', 'efficiently',
  'smooth', 'smoothly', 'responsive', 'responsively', 'clear', 'clearly',
  'simple', 'simply',
];

/**
 * Headings that signal the start of an AC block.
 */
const BUILT_IN_AC_HEADINGS = [
  'acceptance criteria',
  'acceptance criterion',
  'ac',
  'definition of done',
  'dod',
  'done criteria',
  'done when',
  'success criteria',
];

/**
 * Extract acceptance criteria from plain text (already converted from ADF).
 *
 * Strategy:
 * 1. Find a heading line matching the AC heading pattern.
 * 2. Collect bullet, numbered, checkbox, or Gherkin lines after it.
 * 3. Stop at the next heading or a blank line followed by non-list content.
 * 4. Fall back to Gherkin-only scan of the whole text if no heading found.
 *
 * @param {string} text – plain text of the description
 * @param {string[]} extraHeadings – additional heading names from settings
 * @returns {{ found: boolean, source: string, items: string[] }}
 */
export function extractAcceptanceCriteria(text, extraHeadings = []) {
  if (!text || typeof text !== 'string') {
    return { found: false, source: 'none', items: [] };
  }

  const lines = text.split('\n');
  const allHeadings = [
    ...BUILT_IN_AC_HEADINGS,
    ...extraHeadings.map(h => h.toLowerCase().trim()),
  ];

  // Build a regex that matches any of the heading names as a full line
  // (possibly with leading #s and trailing punctuation / colon)
  const headingPattern = new RegExp(
    '^#{0,6}\\s*(' +
      allHeadings.map(h => h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
    ')\\s*:?\\s*$',
    'i'
  );

  let acStartIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    if (headingPattern.test(lines[i].trim())) {
      acStartIndex = i + 1;
      break;
    }
  }

  if (acStartIndex !== -1) {
    const items = collectItems(lines, acStartIndex);
    if (items.length > 0) {
      return { found: true, source: 'description', items };
    }
  }

  // Fallback: Gherkin scan of full text
  const gherkin = extractGherkin(lines);
  if (gherkin.length > 0) {
    return { found: true, source: 'description', items: gherkin };
  }

  return { found: false, source: 'none', items: [] };
}

/**
 * Collect list items starting at lineIndex.
 * Accepts: - item, * item, 1. item, [x] item, [ ] item
 * and Gherkin (Given/When/Then/And/But).
 * Stops at a blank line, or a heading (line starting with # or ALL CAPS word
 * that isn't a Gherkin keyword).
 */
function collectItems(lines, startIndex) {
  const listLineRe = /^(\s*[-*+]|\s*\d+[.)]\s|\s*\[[ xX]\]\s|Given\b|When\b|Then\b|And\b|But\b)/i;
  const headingRe = /^#{1,6}\s/;
  const items = [];
  let blankCount = 0;

  for (let i = startIndex; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed === '') {
      blankCount++;
      // Allow one blank line inside a list; stop after two
      if (blankCount >= 2) break;
      continue;
    }
    blankCount = 0;

    // Stop at next heading
    if (headingRe.test(trimmed)) break;

    if (listLineRe.test(trimmed)) {
      const text = trimmed
        .replace(/^[-*+]\s+/, '')
        .replace(/^\d+[.)]\s+/, '')
        .replace(/^\[[ xX]\]\s+/, '')
        .trim();
      if (text) items.push(text);
    } else if (items.length > 0) {
      // Non-list line after we've started collecting — stop
      break;
    }
  }

  return items;
}

/**
 * Scan all lines for Gherkin patterns and collect scenario steps.
 */
function extractGherkin(lines) {
  const gherkinRe = /^(Given|When|Then|And|But)\b/i;
  const items = [];
  for (const line of lines) {
    if (gherkinRe.test(line.trim())) {
      items.push(line.trim());
    }
  }
  return items;
}

/**
 * NUMBER_UNIT_RE: a number possibly followed by a unit word.
 * Used to decide if a vague item is saved by having a concrete number.
 */
const NUMBER_UNIT_RE = /\b\d+(\.\d+)?\s*(ms|s|sec|second|seconds|min|minute|minutes|hour|hours|day|days|week|weeks|month|months|year|years|%|percent|kb|mb|gb|tb|px|rem|em|pt|rps|rpm|k|m|b|users?|requests?|items?|records?)?\b/i;

/**
 * Classify vague acceptance criteria items.
 *
 * An item is vague if:
 *   - It matches a vague word AND has no number/unit, OR
 *   - It is fewer than 4 words.
 *
 * @param {string[]} items
 * @param {string[]} extraVagueWords – additional vague words from settings
 * @returns {{ text: string, reason: string }[]}
 */
export function classifyVagueness(items, extraVagueWords = []) {
  if (!Array.isArray(items)) return [];

  const allVague = [
    ...BUILT_IN_VAGUE_WORDS,
    ...extraVagueWords.map(w => w.toLowerCase().trim()),
  ];

  const results = [];

  for (const item of items) {
    if (typeof item !== 'string') continue;
    const lower = item.toLowerCase();
    const wordCount = item.trim().split(/\s+/).filter(Boolean).length;

    // Fewer than 4 words
    if (wordCount < 4) {
      results.push({ text: item, reason: 'Too short to be verifiable (fewer than 4 words)' });
      continue;
    }

    // Contains a vague word AND no number/unit
    const matchedWord = allVague.find(w => {
      const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp('\\b' + escaped + '\\b', 'i').test(lower);
    });

    if (matchedWord && !NUMBER_UNIT_RE.test(item)) {
      results.push({
        text: item,
        reason: `Contains vague term "${matchedWord}" with no measurable number or unit`,
      });
    }
  }

  return results;
}
