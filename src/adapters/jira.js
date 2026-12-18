/**
 * Jira REST API adapter.
 *
 * Auth policy: calls prefer Forge's asUser() (runs as the invoking user, so
 * tool output respects that user's permissions) and fall back to asApp()
 * when asUser() returns 401 — which happens for rovo:mcp tools invoked
 * from external MCP clients where the user lacks an app consent entry under
 * Connected apps (known Forge issue). App scopes in manifest.yml cover all
 * read paths used here.
 * Shapes are normalised to the internal ContextPack format.
 *
 * URL policy: the site host is fetched from /rest/api/3/serverInfo (baseUrl)
 * on first use and cached. Never hardcode a host and never derive it from
 * an API gateway address (e.g. api.atlassian.com).
 *
 * Error policy: every non-2xx logs method + URL + status + body.
 */
import api, { route } from '@forge/api';
import { adfToText, htmlToText } from '../core/adf.js';

const SITE_INFO_CACHE = new Map();

/**
 * Fetch the real site info from /rest/api/3/serverInfo.
 * Returns { baseUrl, cloudId } (e.g. baseUrl="https://one-atlas-gogx.atlassian.net", cloudId="abc123").
 * Caches the result for the lifetime of the invocation.
 */
async function getSiteInfo() {
  if (SITE_INFO_CACHE.has('info')) {
    return SITE_INFO_CACHE.get('info');
  }
  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`);
    if (res.ok) {
      const data = await res.json();
      if (data.baseUrl) {
        const info = {
          baseUrl: data.baseUrl.replace(/\/+$/, ''),
          cloudId: data.cloudId || null,
        };
        SITE_INFO_CACHE.set('info', info);
        return info;
      }
    }
  } catch (err) {
    console.error('[Preflight] getSiteInfo failed:', err.message);
  }
  return { baseUrl: null, cloudId: null };
}

/**
 * Get the cached real site base URL, or fetch it if not yet cached.
 */
export async function getRealSiteBase() {
  const info = await getSiteInfo();
  return info.baseUrl;
}

/**
 * Get the cached cloudId, or fetch it if not yet cached.
 */
export async function getRealCloudId() {
  const info = await getSiteInfo();
  return info.cloudId;
}

/**
 * Build a browse URL for an issue from the real site base.
 */
export async function buildIssueUrl(issueKey) {
  const base = await getRealSiteBase();
  return base ? `${base}/browse/${issueKey}` : '';
}

/**
 * Build a browse URL for a comment from the real site base.
 */
export async function buildCommentUrl(issueKey, commentId) {
  const base = await getRealSiteBase();
  return base ? `${base}/browse/${issueKey}?focusedCommentId=${commentId}` : '';
}

/**
 * Build a browse URL for a blocker from the real site base.
 */
export async function buildBlockerUrl(blockerKey) {
  const base = await getRealSiteBase();
  return base ? `${base}/browse/${blockerKey}` : '';
}

/** Extract the base URL (scheme + host) from a Jira API self link. Kept for backward compatibility. */
export function siteBaseFromSelf(self) {
  if (!self) return null;
  try {
    const u = new URL(self);
    if (!u.protocol || !u.host) return null;
    return `${u.protocol}//${u.host}`;
  } catch (_) {
    return null;
  }
}

/** Build a browse URL from an issue self link (synchronous, for tests). */
export function issueUrlFromSelf(self, issueKey) {
  const base = siteBaseFromSelf(self);
  return base ? `${base}/browse/${issueKey}` : '';
}

