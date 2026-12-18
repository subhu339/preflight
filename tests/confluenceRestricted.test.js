import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  requestConfluence: vi.fn(),
}));

vi.mock('@forge/api', () => {
  const route = (strings, ...values) => strings.reduce(
    (result, string, index) => result + string + (index < values.length ? String(values[index]) : ''),
    '',
  );

  return {
    default: {
      asUser: () => ({ requestConfluence: mocks.requestConfluence }),
      asApp: () => ({ requestConfluence: mocks.requestConfluence }),
    },
    route,
  };
});

import { findSpecsForIssueDetailed } from '../src/adapters/confluence.js';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Confluence restricted spec handling', () => {
  it('does not add a page found by CQL fallback when the direct fetch returns 403', async () => {
    mocks.requestConfluence.mockImplementation(async url => {
      const value = String(url);
      if (value.includes('/wiki/rest/api/search')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [{
              type: 'page',
              title: 'Restricted Spec',
              excerpt: 'SECRET-CONTENT',
              content: {
                id: '9999',
                title: 'Restricted Spec',
                excerpt: 'SECRET-CONTENT',
                _links: { base: 'https://example.atlassian.net', webui: '/spaces/ENG/pages/9999' },
                version: {},
              },
            }],
          }),
        };
      }

      if (value.includes('/wiki/api/v2/pages/9999')) {
        return { ok: false, status: 403, text: async () => 'forbidden' };
      }

      return { ok: false, status: 404, text: async () => 'not found' };
    });

    const result = await findSpecsForIssueDetailed([], '', 'PAY-101');

    expect(result.specs).toEqual([]);
    expect(result.restricted).toEqual([{
      pageId: '9999',
      url: 'https://example.atlassian.net/spaces/ENG/pages/9999',
      status: 403,
    }]);
    expect(result.partial).toBe(true);
    expect(JSON.stringify(result)).not.toContain('SECRET-CONTENT');
    expect(JSON.stringify(result)).not.toContain('Restricted Spec');
  });
});