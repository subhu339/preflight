#!/usr/bin/env node
/**
 * Preflight Demo Seed Script
 * ============================================================
 * Creates a realistic demo dataset on a Jira/Confluence cloud dev site.
 *
 * Usage:
 *   SITE=yoursite.atlassian.net \
 *   JIRA_EMAIL=you@example.com \
 *   JIRA_API_TOKEN=xxxx \
 *   node scripts/seed.js
 *
 * SITE may include or omit the https:// prefix; trailing slashes are stripped.
 * Re-running is safe: existing PFD project and demo pages are detected and
 * skipped rather than duplicated.
 *
 * What it creates:
 *   Jira project  PFD  "Preflight Demo"
 *   PFD-1  READY   – has AC, linked spec, assignee
 *   PFD-2  CAUTION – vague AC, stale spec, decision drift
 *   PFD-3  NOT_READY – no AC, no spec, open blocker
 *   PFD-4  Blocker for PFD-3
 *   2 Confluence pages linked as specs to PFD-1 and PFD-2
 */

// ─── Env validation ───────────────────────────────────────────────────────────

// Accepted variable names, checked in priority order
const rawSite   = (process.env.ATLASSIAN_SITE  || process.env.SITE || process.env.JIRA_BASE_URL || '').trim();
const EMAIL     = (process.env.ATLASSIAN_EMAIL  || process.env.JIRA_EMAIL     || '').trim();
const API_TOKEN = (process.env.ATLASSIAN_TOKEN  || process.env.JIRA_API_TOKEN || '').trim();

if (!rawSite || !EMAIL || !API_TOKEN) {
  console.error(`
Missing required environment variables.

  ATLASSIAN_SITE   your Atlassian site hostname, e.g. one-atlas-gogx.atlassian.net
                   (also accepts SITE or JIRA_BASE_URL)
  ATLASSIAN_EMAIL  your Atlassian account email
                   (also accepts JIRA_EMAIL)
  ATLASSIAN_TOKEN  your Atlassian API token
                   (also accepts JIRA_API_TOKEN)

Example:
  $env:ATLASSIAN_SITE  = "one-atlas-gogx.atlassian.net"
  $env:ATLASSIAN_EMAIL = "you@example.com"
  $env:ATLASSIAN_TOKEN = "xxxx"
  node scripts/seed.js
`);
  process.exit(1);
}

