import { loadContextPack } from './loadContextPack.js';
import { toErrorResponse, validateIssueKey } from './errors.js';

export async function handler(payload) {
  const { issueKey, detail = 'full' } = payload || {};

  const invalid = validateIssueKey(issueKey);
  if (invalid) return invalid;

  if (detail !== 'full' && detail !== 'brief') {
    return { error: 'BAD_INPUT', message: 'detail must be either "full" or "brief"' };
  }

  const key = issueKey.trim().toUpperCase();

  try {
    const { pack } = await loadContextPack(key, detail);
    return pack;
  } catch (err) {
    console.error('[Preflight] getContextPack error:', err.stack || err);
    return toErrorResponse(err);
  }
}