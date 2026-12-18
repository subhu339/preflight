/**
 * Confluence REST API adapter.
 *
 * Uses two API versions:
 *  - v2 (/wiki/api/v2/pages/{id}) for page fetch by ID
 *  - v1 (/wiki/rest/api/search)   for CQL search
 *
 * Both normalise to the same internal spec shape.
 *
 * URL policy: build page URLs from _links.base + _links.webui (v2) or
 * content._links.webui (v1). Never hardcode a host.
 *
 * Error policy: log every non-2xx with [Preflight] prefix; never swallow
 * silently — callers decide whether to skip or propagate.
 */
import api, { route } from '@forge/api';
import { htmlToText } from '../core/adf.js';

/**
 * requestConfluence wrapper: asUser() first, asApp() fallback.
 *
 * External MCP invocations of rovo:mcp tools can lack user credentials, in
 * which case asUser() throws or the API answers 401 "Authentication Required".
 * asApp() authenticates with the app's own scopes (read:page:confluence,
 * search:confluence), which cover every read path in this adapter.
 */
async function requestConfluence(routeObj, init) {
  try {
    const res = await api.asUser().requestConfluence(routeObj, init);
    if (res.status !== 401) return res;
    console.error('[Preflight] requestConfluence: asUser() returned 401 — retrying as asApp()');
  } catch (err) {
    console.error(`[Preflight] requestConfluence: asUser() threw (${err.message}) — retrying as asApp()`);
  }
  return api.asApp().requestConfluence(routeObj, init);
}

// ─── v2 page fetch ────────────────────────────────────────────────────────────

/**
 * Fetch a single Confluence page by ID using the v2 API.
 *
 * Valid v2 query params: body-format, get-draft, version, include-labels,
 * include-properties, include-operations, include-permissions,
 * include-versions, include-collaborators.
 * Note: "version=true" is NOT valid — use "include-versions=true" if needed.
 * We skip version expansion entirely; version.createdAt comes in the base
 * response body.
 *
 * @param {string} pageId
 * @returns {object|null} normalised spec shape, or null on 404
 */
export async function fetchPageById(pageId) {
  // body-format=storage gives us the raw HTML/XHTML body for text extraction.
  const res = await requestConfluence(
    route`/wiki/api/v2/pages/${pageId}?body-format=storage`,
  );

  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch (_) { body = '<unreadable>'; }
    if (res.status === 404) {
      console.error(`[Preflight] fetchPageById(${pageId}): 404 — page not found or no access`);
      return null;
    }
    console.error(`[Preflight] fetchPageById(${pageId}) failed: ${res.status} — ${body.slice(0, 400)}`);
    return null;   // non-404 errors also return null so caller can skip
  }

  const data = await res.json();
  return normaliseV2Page(data);
}

export async function fetchPageByIdDetailed(pageId) {
  const res = await requestConfluence(
    route`/wiki/api/v2/pages/${pageId}?body-format=storage`,
  );

  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch (_) { body = '<unreadable>'; }
    if (res.status === 404) {
      console.error(`[Preflight] fetchPageByIdDetailed(${pageId}): 404 — page not found`);
      return { page: null, error: { status: 404, message: 'Page not found' } };
    }
    console.error(`[Preflight] fetchPageByIdDetailed(${pageId}) failed: ${res.status} — ${body.slice(0, 400)}`);
    return { page: null, error: { status: res.status, message: `Unable to load page (HTTP ${res.status})` } };
  }

  const data = await res.json();
  return { page: normaliseV2Page(data), error: null };
}

function normaliseV2Page(page) {
  const bodyValue = page.body && page.body.storage && page.body.storage.value;
  const excerpt = bodyValue ? htmlToText(bodyValue).slice(0, 600) : '';

  // v2 version object: { number, authorId, createdAt, ... }
  const version = page.version || {};
  const lastModified = version.createdAt || '';
  const lastModifiedBy = version.authorId || 'Unknown';

  // Build the full URL from _links.base + _links.webui
  const base  = (page._links && page._links.base)  || '';
  const webui = (page._links && page._links.webui) || '';
  const url   = base && webui ? `${base}${webui}` : '';

  return {
    pageId: String(page.id || ''),
    title: page.title || '',
    url,
    space: page.spaceId || '',
    lastModified,
    lastModifiedBy,
    excerpt,
    labels: extractLabelsV2(page),
    staleVsIssue: false,
    staleDays: 0,
  };
}

function extractLabelsV2(page) {
  const metadataLabels = page.metadata && page.metadata.labels && page.metadata.labels.results;
  if (!Array.isArray(metadataLabels)) return [];
  return metadataLabels.map(l => l.name || '').filter(Boolean);
}

// ─── v1 CQL search ────────────────────────────────────────────────────────────

/**
 * Search Confluence with CQL (v1 API).
 * @param {string} cql
 * @param {number} limit
 * @returns {object[]}
 */
