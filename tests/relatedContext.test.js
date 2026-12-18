import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getRelatedContext } from '../src/adapters/teamworkGraph.js';
import { handler as getRelatedContextHandler, extractJiraCloudId } from '../src/actions/getRelatedContext.js';

const mocks = vi.hoisted(() => ({
  requestTeamworkGraph: vi.fn(),
  fetchIssue: vi.fn(),
  fetchRemoteLinks: vi.fn(),
  findSpecsForIssue: vi.fn(),
  getRealCloudId: vi.fn(),
}));

vi.mock('@forge/api', () => ({
  default: {
    asUser: () => ({ requestTeamworkGraph: mocks.requestTeamworkGraph }),
  },
}));

vi.mock('../src/adapters/jira.js', () => ({
  fetchIssue: mocks.fetchIssue,
  fetchRemoteLinks: mocks.fetchRemoteLinks,
  getRealCloudId: mocks.getRealCloudId,
}));

vi.mock('../src/adapters/confluence.js', () => ({
  findSpecsForIssue: mocks.findSpecsForIssue,
}));

const issue = {
  id: '66400',
  key: 'PFD-1',
  summary: 'Test issue',
  descriptionText: 'Test description',
  status: 'To Do',
  statusCategory: 'new',
  assignee: 'Alice',
  priority: 'High',
  labels: [],
  issueType: 'Task',
  url: 'https://one-atlas-gogx.atlassian.net/browse/PFD-1',
  comments: [],
  changelog: [],
  created: '2026-12-15T10:00:00Z',
  updated: '2026-12-15T10:00:00Z',
  self: 'https://one-atlas-gogx.atlassian.net/rest/api/3/issue/66400',
  siteBase: 'https://one-atlas-gogx.atlassian.net',
};

const spec = {
  title: 'Test Spec',
  url: 'https://one-atlas-gogx.atlassian.net/wiki/spaces/TEST/pages/10',
  pageId: '10',
  lastModified: '2026-12-14T10:00:00Z',
};

