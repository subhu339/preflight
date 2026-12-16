/**
 * R03 – NO_SPEC_LINKED
 * Fires when no Confluence spec was found by any method.
 */
export function r03(pack, _settings) {
  const specs = pack.specs;
  if (!Array.isArray(specs) || specs.length === 0) {
    return {
      id: 'R03_NO_SPEC_LINKED',
      severity: 'medium',
      penalty: 10,
      message: 'No linked Confluence spec found. The ticket has no design or requirements document.',
      evidence: [{ label: pack.issue.key, url: pack.issue.url }],
      suggestedAction: 'Link a Confluence page as a remote link on this ticket, or embed the URL in the description.',
    };
  }
  return null;
}