export async function searchConfluence(cql, limit = 10) {
  const params = new URLSearchParams({
    cql,
    limit: String(limit),
    expand: 'space,metadata.labels,version,_links',
  });
  const res = await requestConfluence(
    route`/wiki/rest/api/search?${params.toString()}`,
  );
  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch (_) { body = '<unreadable>'; }
    console.error(`[Preflight] searchConfluence CQL="${cql.slice(0, 80)}" failed: ${res.status} — ${body.slice(0, 400)}`);
    return [];
  }
  const data = await res.json();
  const results = Array.isArray(data.results) ? data.results : [];
  return results.map(r => normaliseV1Result(r, data._links && data._links.base)).filter(Boolean);
}

function normaliseV1Result(result, globalBase) {
  if (!result || result.type !== 'page') return null;

  const content = result.content || result;
  const pageId  = String(content.id || '');
  const title   = content.title || result.title || '';
  const excerpt = (result.excerpt || '').replace(/<[^>]*>/g, '').slice(0, 600);

  // Build URL: prefer content._links.base + webui, fall back to global base
  const contentBase = (content._links && content._links.base) || globalBase || '';
  const webui       = (content._links && content._links.webui) || '';
  const url         = contentBase && webui ? `${contentBase}${webui}` : '';

  const spaceTitle = (result.resultGlobalContainer && result.resultGlobalContainer.title) || '';
  const version    = content.version || {};
  const lastModified   = version.when || result.lastModifiedDate || '';
  const lastModifiedBy = (version.by && version.by.displayName) || 'Unknown';

  const labels = [];
  const labelData = content.metadata && content.metadata.labels && content.metadata.labels.results;
  if (Array.isArray(labelData)) {
    labels.push(...labelData.map(l => l.name || '').filter(Boolean));
  }

  return {
    pageId,
    title,
    url,
    space: spaceTitle,
    lastModified,
    lastModifiedBy,
    excerpt,
    labels,
    staleVsIssue: false,
    staleDays: 0,
  };
}

// ─── Spec discovery ───────────────────────────────────────────────────────────

/**
 * Find specs linked to a Jira issue.
 *
 * Strategy:
 * 1. Parse remote links for Confluence page URLs → fetch by page ID.
 * 2. Scan description text for inline Confluence URLs.
 * 3. CQL fallback: search by issue key mention (max 3 results).
 *
 * Errors from individual page fetches are logged but do not abort the whole
 * function — a single bad link should not block the other steps.
 */
export async function findSpecsForIssue(remoteLinks, descText, issueKey) {
  const specs   = [];
  const seenIds = new Set();

  // 1. Remote links pointing to Confluence
  const confLinks = remoteLinks.filter(l => /atlassian\.net\/wiki/i.test(l.url));
  console.error(`[Preflight] findSpecsForIssue(${issueKey}): ${confLinks.length} Confluence remote links found`);

  for (const link of confLinks) {
    const pageId = extractPageIdFromUrl(link.url);
    console.error(`[Preflight] findSpecsForIssue(${issueKey}): remote link url="${link.url}" → pageId=${pageId}`);
    if (pageId && !seenIds.has(pageId)) {
      seenIds.add(pageId);
      const spec = await fetchPageById(pageId);
      if (spec) {
        specs.push(spec);
        console.error(`[Preflight] findSpecsForIssue(${issueKey}): fetched spec "${spec.title}" (${pageId})`);
      } else {
        console.error(`[Preflight] findSpecsForIssue(${issueKey}): fetchPageById(${pageId}) returned null`);
      }
    }
  }

  // 2. Inline URL scan of description
  const inlineUrls = extractConfluenceUrls(descText);
  for (const url of inlineUrls) {
    const pageId = extractPageIdFromUrl(url);
    if (pageId && !seenIds.has(pageId)) {
      seenIds.add(pageId);
      const spec = await fetchPageById(pageId);
      if (spec) {
        spec.url = spec.url || url;
        specs.push(spec);
      }
    }
  }

  // 3. CQL fallback if nothing found yet
  if (specs.length === 0) {
    console.error(`[Preflight] findSpecsForIssue(${issueKey}): no specs from links, trying CQL fallback`);
    const cql   = `type = page AND text ~ "${issueKey}" ORDER BY lastModified DESC`;
    const found = await searchConfluence(cql, 3);
    for (const f of found) {
      if (!seenIds.has(f.pageId)) {
        seenIds.add(f.pageId);
        specs.push(f);
      }
    }
    console.error(`[Preflight] findSpecsForIssue(${issueKey}): CQL fallback found ${found.length} pages`);
  }

  console.error(`[Preflight] findSpecsForIssue(${issueKey}): returning ${specs.length} spec(s)`);
  return specs;
}

