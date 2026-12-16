/**
 * R04 – STALE_SPEC
 * Fires when any linked spec has staleVsIssue === true.
 */
export function r04(pack, _settings) {
  const staleSpecs = (pack.specs || []).filter(s => s.staleVsIssue);
  if (staleSpecs.length === 0) return null;

  const worst = staleSpecs.sort((a, b) => b.staleDays - a.staleDays)[0];

  return {
    id: 'R04_STALE_SPEC',
    severity: 'high',
    penalty: 15,
    message: `Linked spec "${worst.title}" is stale (${worst.staleDays} days older than the last ticket change). It may not reflect current requirements.`,
    evidence: [
      { label: worst.title, url: worst.url },
      { label: pack.issue.key, url: pack.issue.url },
    ],
    suggestedAction: `Review "${worst.title}" and confirm it reflects the current requirements, or update the spec.`,
  };
}
