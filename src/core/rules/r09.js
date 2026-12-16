/**
 * R09 – UNANSWERED_QUESTION
 * Fires when at least one unanswered question exists in the ticket comments.
 */
export function r09(pack, _settings) {
  const questions = pack.unansweredQuestions || [];
  if (questions.length === 0) return null;

  const first = questions[0];

  return {
    id: 'R09_UNANSWERED_QUESTION',
    severity: 'low',
    penalty: 5,
    message: `${questions.length} unanswered question${questions.length > 1 ? 's' : ''} in comments. Example: "${first.text.slice(0, 100)}${first.text.length > 100 ? '…' : ''}"`,
    evidence: [{ label: pack.issue.key, url: pack.issue.url }],
    suggestedAction: `Answer the open question${questions.length > 1 ? 's' : ''} from ${first.author} before starting work.`,
  };
}
