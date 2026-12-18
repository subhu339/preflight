/**
 * Teamwork Graph adapter.
 *
 * Uses curated queries via api.asUser().requestTeamworkGraph().
 * All queries run as the current user and respect their permissions.
 * Scopes required (declared in manifest.yml):
 *   - read:graph:issue:jira       (JiraWorkItem)
 *   - read:graph:issue-comment:jira (JiraWorkItemComment)
 *   - read:graph:issue-status:jira  (JiraWorkItemStatus, if used)
 *   - read:graph:project:jira       (JiraSpace, intermediate in traversal)
 *   - read:graph:user:atlassian     (AtlassianUser, start of traversal)
 *   - read:graph:page:confluence    (ConfluencePage)
 *   - read:graph:comment:confluence (ConfluenceComment)
 *   - read:graph:space:confluence   (ConfluenceSpace, intermediate for page)
 *
 * Cloud ID resolution order:
 *   (a) context.installation.contexts[] find resourceOwner === 'jira'
 *   (b) parse context.installContext ARI: ari:cloud:jira::site/<cloudId>
 *   (c) /rest/api/3/serverInfo baseUrl + cloudId (last resort)
 *
 * Never hardcodes a site or cloud ID. Never uses api.atlassian.com.
 *
 * Auth note: requestTeamworkGraph ONLY exists on api.asUser() — there is NO
 * asApp() fallback. In the Rovo/MCP path, external MCP clients often lack
 * an app consent entry for the calling user, causing asUser() to fail with
 * "Authentication Required". In that case, Jira/Confluence REST calls fall
 * back to asApp() but TWG queries fail and return status: "unavailable".
 * For TWG data to appear, the end user must have granted consent (visible
 * in Atlassian Administration → Apps → Sites → Connected apps → Preflight → Tools).
 */
import api from '@forge/api';
import { fetchIssue, fetchRemoteLinks, getRealCloudId } from './jira.js';
import { findSpecsForIssue } from './confluence.js';

const LIMIT = 25;

// Curated query operation names must follow: preflight_<operation>
const QUERIES = {
  // jiraWorkItemHierarchy curated query
  // Arguments: id (workItemAri), kinds: [JiraWorkItemHierarchyKind!]
  // Returns: JiraWorkItemHierarchyConnection { edges: [JiraWorkItemHierarchyEdge], pageInfo }
  // JiraWorkItemHierarchyEdge.node is JiraWorkItem
  hierarchy: `
    query preflight_jiraWorkItemHierarchy($workItemAri: ID!) {
      jiraWorkItemHierarchy(id: $workItemAri, kinds: [PARENT, CHILD, BLOCKS, BLOCKED_BY, LINKED], first: ${LIMIT}) {
        edges {
          node {
            __typename
            ... on JiraWorkItem {
              id
              key
              summary
              webUrl
              status {
                name
                statusCategory {
                  key
                }
              }
              assignee {
                id
                name
              }
              reporter {
                id
                name
              }
              issueType {
                name
              }
            }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  `,
  // jiraWorkItemComments curated query
  // Arguments: id (workItemAri), since: String! = "P30D"
  // Returns: JiraWorkItemCommentsConnection { edges: [JiraWorkItemCommentsEdge], pageInfo }
  // JiraWorkItemCommentsEdge.node is JiraWorkItemComment
  comments: `
    query preflight_jiraWorkItemComments($workItemAri: ID!) {
      jiraWorkItemComments(id: $workItemAri, since: "P30D", first: ${LIMIT}) {
        edges {
          node {
            __typename
            ... on JiraWorkItemComment {
              id
              content
              createdAt
              webUrl
              author {
                id
                name
              }
            }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  `,
  // confluencePageContributors curated query
  // Arguments: id (pageAri)
  // Returns: ConfluencePageContributorsConnection { edges: [ConfluencePageContributorsEdge], pageInfo }
  // ConfluencePageContributorsEdge.node is AtlassianUser
  contributors: `
    query preflight_confluencePageContributors($pageAri: ID!) {
      confluencePageContributors(id: $pageAri, first: ${LIMIT}) {
        edges {
          node {
            __typename
            ... on AtlassianUser {
              id
              name
            }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  `,
  // confluencePageCreator curated query
  // Arguments: id (pageAri)
  // Returns: ConfluencePageCreatorConnection { edges: [ConfluencePageCreatorEdge], pageInfo }
  // ConfluencePageCreatorEdge.node is AtlassianUser
  creator: `
    query preflight_confluencePageCreator($pageAri: ID!) {
      confluencePageCreator(id: $pageAri, first: ${LIMIT}) {
        edges {
          node {
            __typename
            ... on AtlassianUser {
              id
              name
            }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  `,
  // confluencePageOwners curated query
  // Arguments: id (pageAri)
  // Returns: ConfluencePageOwnersConnection { edges: [ConfluencePageOwnersEdge], pageInfo }
  // ConfluencePageOwnersEdge.node is AtlassianUser
  owners: `
    query preflight_confluencePageOwners($pageAri: ID!) {
      confluencePageOwners(id: $pageAri, first: ${LIMIT}) {
        edges {
          node {
            __typename
            ... on AtlassianUser {
              id
              name
            }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  `,
  // Health check echo query
  echo: `
    query preflight_echo {
      echo(myString: "health-check")
    }
  `,
};

