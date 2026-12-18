/**
 * Spec staleness calculations.
 *
 * A spec is stale vs an issue if either:
 *   (a) The issue's description or summary was changed (changelog) AFTER the
 *       spec's last modification — the requirements changed without updating the spec.
 *   (b) The spec's lastModified date is more than staleDays days older than the
 *       most recent description/summary change date (or the issue creation date
 *       if the description was never changed).
 *
 * Crucially: adding a remote link, a comment, a watcher, or any other non-
 * requirement change must NOT make the spec appear stale. Only description
 * and summary changes count as "the requirements changed".
 */

/**
 * Compute staleness for a single spec.
 *
 * The old signature passed an `issue` object so it could read `issue.updated`.
 * That caused false positives because `issue.updated` advances on every Jira
 * event (comment, label, remote-link), not just description changes.
 *
 * The new signature takes only the description-change date and the issue
 * creation date explicitly, so the caller controls what counts as a change.
 *
 * @param {object}      spec                    – { lastModified: ISO string, ... }
 * @param {string|null} lastDescriptionChangeAt – ISO date of most recent description/summary
 *                                                change from findLastDescriptionChange().
 *                                                null = description was never changed.
 * @param {string|null} issueCreatedAt          – ISO date the issue was created, used as the
 *                                                baseline for condition (b) when there has been
 *                                                no description change.
 * @param {number}      staleDays               – from settings (default 14)
 * @returns {{ staleVsIssue: boolean, staleDays: number }}
 */
export function computeStaleness(spec, lastDescriptionChangeAt, issueCreatedAt, staleDays) {
  if (!spec || !spec.lastModified) {
    return { staleVsIssue: false, staleDays: 0, staleReason: null };
  }

  const specDate = new Date(spec.lastModified);

  // ── Condition (a): a description/summary change happened after the spec ───
  let staleVsChange = false;
  if (lastDescriptionChangeAt) {
    staleVsChange = specDate < new Date(lastDescriptionChangeAt);
  }

  // ── Condition (b): spec is more than staleDays days older than the
  //    most recent requirement-change date (or issue creation) ───────────────
  let staleVsAge = false;
  let daysDiff   = 0;

  const referenceDate = lastDescriptionChangeAt
    ? new Date(lastDescriptionChangeAt)
    : (issueCreatedAt ? new Date(issueCreatedAt) : null);

  if (referenceDate) {
    daysDiff   = Math.floor((referenceDate - specDate) / (1000 * 60 * 60 * 24));
    staleVsAge = daysDiff > staleDays;
  }

  const staleReason = staleVsChange
    ? 'desc-change-after-spec'
    : staleVsAge
      ? `spec-older-than-${staleDays}d`
      : null;

  return {
    staleVsIssue: staleVsChange || staleVsAge,
    staleDays: daysDiff,
    staleReason,
  };
}

/**
 * Find the most recent date at which the description or summary was changed,
 * from a Jira changelog array.
 *
 * Jira records the issue's INITIAL field values (summary, description, …) as
 * the first changelog history, timestamped at, before, or slightly after the
 * issue's creation (Jira clock skew). Those entries are creation noise, not
 * requirement changes: the spec page routinely predates the ticket, so counting
 * them makes every freshly-seeded ticket look stale. When issueCreatedAt is
 * supplied, entries at or before that timestamp are ignored, as are initial
 * entries within a short skew window whose description/summary values were
 * empty before the change. Only strictly-later real edits count.
 *
 * @param {Array<{ created: string, items: Array<{ field: string, fromString?: string, toString?: string }> }>} changelog
 * @param {string|null} issueCreatedAt – ISO creation date of the issue
 * @returns {string|null} ISO date string, or null if no such change found
 */
export function findLastDescriptionChange(changelog, issueCreatedAt) {
  if (!Array.isArray(changelog)) return null;

  const createdMs = issueCreatedAt ? new Date(issueCreatedAt).getTime() : null;
  const CREATION_SKEW_MS = 5000;

  let latest = null;

  for (const entry of changelog) {
    if (!entry || !Array.isArray(entry.items)) continue;
    const isDescChange = entry.items.some(
      item => item && (item.field === 'description' || item.field === 'summary')
    );
    if (!isDescChange) continue;
    if (!entry.created) continue;

    const t = new Date(entry.created).getTime();
    // Skip creation-time histories: timestamp equal to (or before) issue creation.
    if (createdMs !== null && !Number.isNaN(t) && t <= createdMs) continue;

    // Also skip the initial history entry when the clock is slightly ahead of
    // the issue's created timestamp. It has empty fromString values, so it is
    // the initial field set, not a requirement change.
    const isInitialCreation =
      createdMs !== null &&
      !Number.isNaN(t) &&
      Math.abs(t - createdMs) <= CREATION_SKEW_MS &&
      entry.items.some(item =>
        item &&
        (item.field === 'description' || item.field === 'summary') &&
        (item.fromString || '') === ''
      );
    if (isInitialCreation) continue;

    const d = new Date(entry.created);
    if (!latest || d > new Date(latest)) {
      latest = entry.created;
    }
  }

  return latest;
}

/**
 * Detect a scope change: description was changed AFTER the issue first moved
 * to an "indeterminate" status category (i.e., work had already begun).
 *
 * @param {Array<{ created: string, items: Array<{ field: string, fromString: string, toString: string }> }>} changelog
 * @returns {boolean}
 */
export function detectScopeChange(changelog) {
  if (!Array.isArray(changelog)) return false;

  let workStartedAt = null;
  for (const entry of changelog) {
    if (!entry || !Array.isArray(entry.items)) continue;
    for (const item of entry.items) {
      if (
        item &&
        item.field === 'status' &&
        typeof item.toString === 'string' &&
        isIndeterminate(item.toString)
      ) {
        const d = new Date(entry.created);
        if (!workStartedAt || d < new Date(workStartedAt)) {
          workStartedAt = entry.created;
        }
      }
    }
  }

  if (!workStartedAt) return false;

  for (const entry of changelog) {
    if (!entry || !Array.isArray(entry.items)) continue;
    const hasDescChange = entry.items.some(
      item => item && item.field === 'description'
    );
    if (!hasDescChange || !entry.created) continue;
    if (new Date(entry.created) > new Date(workStartedAt)) return true;
  }

  return false;
}

function isIndeterminate(statusName) {
  if (!statusName) return false;
  const s = statusName.toLowerCase();
  return (
    s === 'in progress' ||
    s === 'in development' ||
    s === 'in review' ||
    s === 'under review' ||
    s === 'in qa' ||
    s === 'testing' ||
    s === 'blocked' ||
    s === 'in progress (dev)' ||
    s === 'indeterminate'
  );
}