/** Normalise one /search/jql result, deriving a real browse URL when possible (synchronous, for tests). */
export function mapSearchIssue(issue, fallbackBase = '') {
  const base = siteBaseFromSelf(issue.self) || fallbackBase || '';
  const fields = issue.fields || {};
  return {
    id: issue.id,
    key: issue.key,
    summary: fields.summary || '',
    status: (fields.status && fields.status.name) || '',
    statusCategory: (fields.status && fields.status.statusCategory && fields.status.statusCategory.key) || 'new',
    assignee: (fields.assignee && fields.assignee.displayName) || null,
    priority: (fields.priority && fields.priority.name) || 'Medium',
    descriptionText: fields.description
      ? (typeof fields.description === 'object'
        ? adfToText(fields.description)
        : htmlToText(String(fields.description)))
      : '',
    self: issue.self || '',
    siteBase: base,
    url: base ? `${base}/browse/${issue.key}` : '',
  };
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

async function readErrorBody(res) {
  try { return await res.text(); } catch (_) { return '<unreadable>'; }
}

function httpError(status, message) {
  return { status, message };
}

/**
 * requestJira wrapper: asUser() first, asApp() fallback.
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

// ── fetchIssue ────────────────────────────────────────────────────────────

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
  const siteBase = await getRealSiteBase();
  const fields_ = data.fields || {};
  const status = fields_.status || {};
  const statusCategory = (status.statusCategory && status.statusCategory.key) || 'new';

  const rawDescription = fields_.description;
  const descriptionText = rawDescription
    ? (typeof rawDescription === 'object' ? adfToText(rawDescription) : htmlToText(String(rawDescription)))
    : '';

    const comments = ((fields_.comment && fields_.comment.comments) || []).map(c => {
      const commentId = c.id;
      const issueUrl = siteBase ? `${siteBase}/browse/${issueKey}` : '';
      const commentUrl = commentId && siteBase
        ? `${siteBase}/browse/${issueKey}?focusedCommentId=${commentId}`
        : issueUrl;
      return {
        id: commentId,
        author: c.author?.displayName || 'Unknown',
        date: c.created || '',
        text: c.body
          ? (typeof c.body === 'object' ? adfToText(c.body) : String(c.body))
          : '',
        url: commentUrl,
      };
    });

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
    url: await buildIssueUrl(issueKey),
    self: data.self || '',
    siteBase,
    created: fields_.created || '',
    updated: fields_.updated || '',
    comments,
    changelog,
    issuelinks: fields_.issuelinks || [],
  };
}

// ── fetchRemoteLinks ──────────────────────────────────────────────────────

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

export async function fetchRemoteLinksDetailed(issueKey) {
  const res = await requestJira(
    route`/rest/api/3/issue/${issueKey}/remotelink`,
  );
  if (!res.ok) {
    const body = await readErrorBody(res);
    console.error(`[Preflight] fetchRemoteLinksDetailed(${issueKey}) failed: ${res.status} — ${body.slice(0, 300)}`);
    return { links: [], error: httpError(res.status, `Unable to load remote links (HTTP ${res.status})`) };
  }
  const data = await res.json();
  if (!Array.isArray(data)) {
    return { links: [], error: httpError(0, 'Unexpected remote links response') };
  }
  return {
    links: data.map(link => ({
      url: (link.object && link.object.url) || '',
      title: (link.object && link.object.title) || '',
      type: (link.relationship) || 'links to',
      id: link.id,
    })).filter(l => l.url),
    error: null,
  };
}

// ── fetchPullRequests ─────────────────────────────────────────────────────

export async function fetchPullRequests(issueId, issueKey) {
  return (await fetchPullRequestsDetailed(issueId, issueKey)).prs;
}

export async function fetchPullRequestsDetailed(issueId, issueKey) {
  if (!issueId) {
    console.error(`[Preflight] fetchPullRequestsDetailed(${issueKey}): no issueId supplied, skipping`);
    return { prs: [], error: null, skipped: true };
  }
  try {
    const res = await requestJira(
      route`/rest/dev-status/1.0/issue/detail?issueId=${issueId}&dataType=pullrequest&applicationType=github`,
    );
    if (!res.ok) {
      const body = await readErrorBody(res);
      console.error(`[Preflight] fetchPullRequestsDetailed(${issueKey}) returned ${res.status} — dev-status not available. Body: ${body.slice(0, 200)}`);
      // Updated message per requirement
      return { prs: [], error: httpError(res.status, 'Development information is not available for this site, so pull request checks were skipped.') };
    }
    const data = await res.json();
    const details = (data.detail && data.detail[0] && data.detail[0].pullRequests) || [];
    return {
      prs: details.map(pr => ({
        url: pr.url || '',
        title: pr.name || pr.title || '',
        status: pr.status || '',
        branchName: (pr.source && pr.source.branch && pr.source.branch.name) || '',
      })),
      error: null,
    };
  } catch (err) {
    console.error(`[Preflight] fetchPullRequestsDetailed(${issueKey}) threw: ${err.message}`);
    return { prs: [], error: httpError(0, err.message) };
  }
}

// ── searchIssues ──────────────────────────────────────────────────────────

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
  const siteBase = await getRealSiteBase();
  return (data.issues || []).map(issue => {
    const fields_ = issue.fields || {};
    return {
      id: issue.id,
      key: issue.key,
      summary: fields_.summary || '',
      status: (fields_.status && fields_.status.name) || '',
      statusCategory: (fields_.status && fields_.status.statusCategory && fields_.status.statusCategory.key) || 'new',
      assignee: (fields_.assignee && fields_.assignee.displayName) || null,
      priority: (fields_.priority && fields_.priority.name) || 'Medium',
      descriptionText: fields_.description
        ? (typeof fields_.description === 'object'
          ? adfToText(fields_.description)
          : htmlToText(String(fields_.description)))
        : '',
      self: issue.self || '',
      siteBase,
      url: siteBase ? `${siteBase}/browse/${issue.key}` : '',
    };
  });
}

// ── fetchBlockers ─────────────────────────────────────────────────────────

export async function fetchBlockers(issueKey, maxDepth = 2, _currentDepth = 0) {
  return (await fetchBlockersDetailed(issueKey, maxDepth)).blockers;
}

async function fetchBlockersRecursive(issueKey, maxDepth, depth, warnings) {
  const res = await requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=issuelinks,summary,status`,
  );
  if (!res.ok) {
    const body = await readErrorBody(res);
    console.error(`[Preflight] fetchBlockersRecursive(${issueKey}) failed: ${res.status} — ${body.slice(0, 300)}`);
    warnings.push(`Unable to load blocker ${issueKey} (HTTP ${res.status})`);
    return [];
  }
  const data = await res.json();
  const siteBase = await getRealSiteBase();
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
        url: await buildBlockerUrl(b.key),
        depth: depth + 1,
        children: [],
      };
      if (!resolved && depth + 1 < maxDepth) {
        blocker.children = await fetchBlockersRecursive(b.key, maxDepth, depth + 1, warnings);
      }
      blockers.push(blocker);
    }
  }
  return blockers;
}

export async function fetchBlockersDetailed(issueKey, maxDepth = 2) {
  const warnings = [];
  const blockers = await fetchBlockersRecursive(issueKey, maxDepth, 0, warnings);
  return {
    blockers,
    error: warnings.length ? httpError(0, warnings.join('; ')) : null,
    warnings,
  };
}