export async function getRelatedContext(issueKey, cloudId) {
  const key = issueKey.trim().toUpperCase();
  const issue = await fetchIssue(key);
  const remoteLinks = await fetchRemoteLinks(key).catch(() => []);
  const specs = await findSpecsForIssue(remoteLinks, issue.descriptionText, key).catch(() => []);
  const spec = specs[0] || null;

  const result = {
    issueKey: key,
    issue: {
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      statusCategory: issue.statusCategory,
      url: issue.url,
    },
    specs: specs.map(toSpec),
    spec: spec ? toSpec(spec) : null,
    relatedWork: [],
    ticketComments: [],
    specPeople: [],
    source: 'teamwork-graph-preview',
    warnings: [],
    cloudIdSource: cloudId ? 'context' : 'serverInfo',
    status: 'unavailable',
    message: null,
  };

  try {
    // Use the provided cloudId (from Forge invocation context) or fetch it from serverInfo
    const jiraCloudId = cloudId || await getRealCloudId();
    if (!jiraCloudId) {
      throw new Error('could not determine Jira cloud ID from Forge context or serverInfo');
    }

    // Build work item ARI: ari:cloud:jira:{cloudId}:issue/{issueId}
    const workItemAri = `ari:cloud:jira:${jiraCloudId}:issue/${issue.id}`;

    // Health check first
    await runEchoQuery();

    // Execute each sub-query independently with fault tolerance
    const hierarchyPromise = runQuery(
      QUERIES.hierarchy,
      { workItemAri },
      'jiraWorkItemHierarchy',
      'preflight_jiraWorkItemHierarchy'
    ).then(
      edges => ({ type: 'hierarchy', edges, error: null }),
      err => ({ type: 'hierarchy', edges: [], error: err.message })
    );

    const commentsPromise = runQuery(
      QUERIES.comments,
      { workItemAri },
      'jiraWorkItemComments',
      'preflight_jiraWorkItemComments'
    ).then(
      edges => ({ type: 'comments', edges, error: null }),
      err => ({ type: 'comments', edges: [], error: err.message })
    );

    const [hierarchyResult, commentsResult] = await Promise.all([hierarchyPromise, commentsPromise]);

    // Process hierarchy results
    if (hierarchyResult.error) {
      // Check for Preview limitation: "In evaluation not implemented yet" / cypherQueryV2
      const isPreviewLimitation = hierarchyResult.error.includes('In evaluation not implemented yet') ||
                                  hierarchyResult.error.includes('cypherQueryV2');
      if (isPreviewLimitation) {
        console.log('[Preflight] Hierarchy query unavailable in Preview:', hierarchyResult.error);
        result.warnings.push('Related-work hierarchy is not yet available in the Teamwork Graph Preview for this site.');
      } else {
        console.error('[Preflight] Hierarchy query failed:', hierarchyResult.error);
        result.warnings.push('Related-work hierarchy is temporarily unavailable in Teamwork Graph Preview.');
      }
    } else {
      result.relatedWork = normalizeWorkItems(hierarchyResult.edges);
    }

    // Process comments results
    if (commentsResult.error) {
      // Check for Preview limitation / permission issues
      const isPreviewLimitation = commentsResult.error.includes('In evaluation not implemented yet') ||
                                  commentsResult.error.includes('cypherQueryV2') ||
                                  commentsResult.error.includes('Permission checks are temporarily unavailable') ||
                                  commentsResult.error.includes('403') ||
                                  commentsResult.error.includes('Forbidden');
      if (isPreviewLimitation) {
        console.log('[Preflight] Comments query unavailable in Preview:', commentsResult.error);
        result.warnings.push('Comments are temporarily unavailable in Teamwork Graph Preview.');
      } else {
        console.error('[Preflight] Comments query failed:', commentsResult.error);
        result.warnings.push('Comments are temporarily unavailable in Teamwork Graph Preview.');
      }
    } else {
      result.ticketComments = normalizeComments(commentsResult.edges);
    }

    // Spec people queries (only if we have a spec with pageId)
    let contributorsResult = { type: 'contributors', edges: [], error: null };
    let creatorResult = { type: 'creator', edges: [], error: null };
    let ownersResult = { type: 'owners', edges: [], error: null };

    if (spec && spec.pageId) {
      const specCloudId = jiraCloudId;
      const pageAri = `ari:cloud:confluence:${specCloudId}:page/${spec.pageId}`;

      const [cResult, crResult, oResult] = await Promise.all([
        runQuery(QUERIES.contributors, { pageAri }, 'confluencePageContributors', 'preflight_confluencePageContributors')
          .then(edges => ({ type: 'contributors', edges, error: null }), err => ({ type: 'contributors', edges: [], error: err.message })),
        runQuery(QUERIES.creator, { pageAri }, 'confluencePageCreator', 'preflight_confluencePageCreator')
          .then(edges => ({ type: 'creator', edges, error: null }), err => ({ type: 'creator', edges: [], error: err.message })),
        runQuery(QUERIES.owners, { pageAri }, 'confluencePageOwners', 'preflight_confluencePageOwners')
          .then(edges => ({ type: 'owners', edges, error: null }), err => ({ type: 'owners', edges: [], error: err.message })),
      ]);

      contributorsResult = cResult;
      creatorResult = crResult;
      ownersResult = oResult;

      // Sanitize contributors warning
      if (contributorsResult.error) {
        const isPreviewLimitation = contributorsResult.error.includes('In evaluation not implemented yet') ||
                                    contributorsResult.error.includes('cypherQueryV2') ||
                                    contributorsResult.error.includes('Permission checks are temporarily unavailable') ||
                                    contributorsResult.error.includes('403') ||
                                    contributorsResult.error.includes('Forbidden');
        if (isPreviewLimitation) {
          console.log('[Preflight] Contributors query unavailable in Preview:', contributorsResult.error);
          result.warnings.push('Spec contributor details are temporarily unavailable in Teamwork Graph Preview.');
        } else {
          console.error('[Preflight] Contributors query failed:', contributorsResult.error);
          result.warnings.push('Spec contributor details are temporarily unavailable in Teamwork Graph Preview.');
        }
      }

      // Sanitize creator warning
      if (creatorResult.error) {
        const isPreviewLimitation = creatorResult.error.includes('In evaluation not implemented yet') ||
                                    creatorResult.error.includes('cypherQueryV2') ||
                                    creatorResult.error.includes('Permission checks are temporarily unavailable') ||
                                    creatorResult.error.includes('403') ||
                                    creatorResult.error.includes('Forbidden');
        if (isPreviewLimitation) {
          console.log('[Preflight] Creator query unavailable in Preview:', creatorResult.error);
          result.warnings.push('Spec author details are temporarily unavailable in Teamwork Graph Preview.');
        } else {
          console.error('[Preflight] Creator query failed:', creatorResult.error);
          result.warnings.push('Spec author details are temporarily unavailable in Teamwork Graph Preview.');
        }
      }

      // Sanitize owners warning
      if (ownersResult.error) {
        const isPreviewLimitation = ownersResult.error.includes('In evaluation not implemented yet') ||
                                    ownersResult.error.includes('cypherQueryV2') ||
                                    ownersResult.error.includes('Permission checks are temporarily unavailable') ||
                                    ownersResult.error.includes('403') ||
                                    ownersResult.error.includes('Forbidden');
        if (isPreviewLimitation) {
          console.log('[Preflight] Owners query unavailable in Preview:', ownersResult.error);
          result.warnings.push('Spec owner details are temporarily unavailable in Teamwork Graph Preview.');
        } else {
          console.error('[Preflight] Owners query failed:', ownersResult.error);
          result.warnings.push('Spec owner details are temporarily unavailable in Teamwork Graph Preview.');
        }
      }

      result.specPeople = normalizePeople([
        ...contributorsResult.edges.map(edge => ({ ...(edge.node || {}), role: 'contributor' })),
        ...creatorResult.edges.map(edge => ({ ...(edge.node || {}), role: 'creator' })),
        ...ownersResult.edges.map(edge => ({ ...(edge.node || {}), role: 'owner' })),
      ]);
    }

    // Determine status based on results
    const hasGraphData = result.relatedWork.length > 0
      || result.ticketComments.length > 0
      || result.specPeople.length > 0;

    const allQueriesFailed = hierarchyResult.error && commentsResult.error
      && (!spec || !spec.pageId || (contributorsResult.error && creatorResult.error && ownersResult.error));

    if (allQueriesFailed) {
      result.status = 'unavailable';
      result.message = 'All Teamwork Graph queries failed';
    } else if (hasGraphData) {
      result.status = 'ok';
      result.message = null;
    } else {
      result.status = 'empty';
      result.message = 'Teamwork Graph returned no related data for this ticket.';
    }
  } catch (err) {
    result.status = 'unavailable';
    result.message = err.message;
    result.warnings.push(`Teamwork Graph query failed: ${err.message}`);
  }

  return result;
}

