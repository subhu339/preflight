/**
 * Jira REST API adapter.
 *
 * Auth policy: calls prefer Forge's asUser() (runs as the invoking user, so
 * tool output respects that user's permissions) and fall back to asApp()
 * when asUser() has no credentials — which happens for rovo:mcp tools invoked
 * from external MCP clients, where asUser() returns "Authentication Required"
 * until the user has an app consent entry under Connected apps (known Forge
 * issue). App scopes in manifest.yml cover all read paths used here.
 * Shapes are normalised to the internal ContextPack format.
 *
 * URL policy: the site host is extracted from data.self on every response.
 * Never hardcode a host.
 *
 * Error policy: every non-2xx logs method + URL + status + body.
 */
import api, { route } from '@forge/api';
import { adfToText, htmlToText } from '../core/adf.js';

// ─── helpers ─────────────────────────────────────────────────────────────────

/** Extract the base URL (scheme + host) from a Jira API self link. */
export function siteBaseFromSelf(self) {
  if (!self) return 'https://your-site.atlassian.net';
  try {
    const u = new URL(self);
    return `${u.protocol}//${u.host}`;
  } catch (_) {
    return 'https://your-site.atlassian.net';
  }
}

async function checkResponse(res, label) {
  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch (_) { body = '<unreadable>'; }
    console.error(`[Preflight] ${label} failed: ${res.status} ${res.statusText}`);
    console.error(`[Preflight] ${label} body: ${body.slice(0, 500)}`);
    const err = Object.assign(new Error(`${label}: HTTP ${res.status}`), { status: res.status, body });
    throw err;
  }
  return res;
}

/**
 * requestJira wrapper: asUser() first, asApp() fallback.
 *
 * External MCP invocations of rovo:mcp tools can lack user credentials, in
 * which case asUser() throws or the API answers 401 "Authentication Required".
 * asApp() authenticates with the app's own scopes, which cover every read
 * path in this adapter.
 */
async function requestJira(routeObj, init) {
  try {
    const res = await api.asUser().requestJira(routeObj, init);
    if (res.status !== 401) return res;
    console.error('[Preflight] requestJira: asUser() returned 401 — retrying as asApp()');
  } catch (err) {
    console.error(`[Preflight] requestJira: asUser() threw (${err.message}) — retrying as asApp()`);
  }
  return api.asApp().requestJira(routeObj, init);
}

// ─── fetchIssue ───────────────────────────────────────────────────────────────

export async function fetchIssue(issueKey) {
  const fields = [
    'summary', 'description', 'status', 'assignee', 'priority',
    'labels', 'issuetype', 'subtasks', 'parent', 'comment', 'issuelinks', 'created', 'updated',
  ].join(',');

  const res = await requestJira(
    route`/rest/api/3/issue/${issueKey}?expand=changelog,names&fields=${fields}`,
  );
  await checkResponse(res, `fetchIssue(${issueKey})`);

  const data = await res.json();
  const siteBase = siteBaseFromSelf(data.self);
  const fields_ = data.fields || {};
  const status = fields_.status || {};
  const statusCategory = (status.statusCategory && status.statusCategory.key) || 'new';

  const rawDescription = fields_.description;
  const descriptionText = rawDescription
    ? (typeof rawDescription === 'object' ? adfToText(rawDescription) : htmlToText(String(rawDescription)))
    : '';

  const comments = ((fields_.comment && fields_.comment.comments) || []).map(c => ({
    id: c.id,
    author: c.author?.displayName || 'Unknown',
    date: c.created || '',
    text: c.body
      ? (typeof c.body === 'object' ? adfToText(c.body) : String(c.body))
      : '',
    url: `${siteBase}/browse/${issueKey}?focusedCommentId=${c.id}`,
  }));

  const changelog = ((data.changelog && data.changelog.histories) || []).map(h => ({
    created: h.created || '',
    items: (h.items || []).map(item => ({
      field: item.field,
      fromString: item.fromString || '',
      toString: item.toString || '',
    })),
  }));

  return {
    id: data.id || '',
    key: issueKey,
    summary: fields_.summary || '',
    descriptionText,
    status: status.name || '',
    statusCategory,
    assignee: fields_.assignee ? fields_.assignee.displayName : null,
    priority: (fields_.priority && fields_.priority.name) || 'Medium',
    labels: fields_.labels || [],
    issueType: (fields_.issuetype && fields_.issuetype.name) || 'Task',
    url: `${siteBase}/browse/${issueKey}`,
    self: data.self || '',
    siteBase,
    created: fields_.created || '',
    updated: fields_.updated || '',
    comments,
    changelog,
    issuelinks: fields_.issuelinks || [],
  };
}

// ─── fetchRemoteLinks ─────────────────────────────────────────────────────────

