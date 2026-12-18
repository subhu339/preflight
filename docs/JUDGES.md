# Preflight — Judge Setup and Demo Guide

Preflight is a Jira/Confluence Forge app that scores ticket readiness and exposes 8 tools over MCP and as a Rovo agent.

## Quick demo

1. Deploy and install:
   ```bash
   forge login
   forge register
   forge deploy -e development --approve MAJOR_VERSION_RULE
   forge install -e development --upgrade
   ```
   The approval and `--upgrade` are required for this release because the manifest version changed. A fresh install can use `forge install -e development` without `--upgrade`.

2. Seed demo data (Jira admin or API token for the target site):
   ```bash
   # Bash / zsh:
   SITE=yoursite.atlassian.net \
   ATLASSIAN_EMAIL=you@example.com \
   JIRA_API_TOKEN=xxxx \
   node scripts/seed.js

   # PowerShell:
   $env:SITE="yoursite.atlassian.net"
   $env:ATLASSIAN_EMAIL="you@example.com"
   $env:JIRA_API_TOKEN="xxxx"
   node scripts/seed.js
   ```
   The seed creates PFD-1 (READY), PFD-2 (CAUTION), PFD-3 (NOT_READY), and PFD-4 (blocker), each with linked specs and decision comments.

3. Open Jira and use Ask Rovo with the Preflight agent (requires **Rovo enabled on the site**: Atlassian Administration → Products → Rovo), or point Claude Code/Cursor at:
   `https://mcp.atlassian.com/forge/<appId>`
   Enable the app's tools in Atlassian Administration → Apps → Sites → (your site) → Connected apps → Preflight → Tools.

4. Try:
   - `Is PFD-3 ready to build?` → NOT_READY / 25
   - `Is PFD-1 ready to build?` → READY / 100
   - `Which tickets in PFD are not ready?` → `list-not-ready`
   - `Who is connected to PFD-2 and its spec?` → `get-related-context`

**MCP Inspector (Streamable HTTP):**
```bash
npx @modelcontextprotocol/inspector https://mcp.atlassian.com/forge/<appId>
```

**Claude Code:**
```bash
claude mcp add preflight --transport http https://mcp.atlassian.com/forge/<appId>
```

## Expected demo results

| Ticket | Expected | Notes |
|--------|----------|-------|
| PFD-1 | READY, 100 | Complete AC, current spec, assignee, no blockers |
| PFD-2 | CAUTION, 60 | Vague AC, stale spec (description edited after spec), decision number not in spec |
| PFD-3 | NOT_READY, 25 | No AC, no spec, open blocker, unanswered question |
| PFD-4 | Blocker | Used in `get-blockers`; check the dependency chain |

PFD-1's spec is `[PFD] Payment Checkout Spec v2` (page 10). PFD-1's issue ID is `66400`; PFD-2 is `66401`; PFD-3 is `66402`.

## Teamwork Graph tool (get-related-context)

The `get-related-context` tool uses the Teamwork Graph Preview API (curated queries) to return:
- **ticketComments**: Recent comments on the ticket (last 30 days) with authors — **works in Preview**
- **specPeople**: Contributors, creator, and owners of the linked Confluence spec — **works in Preview**
- **relatedWork**: Jira work items related as parent, child, blocking, blocked-by, or linked — **depends on Preview availability**; if unavailable, returns a friendly notice in `warnings[]` instead of raw errors

Requires 8 `read:graph:*` scopes (declared in manifest.yml). The org admin must grant them at Atlassian Administration → Apps → Sites → Connected apps → Preflight → Permissions.

If the Preview data cannot be read, the tool returns `status: "unavailable"` with the error message, and falls back to Jira/Confluence basics. If it returns `status: "empty"`, it means the call succeeded but no related data was found.

**Auth note**: Jira/Confluence REST calls prefer `asUser()` (user's permissions) and fall back to `asApp()` in some invocation paths — such as external MCP clients where the user lacks an app consent entry. When the fallback occurs, Jira and Confluence reads use the app's permissions. Teamwork Graph (`requestTeamworkGraph`) runs ONLY as the current user (`asUser()`); no `asApp()` fallback exists. If the calling user has no TWG consent, TWG queries return `status: "unavailable"` while Jira/Confluence data may still return via `asApp()` fallback. For TWG data to appear, the end user must have granted consent (visible in Atlassian Administration → Apps → Sites → Connected apps → Preflight → Tools).

## Tests and lint

```bash
npm test
# 232 tests, 14 test files

forge lint --approve MAJOR_VERSION_RULE
```

`npm test` is offline and mocks Jira/Confluence for the tests. `forge lint` needs the approval because the version change triggers the major-version rule; CI or a judge can re-run with the same flag.

## Troubleshooting

- **Tools not visible** — enable them in Atlassian Administration → Apps → Sites → Connected apps → Preflight → Tools, then reinstall/upgrade if the scopes changed.
- **Seed 404 on `/rest/api/3/issue`** — check `SITE` has no trailing slash and the token is a classic API token (not OAuth).
- **Deploy asks for an approval** — approve `MAJOR_VERSION_RULE` for the version change.
- **get-related-context returns empty** — verify all 8 `read:graph:*` scopes are granted, wait ~1 minute after scope changes, and confirm the user has permission to view the data.