async function runEchoQuery() {
  try {
    const response = await api.asUser().requestTeamworkGraph(QUERIES.echo);
    const data = await response.json();
    if (data.errors?.length) {
      throw new Error(data.errors.map(e => e.message).join('; '));
    }
    if (!data.data?.echo) {
      throw new Error('Echo query returned unexpected response');
    }
  } catch (err) {
    throw new Error(`Teamwork Graph health check failed: ${err.message}`);
  }
}

async function runQuery(query, variables, field, operationName) {
  const response = await api.asUser().requestTeamworkGraph(query, variables, operationName);
  const payload = await response.json();

  if (payload.errors?.length) {
    throw new Error(payload.errors.map(e => e.message).join('; '));
  }

  const connection = payload && payload.data && payload.data[field];
  if (!connection || !Array.isArray(connection.edges)) {
    throw new Error(`Teamwork Graph response missing ${field}`);
  }
  return connection.edges;
}

function normalizeWorkItems(edges) {
  const seen = new Set();
  const items = [];

  for (const edge of edges) {
    const node = edge && edge.node;
    if (!node || !node.id || seen.has(node.id)) continue;
    seen.add(node.id);

    const status = node.status || {};
    const statusCategory = status.statusCategory || {};

    items.push({
      id: node.id,
      key: node.key,
      summary: node.summary || '',
      url: node.webUrl || '',
      status: status.name || '',
      statusCategory: statusCategory.key || '',
      assignee: (node.assignee && node.assignee.name) || null,
      reporter: (node.reporter && node.reporter.name) || null,
      issueType: (node.issueType && node.issueType.name) || null,
    });
  }

  return items;
}

function normalizeComments(edges) {
  const seen = new Set();
  const comments = [];

  for (const edge of edges) {
    const comment = edge && edge.node;
    if (!comment || !comment.id || seen.has(comment.id)) continue;
    seen.add(comment.id);

    comments.push({
      id: comment.id,
      author: (comment.author && comment.author.name) || 'Unknown',
      authorId: (comment.author && comment.author.id) || null,
      createdAt: comment.createdAt || '',
      content: comment.content || '',
      url: comment.webUrl || '',
    });
  }

  return comments;
}

function normalizePeople(people) {
  const byId = new Map();

  for (const person of people) {
    if (!person || !person.id) continue;
    const existing = byId.get(person.id) || { id: person.id, name: person.name || 'Unknown', roles: [] };
    if (person.name && existing.name === 'Unknown') existing.name = person.name;
    if (person.role && !existing.roles.includes(person.role)) existing.roles.push(person.role);
    byId.set(person.id, existing);
  }

  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function toSpec(spec) {
  return {
    title: spec.title || '',
    url: spec.url || '',
    pageId: spec.pageId || '',
    lastModified: spec.lastModified || '',
  };
}