export async function fetchRemoteLinks(issueKey) {
  const res = await requestJira(
    route`/rest/api/3/issue/${issueKey}/remotelink`,
  );
  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch (_) { body = '<unreadable>'; }
    console.error(`[Preflight] fetchRemoteLinks(${issueKey}) failed: ${res.status} — ${body.slice(0, 300)}`);
    return [];
  }
  const data = await res.json();
  if (!Array.isArray(data)) return [];
  return data.map(link => ({
    url: (link.object && link.object.url) || '',
    title: (link.object && link.object.title) || '',
    type: (link.relationship) || 'links to',
    id: link.id,
  })).filter(l => l.url);
}

// ─── fetchPullRequests ────────────────────────────────────────────────────────

export async function fetchPullRequests(issueId, issueKey) {
  if (!issueId) {
    console.error(`[Preflight] fetchPullRequests(${issueKey}): no issueId supplied, skipping`);
    return [];
  }
  try {
    const res = await requestJira(
      route`/rest/dev-status/1.0/issue/detail?issueId=${issueId}&dataType=pullrequest&applicationType=github`,
    );
    if (!res.ok) {
      let body = '';
      try { body = await res.text(); } catch (_) { body = '<unreadable>'; }
      console.error(`[Preflight] fetchPullRequests(${issueKey}) returned ${res.status} — dev-status not available. Body: ${body.slice(0, 200)}`);
      return [];
    }
    const data = await res.json();
    const details = (data.detail && data.detail[0] && data.detail[0].pullRequests) || [];
    return details.map(pr => ({
      url: pr.url || '',
      title: pr.name || pr.title || '',
      status: pr.status || '',
      branchName: (pr.source && pr.source.branch && pr.source.branch.name) || '',
    }));
  } catch (err) {
    console.error(`[Preflight] fetchPullRequests(${issueKey}) threw: ${err.message}`);
    return [];
  }
}

// ─── searchIssues ─────────────────────────────────────────────────────────────

export async function searchIssues(jql, fields = ['summary', 'status', 'assignee', 'priority', 'description'], maxResults = 50) {
  const res = await requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jql, fields, maxResults }),
  });
  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch (_) { body = '<unreadable>'; }
    console.error(`[Preflight] searchIssues JQL="${jql.slice(0, 80)}" failed: ${res.status} — ${body.slice(0, 300)}`);
    throw Object.assign(new Error(`Jira search failed: ${res.status}`), { status: res.status, body });
  }
  const data = await res.json();
  return (data.issues || []).map(issue => ({
    id: issue.id,
    key: issue.key,
    summary: (issue.fields && issue.fields.summary) || '',
    status: (issue.fields && issue.fields.status && issue.fields.status.name) || '',
    statusCategory: (issue.fields && issue.fields.status && issue.fields.status.statusCategory && issue.fields.status.statusCategory.key) || 'new',
    assignee: (issue.fields && issue.fields.assignee && issue.fields.assignee.displayName) || null,
    priority: (issue.fields && issue.fields.priority && issue.fields.priority.name) || 'Medium',
    descriptionText: issue.fields && issue.fields.description
      ? (typeof issue.fields.description === 'object'
        ? adfToText(issue.fields.description)
        : htmlToText(String(issue.fields.description)))
      : '',
  }));
}

// ─── fetchBlockers ────────────────────────────────────────────────────────────

export async function fetchBlockers(issueKey, maxDepth = 2, _currentDepth = 0) {
  const res = await requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=issuelinks,summary,status`,
  );
  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch (_) { body = '<unreadable>'; }
    console.error(`[Preflight] fetchBlockers(${issueKey}) failed: ${res.status} — ${body.slice(0, 300)}`);
    return [];
  }
  const data = await res.json();
  const siteBase = siteBaseFromSelf(data.self);
  const links = (data.fields && data.fields.issuelinks) || [];

  const blockers = [];
  for (const link of links) {
    const type = (link.type && link.type.name) || '';
    if (/block/i.test(type) && link.inwardIssue) {
      const b = link.inwardIssue;
      const statusCategory = (b.fields && b.fields.status && b.fields.status.statusCategory && b.fields.status.statusCategory.key) || 'new';
      const resolved = statusCategory === 'done';
      const blocker = {
        key: b.key,
        summary: (b.fields && b.fields.summary) || '',
        status: (b.fields && b.fields.status && b.fields.status.name) || '',
        statusCategory,
        resolved,
        url: `${siteBase}/browse/${b.key}`,
        depth: _currentDepth + 1,
        children: [],
      };
      if (!resolved && _currentDepth + 1 < maxDepth) {
        blocker.children = await fetchBlockers(b.key, maxDepth, _currentDepth + 1);
      }
      blockers.push(blocker);
    }
  }
  return blockers;
}
