/**
 * R04 – STALE_SPEC
 * Fires when any linked spec has staleVsIssue === true.
 */
export function r04(pack, _settings) {
  const staleSpecs = (pack.specs || []).filter(s => s.staleVsIssue);
  if (staleSpecs.length === 0) return null;

  const worst = staleSpecs.sort((a, b) => b.staleDays - a.staleDays)[0];

  let message;
  if (worst.staleReason === 'desc-change-after-spec') {
    message = `Linked spec "${worst.title}" is stale: the ticket's description was edited after this spec was last updated. It may not reflect current requirements.`;
  } else if (worst.staleReason && worst.staleReason.startsWith('spec-older-than-')) {
    message = `Linked spec "${worst.title}" is stale (${worst.staleDays} days older than the last ticket change). It may not reflect current requirements.`;
  } else {
    message = `Linked spec "${worst.title}" is stale (${worst.staleDays} days older than the last ticket change). It may not reflect current requirements.`;
  }

  return {
    id: 'R04_STALE_SPEC',
    severity: 'high',
    penalty: 15,
    message,
    evidence: [
      { label: worst.title, url: worst.url },
      { label: pack.issue.key, url: pack.issue.url },
    ],
    suggestedAction: `Review "${worst.title}" and confirm it reflects the current requirements, or update the spec.`,
  };
}
