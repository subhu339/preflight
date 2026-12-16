/**
 * R02 – VAGUE_ACCEPTANCE_CRITERIA
 * Fires when at least one acceptance criteria item is vague.
 * Penalty is capped at 10 total regardless of how many vague items exist.
 */
export function r02(pack, _settings) {
  const vague = pack.acceptanceCriteria && pack.acceptanceCriteria.vagueItems;
  if (!Array.isArray(vague) || vague.length === 0) return null;

  return {
    id: 'R02_VAGUE_ACCEPTANCE_CRITERIA',
    severity: 'medium',
    penalty: 10,
    message: `${vague.length} acceptance criteria item${vague.length > 1 ? 's are' : ' is'} too vague to verify: "${vague[0].text}".`,
    evidence: [{ label: pack.issue.key, url: pack.issue.url }],
    suggestedAction: 'Rewrite vague items with measurable outcomes (numbers, units, specific behaviors).',
  };
}