export async function findSpecsForIssueDetailed(remoteLinks, descText, issueKey) {
  const specs = [];
  const seenIds = new Set();
  const restricted = [];
  const missing = [];
  const warnings = [];

  const loadPage = async (pageId, url) => {
    if (!pageId || seenIds.has(pageId)) return;
    seenIds.add(pageId);

    const { page, error } = await fetchPageByIdDetailed(pageId);
    if (page) {
      if (url && !page.url) page.url = url;
      specs.push(page);
      return;
    }
    if (error?.status === 404) {
      missing.push({ pageId, url });
    } else if (error?.status === 401 || error?.status === 403) {
      restricted.push({ pageId, url, status: error.status });
    } else {
      warnings.push(`Unable to load linked page ${pageId} (${error?.status || 'unknown'})`);
    }
  };

  // 1. Remote links pointing to Confluence
  const confLinks = remoteLinks.filter(l => /atlassian\.net\/wiki/i.test(l.url));
  console.error(`[Preflight] findSpecsForIssueDetailed(${issueKey}): ${confLinks.length} Confluence remote links found`);
  for (const link of confLinks) {
    const pageId = extractPageIdFromUrl(link.url);
    console.error(`[Preflight] findSpecsForIssueDetailed(${issueKey}): remote link url="${link.url}" → pageId=${pageId}`);
    await loadPage(pageId, link.url);
  }

  // 2. Inline URL scan of description
  for (const url of extractConfluenceUrls(descText)) {
    const pageId = extractPageIdFromUrl(url);
    await loadPage(pageId, url);
  }

  // 3. CQL fallback when no accessible spec was found.
  // Results are re-fetched individually so a page that search exposes but the
  // user cannot read never enters the pack or the restricted list with content.
  const addSearchResult = async found => {
    for (const result of found) {
      if (!result || !result.pageId) continue;
      if (seenIds.has(result.pageId)) continue;
      seenIds.add(result.pageId);

      const { page, error } = await fetchPageByIdDetailed(result.pageId);
      if (page) {
        if (result.url && !page.url) page.url = result.url;
        specs.push(page);
        continue;
      }
      if (error?.status === 404) {
        missing.push({ pageId: result.pageId, url: result.url });
      } else if (error?.status === 401 || error?.status === 403) {
        restricted.push({ pageId: result.pageId, url: result.url, status: error.status });
      } else {
        warnings.push(`Unable to load linked page ${result.pageId} (${error?.status || 'unknown'})`);
      }
    }
  };

  if (specs.length === 0) {
    console.error(`[Preflight] findSpecsForIssueDetailed(${issueKey}): no specs from links, trying CQL fallback`);
    const cql   = `type = page AND text ~ "${issueKey}" ORDER BY lastModified DESC`;
    const found = await searchConfluence(cql, 3);
    await addSearchResult(found);
    console.error(`[Preflight] findSpecsForIssueDetailed(${issueKey}): CQL fallback found ${found.length} pages`);
  }

  console.error(`[Preflight] findSpecsForIssueDetailed(${issueKey}): ${specs.length} spec(s), ${restricted.length} restricted, ${missing.length} missing`);

  return {
    specs,
    restricted,
    missing,
    warnings,
    partial: restricted.length > 0 || missing.length > 0 || warnings.length > 0,
  };
}

/**
 * Search for decision pages by topic.
 */
export async function searchDecisionPages(query, spaceKey, limit = 5) {
  let cql = `type = page AND (title ~ "decision" OR label = "decision" OR title ~ "ADR") AND text ~ "${escapeForCql(query)}"`;
  if (spaceKey) cql += ` AND space.key = "${spaceKey}"`;
  cql += ' ORDER BY lastModified DESC';
  return searchConfluence(cql, limit);
}

// ─── helpers ──────────────────────────────────────────────────────────────────

/**
 * Extract a Confluence page ID from a URL.
 *
 * Handles these URL forms:
 *   /wiki/spaces/KEY/pages/123456
 *   /wiki/spaces/KEY/pages/123456/Page+Title
 *   /wiki/pages/123456
 *   ?pageId=123456
 */
export function extractPageIdFromUrl(url) {
  if (!url) return null;

  // /pages/<digits> path segment (most common)
  const pathMatch = url.match(/\/pages\/(\d+)/);
  if (pathMatch) return pathMatch[1];

  // ?pageId=<digits> query param
  try {
    const u = new URL(url);
    const qp = u.searchParams.get('pageId');
    if (qp && /^\d+$/.test(qp)) return qp;
  } catch (_) { /* non-absolute URL */ }

  return null;
}

function extractConfluenceUrls(text) {
  if (!text) return [];
  const re = /https?:\/\/[^\s<>"]+\/wiki\/[^\s<>"]+/g;
  return (text.match(re) || []).map(u => u.replace(/[.,;)]+$/, ''));
}

function escapeForCql(str) {
  return str.replace(/["\\]/g, c => '\\' + c).slice(0, 100);
}
