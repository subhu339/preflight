# Preflight — Judge Setup and Demo Guide

Preflight is a Jira/Confluence Forge app that scores ticket readiness and exposes 8 tools over MCP and as a Rovo agent.

## Quick demo

### 1. Install from the link (recommended)

**Install link:** `<insert Forge Marketplace / shareable install URL>`

Click the link, choose your site, and approve the scopes. This installs the built app — no CLI needed.

### 2. Optional: Run from source

If you prefer to deploy the source yourself:

```bash
# 1. Login
forge login

# 2. Register the app (one time)
forge register

# 3. Deploy to development
forge deploy -e development --approve MAJOR_VERSION_RULE

# 4. Install/upgrade on your site (Jira + Confluence)
forge install -e development --upgrade
```

### 3. Seed demo data

The seed script creates a **PFD** project with tickets PFD-1 through PFD-4, plus linked Confluence specs. You need a site with a **PFD** project key available (or the script will create it).

```bash
# Bash / zsh (primary names from scripts/seed.js):
ATLASSIAN_SITE=your-site.atlassian.net \
ATLASSIAN_EMAIL=you@example.com \
ATLASSIAN_TOKEN=xxxx \
node scripts/seed.js

# PowerShell:
$env:ATLASSIAN_SITE="your-site.atlassian.net"
$env:ATLASSIAN_EMAIL="you@example.com"
$env:ATLASSIAN_TOKEN="xxxx"
node scripts/seed.js

# Also accepted (fallbacks): SITE / JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN
```

### 4. Try it

Open Jira and use **Ask Rovo** with the Preflight agent (requires **Rovo enabled for the site**), or connect an external MCP client:

**MCP endpoint:** `https://mcp.atlassian.com/forge/<appId>`  
(the `<appId>` is the UUID from `app.id` in `manifest.yml` after `ari:cloud:ecosystem::app/`)

**Enable tools** in Atlassian Administration → Apps → Sites → (your site) → Connected apps → Preflight → Tools. All 8 tools should appear:
- `get-context-pack`
- `check-ready-to-ship`
- `find-decisions`
- `get-blockers`
- `draft-pr-description`
- `list-not-ready`
- `get-agent-brief`
- `get-related-context`

**MCP Inspector (Streamable HTTP):** Open the Inspector, choose **Streamable HTTP**, and paste the MCP endpoint URL.

**Claude Code:**
```bash
claude mcp add preflight --transport http https://mcp.atlassian.com/forge/<appId>
```

### 5. What to expect

- The Rovo agent can take **5–10 seconds** to respond on first call.
- `get-related-context` may return `empty` or `unavailable` on a fresh site with little graph data.
- Related work and ticket comments work in current testing; availability depends on the Preview API.

## Expected demo results

| Ticket | Expected | Notes |
|--------|----------|-------|
| PFD-1 | READY, 100 | Complete AC, current spec, assignee, no blockers |
| PFD-2 | CAUTION, 60 | Vague AC, stale spec (description edited after spec), decision number not in spec |
| PFD-3 | NOT_READY, 45 | No AC, no spec, open blocker |
| PFD-4 | Blocker | Used in `get-blockers`; check the dependency chain |

## Teamwork Graph tool (get-related-context)

The `get-related-context` tool uses the Teamwork Graph Preview API (curated queries) to return:
- **ticketComments**: Recent comments on the ticket (last 30 days) with authors — **works in Preview**
- **specPeople**: Contributors, creator, and owners of the linked Confluence spec — **works in Preview**
- **relatedWork**: Jira work items related as parent, child, blocking, blocked-by, or linked — **depends on Preview availability**; if unavailable, returns a friendly notice in `warnings[]` instead of raw errors

Requires 8 `read:graph:*` scopes (declared in manifest.yml). The org admin must grant them at Atlassian Administration → Apps → Sites → Connected apps → Preflight → Permissions.

If the Preview data cannot be read, the tool returns `status: "unavailable"` with the error message, and falls back to Jira/Confluence basics. If it returns `status: "empty"`, it means the call succeeded but no related data was found.

**Auth note**: Jira/Confluence REST calls prefer `asUser()` (user's permissions) and fall back to `asApp()` in some invocation paths — such as external MCP clients where the user lacks an app consent entry. When the fallback occurs, Jira and Confluence reads use the app's permissions. Teamwork Graph (`requestTeamworkGraph`) runs ONLY as the current user (`asUser()`); no `asApp()` fallback exists. If the calling user has no TWG consent, TWG queries return `status: "unavailable"` while Jira/Confluence data may still return via `asApp()` fallback. For TWG data to appear, the end user must have granted consent (check Atlassian Administration → Apps → Sites → Connected apps → Preflight → Tools).

## Tests and lint

```bash
npm test
# 232 tests, 14 test files

forge lint --approve MAJOR_VERSION_RULE
```

`npm test` is offline and mocks Jira/Confluence for the tests. `forge lint` needs the approval because the version change triggers the major-version rule; CI or a judge can re-run with the same flag.

## Troubleshooting

- **Tools not visible** — enable them in Atlassian Administration → Apps → Sites → Connected apps → Preflight → Tools, then reinstall/upgrade if the scopes changed.
- **Seed 404 on `/rest/api/3/issue`** — check `ATLASSIAN_SITE` has no trailing slash and the token is a classic API token (not OAuth).
- **Deploy asks for an approval** — approve `MAJOR_VERSION_RULE` for the version change.
- **get-related-context returns empty** — verify all 8 `read:graph:*` scopes are granted, wait ~1 minute after scope changes, and confirm the user has permission to view the data.