/**
 * R05 – OPEN_BLOCKER
 * Fires when any linked blocker is unresolved.
 * Total penalty is capped at 20.
 */
export function r05(pack, _settings) {
  const openBlockers = (pack.blockers || []).filter(b => !b.resolved);
  if (openBlockers.length === 0) return null;

  const first = openBlockers[0];

  return {
    id: 'R05_OPEN_BLOCKER',
    severity: 'high',
    penalty: 20,
    message: `${openBlockers.length} open blocker${openBlockers.length > 1 ? 's' : ''}: ${openBlockers.map(b => b.key).join(', ')}. Work cannot proceed until ${openBlockers.length > 1 ? 'these are' : 'this is'} resolved.`,
    evidence: openBlockers.slice(0, 3).map(b => ({
      label: `${b.key}: ${b.summary || ''}`.trim(),
      url: b.url || '',
    })),
    suggestedAction: `Resolve ${first.key} (${first.summary || 'the blocking ticket'}) before starting work on ${pack.issue.key}.`,
  };
}