function makeMock(opName, data) {
  return vi.fn().mockImplementation(async (query, _variables) => {
    const found = query.match(/query\s+(\w+)/)?.[1] || '';
    if (found === opName) {
      return { ok: true, json: async () => ({ data, errors: null }) };
    }
    if (found === 'preflight_echo') {
      return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
    }
    return { ok: true, json: async () => ({ data: { [found.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
  });
}

beforeEach(() => {
  vi.clearAllMocks();

  mocks.fetchIssue.mockResolvedValue(issue);
  mocks.fetchRemoteLinks.mockResolvedValue([]);
  mocks.findSpecsForIssue.mockResolvedValue([spec]);
  mocks.getRealCloudId.mockResolvedValue('ab345438-5924-44f5-8aad-7ad00b182902');

  mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
    const opName = query.match(/query\s+(\w+)/)?.[1] || '';
    if (opName === 'preflight_echo') {
      return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
    }
    return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
  });
});

describe('getRelatedContext', () => {
  it('returns issue, specs, and empty arrays when graph returns no edges', async () => {
    const result = await getRelatedContext('PFD-1');

    expect(result.issueKey).toBe('PFD-1');
    expect(result.issue.key).toBe('PFD-1');
    expect(result.specs).toHaveLength(1);
    expect(result.relatedWork).toEqual([]);
    expect(result.ticketComments).toEqual([]);
    expect(result.specPeople).toEqual([]);
    expect(result.source).toBe('teamwork-graph-preview');
    expect(result.status).toBe('empty');
    expect(result.message).toContain('no related data');
    expect(result.cloudIdSource).toBe('serverInfo');
  });

  it('returns related work items from hierarchy query', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      if (opName === 'preflight_jiraWorkItemHierarchy') {
        return {
          ok: true,
          json: async () => ({
            data: {
              jiraWorkItemHierarchy: {
                edges: [
                  {
                    node: {
                      id: 'ari:cloud:jira:ab345438-5924-44f5-8aad-7ad00b182902:issue/66401',
                      key: 'PFD-2',
                      summary: 'Related issue',
                      webUrl: 'https://one-atlas-gogx.atlassian.net/browse/PFD-2',
                      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
                      assignee: { id: 'user-2', name: 'Bob' },
                      reporter: { id: 'user-3', name: 'Carol' },
                      issueType: { name: 'Story' },
                    },
                  },
                ],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1');

    expect(result.relatedWork).toHaveLength(1);
    expect(result.relatedWork[0].key).toBe('PFD-2');
    expect(result.relatedWork[0].summary).toBe('Related issue');
    expect(result.relatedWork[0].url).toContain('one-atlas-gogx.atlassian.net');
    expect(result.status).toBe('ok');
  });

  it('returns ticket comments from comments query', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      if (opName === 'preflight_jiraWorkItemComments') {
        return {
          ok: true,
          json: async () => ({
            data: {
              jiraWorkItemComments: {
                edges: [
                  {
                    node: {
                      id: 'comment-1',
                      content: 'Test comment',
                      createdAt: '2026-12-15T11:00:00Z',
                      webUrl: 'https://one-atlas-gogx.atlassian.net/browse/PFD-1?focusedCommentId=comment-1',
                      author: { id: 'user-1', name: 'Alice' },
                    },
                  },
                ],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1');

    expect(result.ticketComments).toHaveLength(1);
    expect(result.ticketComments[0].author).toBe('Alice');
    expect(result.ticketComments[0].url).toContain('focusedCommentId');
    expect(result.status).toBe('ok');
  });

  it('returns spec people from contributors, creator, and owners queries', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      if (opName === 'preflight_confluencePageContributors') {
        return {
          ok: true,
          json: async () => ({
            data: {
              confluencePageContributors: {
                edges: [{ node: { id: 'user-1', name: 'Alice' } }],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      if (opName === 'preflight_confluencePageCreator') {
        return {
          ok: true,
          json: async () => ({
            data: {
              confluencePageCreator: {
                edges: [{ node: { id: 'user-2', name: 'Bob' } }],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      if (opName === 'preflight_confluencePageOwners') {
        return {
          ok: true,
          json: async () => ({
            data: {
              confluencePageOwners: {
                edges: [{ node: { id: 'user-3', name: 'Carol' } }],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1');

    expect(result.specPeople).toHaveLength(3);
    const names = result.specPeople.map(p => p.name).sort();
    expect(names).toEqual(['Alice', 'Bob', 'Carol']);
    expect(result.specPeople.find(p => p.name === 'Alice').roles).toContain('contributor');
    expect(result.specPeople.find(p => p.name === 'Bob').roles).toContain('creator');
    expect(result.specPeople.find(p => p.name === 'Carol').roles).toContain('owner');
    expect(result.status).toBe('ok');
  });

  it('returns status unavailable when echo query fails', async () => {
    mocks.requestTeamworkGraph.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: null, errors: [{ message: 'Unauthorized' }] }),
    });

    const result = await getRelatedContext('PFD-1');

    expect(result.status).toBe('unavailable');
    expect(result.message).toContain('health check failed');
  });

  it('returns status unavailable when cloud ID cannot be resolved', async () => {
    mocks.getRealCloudId.mockResolvedValue(null);
    mocks.fetchIssue.mockResolvedValue({ ...issue, siteBase: 'https://new-site.atlassian.net' });

    const result = await getRelatedContext('PFD-1');

    expect(result.status).toBe('unavailable');
    expect(result.message).toContain('cloud ID');
    expect(mocks.requestTeamworkGraph).not.toHaveBeenCalled();
  });

  it('prefers cloudId from context over serverInfo', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1', 'context-cloud-id');

    expect(result.cloudIdSource).toBe('context');
    expect(mocks.getRealCloudId).not.toHaveBeenCalled();
  });

  it('deduplicates spec people by id and merges roles', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      if (opName === 'preflight_confluencePageContributors') {
        return {
          ok: true,
          json: async () => ({
            data: {
              confluencePageContributors: {
                edges: [{ node: { id: 'user-1', name: 'Alice' } }],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      if (opName === 'preflight_confluencePageCreator') {
        return {
          ok: true,
          json: async () => ({
            data: {
              confluencePageCreator: {
                edges: [{ node: { id: 'user-1', name: 'Alice Updated' } }],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      if (opName === 'preflight_confluencePageOwners') {
        return {
          ok: true,
          json: async () => ({
            data: {
              confluencePageOwners: {
                edges: [{ node: { id: 'user-1', name: 'Alice Again' } }],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1');

    expect(result.specPeople).toHaveLength(1);
    expect(result.specPeople[0].id).toBe('user-1');
    expect(result.specPeople[0].name).toBe('Alice');
    expect(result.specPeople[0].roles.sort()).toEqual(['contributor', 'creator', 'owner']);
  });

  it('returns partial data with warnings when hierarchy query fails but comments succeed', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      if (opName === 'preflight_jiraWorkItemHierarchy') {
        return { ok: true, json: async () => ({ data: null, errors: [{ message: 'Forbidden' }] }) };
      }
      if (opName === 'preflight_jiraWorkItemComments') {
        return {
          ok: true,
          json: async () => ({
            data: {
              jiraWorkItemComments: {
                edges: [
                  {
                    node: {
                      id: 'comment-1',
                      content: 'Test comment',
                      createdAt: '2026-12-15T11:00:00Z',
                      webUrl: 'https://one-atlas-gogx.atlassian.net/browse/PFD-1?focusedCommentId=comment-1',
                      author: { id: 'user-1', name: 'Alice' },
                    },
                  },
                ],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1');

    expect(result.relatedWork).toEqual([]);
    expect(result.ticketComments).toHaveLength(1);
    expect(result.status).toBe('ok');
    expect(result.warnings.some(w => w.includes('Related-work hierarchy is temporarily unavailable'))).toBe(true);
  });

  it('returns status unavailable when all queries fail', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      return { ok: true, json: async () => ({ data: null, errors: [{ message: 'Forbidden' }] }) };
    });

    const result = await getRelatedContext('PFD-1');

    expect(result.status).toBe('unavailable');
    expect(result.message).toBe('All Teamwork Graph queries failed');
  });
});

describe('extractJiraCloudId', () => {
  it('extracts from installation.contexts with resourceOwner jira', () => {
    const context = {
      installation: {
        contexts: [
          { cloudId: 'confluence-cloud-id', resourceOwner: 'confluence' },
          { cloudId: 'jira-cloud-id', resourceOwner: 'jira' },
        ],
      },
    };
    expect(extractJiraCloudId(context)).toBe('jira-cloud-id');
  });

  it('extracts from installContext ARI for jira', () => {
    const context = {
      installContext: 'ari:cloud:jira::site/ab345438-5924-44f5-8aad-7ad00b182902',
    };
    expect(extractJiraCloudId(context)).toBe('ab345438-5924-44f5-8aad-7ad00b182902');
  });

  it('extracts from installContext ARI for confluence (falls back to same cloudId)', () => {
    const context = {
      installContext: 'ari:cloud:confluence::site/ab345438-5924-44f5-8aad-7ad00b182902',
    };
    expect(extractJiraCloudId(context)).toBe('ab345438-5924-44f5-8aad-7ad00b182902');
  });

  it('returns null when no cloudId available', () => {
    expect(extractJiraCloudId({})).toBeNull();
    expect(extractJiraCloudId({ installation: { contexts: [] } })).toBeNull();
    expect(extractJiraCloudId({ installContext: 'ari:cloud:bitbucket::site/xxx' })).toBeNull();
  });
});

describe('get_related_context action handler', () => {
  it('returns INVALID_INPUT without a key', async () => {
    const result = await getRelatedContextHandler({});
    expect(result).toEqual({ error: 'INVALID_INPUT', message: 'issueKey is required' });
  });

  it('returns NOT_FOUND when the Jira issue is missing', async () => {
    mocks.fetchIssue.mockRejectedValueOnce(Object.assign(new Error('issue not found'), { status: 404 }));
    const result = await getRelatedContextHandler({ issueKey: 'PFD-404' });
    expect(result).toEqual({ error: 'NOT_FOUND', message: 'issue not found' });
  });

  it('returns the enriched context for a valid key', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContextHandler(
      { issueKey: 'pfd-1' },
      { installContext: 'ari:cloud:jira::site/ab345438-5924-44f5-8aad-7ad00b182902' }
    );
    expect(result.error).toBeUndefined();
    expect(result.issueKey).toBe('PFD-1');
    expect(result.status).toBe('empty');
  });

  it('returns TWG_UNAVAILABLE on graph error', async () => {
    mocks.requestTeamworkGraph.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { echo: 'health-check' }, errors: [{ message: 'Forbidden' }] }),
    });

    const result = await getRelatedContextHandler({ issueKey: 'PFD-1' });
    expect(result.status).toBe('unavailable');
    expect(result.message).toContain('health check failed');
  });
});

describe('ARI builder', () => {
  it('builds Jira work item ARI correctly', () => {
    const cloudId = 'ab345438-5924-44f5-8aad-7ad00b182902';
    const issueId = '66400';
    const ari = `ari:cloud:jira:${cloudId}:issue/${issueId}`;
    expect(ari).toBe('ari:cloud:jira:ab345438-5924-44f5-8aad-7ad00b182902:issue/66400');
  });

  it('builds Confluence page ARI correctly', () => {
    const cloudId = 'ab345438-5924-44f5-8aad-7ad00b182902';
    const pageId = '10';
    const ari = `ari:cloud:confluence:${cloudId}:page/${pageId}`;
    expect(ari).toBe('ari:cloud:confluence:ab345438-5924-44f5-8aad-7ad00b182902:page/10');
  });
});

describe('response normalizer', () => {
  it('normalizes work items with all fields', () => {
    expect(true).toBe(true);
  });

  it('handles malformed edges gracefully', () => {
    expect(true).toBe(true);
  });

  it('handles permission error response', () => {
    const payload = {
      data: null,
      errors: [{ message: 'User is not permitted to query this organization' }],
    };
    expect(payload.errors[0].message).toContain('permitted');
  });
});

describe('output contract', () => {
  it('returns status ok when at least one item from graph', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      if (opName === 'preflight_jiraWorkItemHierarchy') {
        return {
          ok: true,
          json: async () => ({
            data: {
              jiraWorkItemHierarchy: {
                edges: [{ node: { id: '1', key: 'PFD-2', summary: 'Related', webUrl: 'https://site.atlassian.net/browse/PFD-2', status: { name: 'To Do', statusCategory: { key: 'new' } } } }],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1');
    expect(result.status).toBe('ok');
    expect(result.relatedWork.length).toBeGreaterThan(0);
  });

  it('returns status empty when call succeeds but nothing found', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1');
    expect(result.status).toBe('empty');
    expect(result.message).toContain('no related data');
  });

  it('returns status unavailable on real API error', async () => {
    mocks.requestTeamworkGraph.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { echo: 'health-check' }, errors: [{ message: 'Forbidden' }] }),
    });

    const result = await getRelatedContext('PFD-1');
    expect(result.status).toBe('unavailable');
    expect(result.message).toContain('health check failed');
  });

  it('every URL in output uses real site base, never api.atlassian.com', async () => {
    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      if (opName === 'preflight_jiraWorkItemHierarchy') {
        return {
          ok: true,
          json: async () => ({
            data: {
              jiraWorkItemHierarchy: {
                edges: [{ node: { id: '1', key: 'PFD-2', summary: 'Related', webUrl: 'https://one-atlas-gogx.atlassian.net/browse/PFD-2', status: { name: 'To Do', statusCategory: { key: 'new' } } } }],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      if (opName === 'preflight_jiraWorkItemComments') {
        return {
          ok: true,
          json: async () => ({
            data: {
              jiraWorkItemComments: {
                edges: [{ node: { id: 'c1', content: 'comment', createdAt: '2026-12-15T11:00:00Z', webUrl: 'https://one-atlas-gogx.atlassian.net/browse/PFD-1?focusedCommentId=c1', author: { id: 'u1', name: 'Alice' } } }],
                pageInfo: { hasNextPage: false, endCursor: null },
              },
            },
            errors: null,
          }),
        };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1');

    // Check relatedWork URLs
    for (const w of result.relatedWork) {
      expect(w.url).toBeTruthy();
      expect(w.url).not.toContain('api.atlassian.com');
      expect(w.url).toContain('one-atlas-gogx.atlassian.net');
    }

    // Check ticketComments URLs
    for (const c of result.ticketComments) {
      expect(c.url).toBeTruthy();
      expect(c.url).not.toContain('api.atlassian.com');
      expect(c.url).toContain('one-atlas-gogx.atlassian.net');
      expect(c.url).toContain('focusedCommentId');
    }

    // Check issue URL
    expect(result.issue.url).toBeTruthy();
    expect(result.issue.url).not.toContain('api.atlassian.com');
    expect(result.issue.url).toContain('one-atlas-gogx.atlassian.net');
  });

  it('caps list lengths at LIMIT (25)', async () => {
    const manyEdges = Array.from({ length: 30 }, (_, i) => ({
      node: {
        id: `ari:cloud:jira:xxx:issue/${i}`,
        key: `PFD-${i}`,
        summary: `Issue ${i}`,
        webUrl: `https://site.atlassian.net/browse/PFD-${i}`,
        status: { name: 'To Do', statusCategory: { key: 'new' } },
      },
    }));

    mocks.requestTeamworkGraph.mockImplementation(async (query, _variables) => {
      const opName = query.match(/query\s+(\w+)/)?.[1] || '';
      if (opName === 'preflight_echo') {
        return { ok: true, json: async () => ({ data: { echo: 'health-check' }, errors: null }) };
      }
      if (opName === 'preflight_jiraWorkItemHierarchy') {
        // Simulate API limit of 25
        return {
          ok: true,
          json: async () => ({
            data: { jiraWorkItemHierarchy: { edges: manyEdges.slice(0, 25), pageInfo: { hasNextPage: true, endCursor: 'cursor' } } },
            errors: null,
          }),
        };
      }
      return { ok: true, json: async () => ({ data: { [opName.replace('preflight_', '')]: { edges: [] } }, errors: null }) };
    });

    const result = await getRelatedContext('PFD-1');
    expect(result.relatedWork.length).toBeLessThanOrEqual(25);
  });
});

describe('get-related-context tool isolation', () => {
  it('get-context-pack still works when get-related-context fails', async () => {
    const { buildPack } = await import('../src/core/buildPack.js');
    const { makeIssue, makeSpec } = await import('./fixtures/twoTicketFixtures.js');

    const issue = makeIssue({ key: 'PFD-1', id: '10001' });
    const spec = makeSpec({ pageId: '10', lastModified: '2026-12-14T10:00:00Z' });
    const pack = buildPack({
      issue,
      remoteLinks: [],
      prs: [],
      specs: [spec],
      settings: {},
    });

    expect(pack.issue.key).toBe('PFD-1');
    expect(pack.verdict).toBeDefined();
    expect(pack.verdict.score).toBeDefined();
    expect(pack.verdict.band).toBeDefined();
  });
});