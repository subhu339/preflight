/**
 * Decision extraction from Jira comments and Confluence pages.
 */

/**
 * Regex that identifies a Jira comment as a decision.
 * Matches common decision language.
 */
const DECISION_RE = /\b(we\s+(decided|agreed)|decision\s*:|decided\s+to|going\s+with|let'?s\s+go\s+with|instead\s+of|final\s+answer|approved|confirmed)\b/i;

/**
 * Extract decisions from an array of Jira comments.
 *
 * @param {Array<{ id: string, author: string, date: string, text: string, url: string }>} comments
 * @param {string|null} specLastModified – ISO date of the most recently modified spec
 * @returns {Array<{ source: 'jira_comment', author: string, date: string, text: string, url: string, newerThanSpec: boolean }>}
 */
export function extractDecisionsFromComments(comments, specLastModified) {
  if (!Array.isArray(comments)) return [];

  const specDate = specLastModified ? new Date(specLastModified) : null;

  return comments
    .filter(c => c && typeof c.text === 'string' && DECISION_RE.test(c.text))
    .map(c => ({
      source: 'jira_comment',
      author: c.author || 'Unknown',
      date: c.date || '',
      text: c.text.length > 400 ? c.text.slice(0, 400) + '…' : c.text,
      url: c.url || '',
      newerThanSpec: specDate && c.date
        ? new Date(c.date) > specDate
        : false,
    }))
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 8);
}

/**
 * Extract decisions from an array of Confluence pages.
 * A page counts as a decision if it is labelled "decision" or titled ADR/decision.
 *
 * @param {Array<{ pageId: string, title: string, url: string, space: string, lastModified: string, excerpt: string, labels: string[] }>} pages
 * @param {string|null} specLastModified
 * @returns {Array<{ source: 'confluence', author: string, date: string, text: string, url: string, newerThanSpec: boolean }>}
 */
export function extractDecisionsFromPages(pages, specLastModified) {
  if (!Array.isArray(pages)) return [];

  const specDate = specLastModified ? new Date(specLastModified) : null;
  const decisionTitleRe = /\b(adr|decision|decided|decision\s+record)\b/i;

  return pages
    .filter(p => {
      if (!p) return false;
      const labels = Array.isArray(p.labels) ? p.labels : [];
      const hasDecisionLabel = labels.some(l =>
        typeof l === 'string' && /^decision$/i.test(l.trim())
      );
      const hasDecisionTitle = p.title && decisionTitleRe.test(p.title);
      return hasDecisionLabel || hasDecisionTitle;
    })
    .map(p => ({
      source: 'confluence',
      author: p.lastModifiedBy || 'Unknown',
      date: p.lastModified || '',
      text: p.excerpt
        ? (p.excerpt.length > 400 ? p.excerpt.slice(0, 400) + '…' : p.excerpt)
        : '',
      url: p.url || '',
      newerThanSpec: specDate && p.lastModified
        ? new Date(p.lastModified) > specDate
        : false,
    }))
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 8);
}

/**
 * Merge comment decisions and page decisions, sort by date, keep 8 most recent.
 *
 * @param {object[]} commentDecisions
 * @param {object[]} pageDecisions
 * @returns {object[]}
 */
export function mergeDecisions(commentDecisions, pageDecisions) {
  return [...commentDecisions, ...pageDecisions]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, 8);
}

/**
 * Find unanswered questions: comments whose last sentence ends with '?',
 * in the last 7 days, with no later comment by a different author.
 *
 * @param {Array<{ id: string, author: string, date: string, text: string }>} comments
 * @returns {Array<{ author: string, date: string, text: string }>}
 */
export function findUnansweredQuestions(comments) {
  if (!Array.isArray(comments)) return [];

  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  const result = [];

  for (let i = 0; i < comments.length; i++) {
    const c = comments[i];
    if (!c || typeof c.text !== 'string') continue;

    // Must end with ?
    if (!c.text.trim().endsWith('?')) continue;

    // Must be within last 7 days
    const commentDate = c.date ? new Date(c.date) : null;
    if (!commentDate || (now - commentDate.getTime()) > sevenDaysMs) continue;

    // Check if any later comment is by a different author
    const hasReply = comments.some((other, j) => {
      if (j <= i) return false;
      if (!other || other.author === c.author) return false;
      return other.date && new Date(other.date) > commentDate;
    });

    if (!hasReply) {
      result.push({
        author: c.author || 'Unknown',
        date: c.date || '',
        text: c.text.length > 400 ? c.text.slice(0, 400) + '…' : c.text,
      });
    }
  }

  return result;
}