// Normalise: remove leading http:// or https:// and trailing slashes ONLY.
// Everything else (subdomains, path segments) is kept exactly as given.
function normaliseHost(raw) {
  return raw
    .replace(/^https?:\/\//i, '')  // strip scheme
    .replace(/\/+$/, '');           // strip trailing slashes
}

// Self-test the normaliser (runs before any network calls)
(function testNormaliser() {
  const cases = [
    ['one-atlas-gogx.atlassian.net',         'one-atlas-gogx.atlassian.net'],
    ['https://one-atlas-gogx.atlassian.net/', 'one-atlas-gogx.atlassian.net'],
    ['http://one-atlas-gogx.atlassian.net',   'one-atlas-gogx.atlassian.net'],
  ];
  for (const [input, expected] of cases) {
    const got = normaliseHost(input);
    if (got !== expected) {
      console.error(`✗ normaliseHost("${input}") => "${got}", expected "${expected}"`);
      process.exit(1);
    }
  }
})();

const HOST = normaliseHost(rawSite);
const BASE = `https://${HOST}`;

console.log(`\nTarget: ${BASE}`);
if (!HOST.includes('.')) {
  console.error(`\n✗ ATLASSIAN_SITE looks wrong: "${HOST}" has no dot.`);
  console.error(`  Expected something like: one-atlas-gogx.atlassian.net`);
  process.exit(1);
}

const auth = Buffer.from(`${EMAIL}:${API_TOKEN}`).toString('base64');
const HEADERS = {
  Authorization: `Basic ${auth}`,
  'Content-Type': 'application/json',
  Accept: 'application/json',
};

// ─── HTTP helper (Node built-in fetch, requires Node 18+) ────────────────────

async function api(url, method = 'GET', body, { allow404 = false, allowAny400 = false } = {}) {
  const opts = { method, headers: { ...HEADERS } };
  if (body !== undefined) {
    opts.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(url, opts);
  } catch (err) {
    console.error(`\n✗ Network error: ${method} ${url}`);
    console.error(`  ${err.message}`);
    process.exit(1);
  }

  const text = await res.text();

  if (!res.ok) {
    if (res.status === 404 && allow404) return null;
    if (res.status >= 400 && res.status < 500 && allowAny400) {
      try { return JSON.parse(text); } catch { return { _rawError: text }; }
    }
    console.error(`\n✗ ${method} ${url}`);
    console.error(`  Status : ${res.status} ${res.statusText}`);
    console.error(`  Body   : ${text.slice(0, 500)}`);
    process.exit(1);
  }

  if (!text || !text.trim()) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch (err) {
    console.error(`\n✗ JSON parse failed for ${method} ${url}`);
    console.error(`  Status : ${res.status}`);
    console.error(`  Body   : ${text.slice(0, 300)}`);
    process.exit(1);
  }
}

const jira = (path, method = 'GET', body, opts) =>
  api(`${BASE}/rest/api/3${path}`, method, body, opts);

const confluence = (path, method = 'GET', body) =>
  api(`${BASE}/wiki/api/v2${path}`, method, body);

// v1 Confluence API (still needed for content creation)
const confluenceV1 = (path, method = 'GET', body) =>
  api(`${BASE}/wiki/rest/api${path}`, method, body);

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ─── Idempotency helpers ──────────────────────────────────────────────────────

async function findConfluencePage(title, spaceId) {
  const data = await confluence(`/pages?title=${encodeURIComponent(title)}&spaceId=${spaceId}&limit=1`);
  return data && data.results && data.results[0] ? data.results[0] : null;
}

async function findJiraIssue(summary, projectKey) {
  // POST /rest/api/3/search/jql is the current Jira Cloud endpoint.
  // GET /rest/api/3/issue/search was deprecated and returns 404.
  const jql = `project = "${projectKey}" AND summary ~ "${summary.replace(/"/g, '\\"')}"`;
  const data = await jira('/search/jql', 'POST', {
    jql,
    maxResults: 1,
    fields: ['summary', 'key'],
  });
  return data && data.issues && data.issues[0] ? data.issues[0] : null;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`\n🌱 Starting seed steps...\n`);

  // ── 1. Find Confluence space ──────────────────────────────────────────────
  console.log('1. Finding Confluence space...');
  const spacesData = await confluence('/spaces?limit=25');

  if (!spacesData || !spacesData.results || spacesData.results.length === 0) {
    console.error('  ✗ No Confluence spaces found. Make sure Confluence is active on this site.');
    process.exit(1);
  }

  const spaces = spacesData.results;
  console.log(`  Available spaces: ${spaces.map(s => s.key).join(', ')}`);

  // Prefer a space that looks like a team/project space; fall back to first
  const preferredKeys = ['ENG', 'DEV', 'TECH', 'TEAM', 'PAY', 'PFD', '~'];
  let chosenSpace = spaces.find(s => preferredKeys.some(k => s.key.startsWith(k)));
  if (!chosenSpace) chosenSpace = spaces[0];

  const spaceKey = chosenSpace.key;
  const spaceId  = chosenSpace.id;
  console.log(`  Using space: ${spaceKey} (id ${spaceId})\n`);

  // ── 2. Create Confluence pages (idempotent) ───────────────────────────────
  console.log('2. Creating Confluence spec pages...');

  const title1 = '[PFD] Payment Checkout Spec v2';
  const title2 = '[PFD] Notification Service Spec (DRAFT)';

  let spec1 = await findConfluencePage(title1, spaceId);
  if (spec1) {
    console.log(`  ↩ Spec 1 already exists: ${spec1.id} "${spec1.title}"`);
  } else {
    spec1 = await confluenceV1('/content', 'POST', {
      type: 'page',
      title: title1,
      space: { key: spaceKey },
      body: {
        storage: {
          value: `<h2>Payment Checkout Spec</h2>
<p>This document describes the checkout flow for the payment module.</p>
<h3>Requirements</h3>
<ul>
  <li>User can select payment method: card, wallet, or bank transfer</li>
  <li>Payment confirmation shown within 3 seconds of authorisation</li>
  <li>Failed payments show error code and retry option</li>
  <li>All transactions logged to audit trail</li>
</ul>
<h3>Out of scope</h3>
<p>Refunds — handled in PFD-5.</p>`,
          representation: 'storage',
        },
      },
    });
    console.log(`  ✓ Spec 1 created: ${spec1.id} "${spec1.title}"`);
  }

  await sleep(500);

  let spec2 = await findConfluencePage(title2, spaceId);
  if (spec2) {
    console.log(`  ↩ Spec 2 already exists: ${spec2.id} "${spec2.title}"`);
  } else {
    spec2 = await confluenceV1('/content', 'POST', {
      type: 'page',
      title: title2,
      space: { key: spaceKey },
      body: {
        storage: {
          value: `<h2>Notification Service Spec</h2>
<p>Covers push notification delivery for order events.</p>
<h3>Requirements</h3>
<ul>
  <li>Notifications should be fast and user-friendly</li>
  <li>System should handle failures gracefully</li>
</ul>`,
          representation: 'storage',
        },
      },
    });
    console.log(`  ✓ Spec 2 created: ${spec2.id} "${spec2.title}"`);
  }

  const spec1Url = `${BASE}/wiki/spaces/${spaceKey}/pages/${spec1.id}`;
  const spec2Url = `${BASE}/wiki/spaces/${spaceKey}/pages/${spec2.id}`;
  console.log();

  // ── 3. Find or create Jira project ───────────────────────────────────────
  console.log('3. Setting up Jira project PFD...');
  let projectKey = 'PFD';
  const existingProj = await jira(`/project/${projectKey}`, 'GET', undefined, { allow404: true });
  if (existingProj) {
    console.log(`  ↩ Project ${existingProj.key} already exists`);
  } else {
    // Fetch current user for leadAccountId
    const me0 = await jira('/myself');
    const leadAccountId = me0.accountId;

    // Try company-managed Scrum board template (most common on cloud sites)
    // https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-projects/#api-rest-api-3-project-post
    const projectPayload = {
      key: projectKey,
      name: 'Preflight Demo',
      projectTypeKey: 'software',
      projectTemplateKey: 'com.pyxis.greenhopper.jira:gh-scrum-template',
      description: 'Demo project for the Preflight Forge app.',
      leadAccountId,
      assigneeType: 'PROJECT_LEAD',
    };

    const created = await api(`${BASE}/rest/api/3/project`, 'POST', projectPayload, { allow404: false, allowAny400: true });
    if (created && created.key) {
      console.log(`  ✓ Project ${created.key} created`);
    } else {
      // Creation failed — print guidance and continue with manual project
      console.log(`
  ✗ Could not create project PFD automatically.
    Response: ${JSON.stringify(created)}

  Please create it manually:
    1. Go to https://${HOST}/jira/software/projects
    2. Click "Create project" → "Scrum" or "Kanban" → Company-managed
    3. Set the project KEY to PFD and name to "Preflight Demo"
    4. Re-run this script once the project exists.
`);
      process.exit(1);
    }
  }

  // Verify issue types and link types the script depends on
  console.log('  Checking issue types and link types...');
  const projectMeta = await jira(`/issue/createmeta?projectKeys=${projectKey}&expand=projects.issuetypes`);
  const issuetypes = (projectMeta.projects &&
    projectMeta.projects[0] &&
    projectMeta.projects[0].issuetypes || []).map(t => t.name);
  console.log(`  Issue types: ${issuetypes.join(', ')}`);

  // Resolve the best available issue types for Story and Task
  const storyType = issuetypes.includes('Story') ? 'Story'
    : issuetypes.includes('User Story') ? 'User Story'
    : issuetypes[0] || 'Task';
  const taskType  = issuetypes.includes('Task') ? 'Task' : storyType;
  console.log(`  Using: story="${storyType}", task="${taskType}"`);

  const linkTypes = await jira('/issueLinkType');
  const allLinkTypes = (linkTypes.issueLinkTypes || []).map(t => t.name);
  console.log(`  Link types: ${allLinkTypes.join(', ')}\n`);

  // Find the blocks/is-blocked-by link type
  const blocksLinkType = (linkTypes.issueLinkTypes || []).find(t => /^blocks$/i.test(t.name));
  if (!blocksLinkType) {
    console.log(`  ⚠ No "Blocks" link type found — blocker link will be skipped`);
  }

  // ── 4. Get own account ID ─────────────────────────────────────────────────
  const me = await jira('/myself');
  const accountId = me.accountId;
  console.log(`  Account: ${me.displayName} (${accountId})\n`);  // ── 5. Create issues (idempotent by summary) ──────────────────────────────
  console.log('4. Creating Jira issues...');

  async function getOrCreateIssue(summary, fields) {
    const existing = await findJiraIssue(summary, projectKey);
    if (existing) {
      console.log(`  ↩ Issue already exists: ${existing.key} "${existing.fields.summary}"`);
      return existing;
    }
    const created = await jira('/issue', 'POST', { fields: { project: { key: projectKey }, summary, ...fields } });
    console.log(`  ✓ Created: ${created.key} "${summary}"`);
    return created;
  }

  const issue1 = await getOrCreateIssue('[PFD] Implement checkout payment flow', {
    issuetype: { name: storyType },
    description: {
      type: 'doc', version: 1,
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Implement the full checkout payment flow as specified in the linked Confluence spec.' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Acceptance Criteria' }] },
        { type: 'bulletList', content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'User can select payment method: card, wallet, or bank transfer' }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Payment confirmation shown within 3 seconds of authorisation' }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Failed payments show error code and retry option' }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'All transactions are logged to the audit trail' }] }] },
        ]},
      ],
    },
    assignee: { accountId },
    priority: { name: 'High' },
  });
  await sleep(300);

  const issue2 = await getOrCreateIssue('[PFD] Build notification service for order events', {
    issuetype: { name: storyType },
    description: {
      type: 'doc', version: 1,
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Build the notification service. Initial version.' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Acceptance Criteria' }] },
        { type: 'bulletList', content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Notifications should be fast and responsive' }] }] },
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'System handles failures gracefully' }] }] },
        ]},
      ],
    },
    assignee: { accountId },
    priority: { name: 'Medium' },
  });
  await sleep(300);

  const issue3 = await getOrCreateIssue('[PFD] Implement refund processing', {
    issuetype: { name: storyType },
    description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Implement refunds. TBD.' }] }] },
    priority: { name: 'High' },
  });
  await sleep(300);

  const issue4 = await getOrCreateIssue('[PFD] Create refund API contract (blocks PFD-3)', {
    issuetype: { name: taskType },
    description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Define the refund API schema before the refund story can start.' }] }] },
  });
  await sleep(300);
  console.log();

  // ── 6. Blocker link ───────────────────────────────────────────────────────
  console.log('5. Creating blocker link...');
  if (blocksLinkType) {
    try {
      await jira('/issueLink', 'POST', {
        type: { id: blocksLinkType.id },
        inwardIssue:  { key: issue4.key },
        outwardIssue: { key: issue3.key },
      });
      console.log(`  ✓ ${issue4.key} blocks ${issue3.key}`);
    } catch (err) {
      console.warn(`  ⚠ Blocker link skipped: ${err.message}`);
    }
  } else {
    console.log(`  ⚠ Skipped — no "Blocks" link type on this site`);
  }
  console.log();

  // ── 7. Remote links (Confluence → Jira) ──────────────────────────────────
  console.log('6. Adding remote links...');

  async function addRemoteLink(issueKey, specUrl, specTitle, specId) {
    // Check if the link already exists
    const existing = await jira(`/issue/${issueKey}/remotelink`);
    const alreadyLinked = Array.isArray(existing) &&
      existing.some(l => l.object && l.object.url === specUrl);
    if (alreadyLinked) {
      console.log(`  ↩ Remote link already exists on ${issueKey}`);
      return;
    }
    await jira(`/issue/${issueKey}/remotelink`, 'POST', {
      globalId: `confluence:${specId}`,
      object: { url: specUrl, title: specTitle, icon: { url16x16: `${BASE}/favicon.ico` } },
      relationship: 'is specified by',
    });
    console.log(`  ✓ Linked "${specTitle}" → ${issueKey}`);
  }

  await addRemoteLink(issue1.key, spec1Url, spec1.title, spec1.id);
  await sleep(300);
  await addRemoteLink(issue2.key, spec2Url, spec2.title, spec2.id);
  console.log();

  // ── 8. Decision comment on issue2 ────────────────────────────────────────
  console.log('7. Adding decision comment...');
  const comments = await jira(`/issue/${issue2.key}/comment`);
  const decisionText = 'We decided to send notifications in batches of 50 per second maximum rate, not individual sends. Going with this approach for cost reasons.';
  const alreadyCommented = comments.comments &&
    comments.comments.some(c => {
      const body = c.body;
      if (!body) return false;
      const text = typeof body === 'string' ? body
        : (body.content || []).flatMap(p => (p.content||[]).map(t => t.text||'')).join('');
      return text.includes('50 per second');
    });

  if (alreadyCommented) {
    console.log(`  ↩ Decision comment already exists on ${issue2.key}`);
  } else {
    await jira(`/issue/${issue2.key}/comment`, 'POST', {
      body: {
        type: 'doc', version: 1,
        content: [{ type: 'paragraph', content: [{ type: 'text', text: decisionText }] }],
      },
    });
    console.log(`  ✓ Decision comment added to ${issue2.key}`);
  }
  await sleep(500);
  console.log();

  // ── 9. Edit issue2 description AFTER spec creation ───────────────────────
  // This makes the spec older than the last description changelog entry → R04
  console.log('8. Updating issue2 description (makes spec stale)...');
  await jira(`/issue/${issue2.key}`, 'PUT', {
    fields: {
      description: {
        type: 'doc', version: 1,
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Build the notification service for order events. Updated scope: now includes SMS as well as push.' }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Acceptance Criteria' }] },
          { type: 'bulletList', content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Notifications should be fast and responsive' }] }] },
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'System handles failures gracefully' }] }] },
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'SMS delivery attempted when push fails' }] }] },
          ]},
        ],
      },
    },
  });
  console.log(`  ✓ ${issue2.key} description updated (spec is now stale)\n`);

  // ── 10. Summary ───────────────────────────────────────────────────────────
  console.log('✅ Seed complete!\n');
  console.log('Issues:');
  console.log(`  ${issue1.key}  READY     – AC + spec + assignee`);
  console.log(`  ${issue2.key}  CAUTION   – vague AC + stale spec + decision drift`);
  console.log(`  ${issue3.key}  NOT_READY – no AC + no spec + open blocker`);
  console.log(`  ${issue4.key}  Blocker   – blocks ${issue3.key}`);
  console.log(`\nConfluence pages:`);
  console.log(`  ${spec1Url}`);
  console.log(`  ${spec2Url}`);
  console.log(`\nTest commands (after forge install):`);
  console.log(`  get-context-pack     issueKey=${issue1.key}`);
  console.log(`  check-ready-to-ship  issueKey=${issue2.key}`);
  console.log(`  list-not-ready       projectKey=${projectKey}`);
}

main().catch(err => {
  console.error(`\n✗ Seed failed: ${err.message}`);
  if (err.stack) console.error(err.stack.split('\n').slice(1, 4).join('\n'));
  process.exit(1);
});
