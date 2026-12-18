export function validateIssueKey(issueKey) {
  if (!issueKey || typeof issueKey !== 'string') {
    return { error: 'INVALID_INPUT', message: 'issueKey is required' };
  }

  const key = issueKey.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) {
    return { error: 'BAD_INPUT', message: 'issueKey must look like ABC-123' };
  }

  return null;
}

export function toErrorResponse(err) {
  const status = err?.status;

  if (status === 400 || status === 422) {
    return { error: 'BAD_INPUT', message: err.message };
  }
  if (status === 401 || status === 403) {
    return { error: 'FORBIDDEN', message: err.message };
  }
  if (status === 404) {
    return { error: 'NOT_FOUND', message: err.message };
  }
  if (status === 429 || status >= 500) {
    return { error: 'UPSTREAM', message: err.message };
  }

  return { error: 'JIRA_ERROR', message: err.message };
}