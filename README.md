# Preflight ✅

**Ship-readiness context for AI agents and teams.**

Preflight is a Jira Forge app that tells you — and any AI agent — whether a ticket is ready to build, before you start. It surfaces acceptance criteria gaps, stale specs, open blockers, decision drift, and more, with a numeric score and an actionable flag list.

---

## What it does

Before you open a pull request or start implementing a ticket, ask Preflight:

```
Is PAY-101 ready to build?
```

It returns:

- **Verdict**: READY / CAUTION / NOT_READY
- **Score**: 0–100 (penalties from 11 rules)
- **Flags**: what's wrong and why
- **Evidence links**: to the ticket, spec, and decisions
- **AC checklist**: ready to paste into a PR description

---

## Prizes targeted

| Prize | Mechanism |
|-------|-----------|
| **Best app with Atlassian MCP** | `rovo:mcp` module exposes 8 tools over MCP |
| **Best Agents — Rovo/Assignable agents** | `rovo:agent` module wraps all tools with a conversational layer |

---

## 8 MCP tools

| Tool | What it returns |
|------|----------------|
| `get-context-pack` | Full context pack: AC, specs, decisions, blockers, PRs, score |
| `check-ready-to-ship` | Verdict + score + AC checklist |
| `find-decisions` | Decisions about a topic from comments and Confluence |
| `get-blockers` | Dependency chain up to 3 levels deep |
| `draft-pr-description` | Structured PR description (deterministic, no LLM) |
| `list-not-ready` | Open tickets in a project ranked worst-first |
| `get-agent-brief` | Deterministic markdown brief for a coding agent |
| `get-related-context` | Recent ticket comments with authors, and people connected to the linked Confluence spec (contributors, creator, owners) via Teamwork Graph Preview. Related-work hierarchy (parent/child/blocks/linked) depends on Preview availability and may return a friendly notice. |

---

## 11 readiness rules

| Rule | Severity | Penalty | Description |
|------|----------|---------|-------------|
| R11 | high | 30 | No description |
| R01 | high | 25 | No acceptance criteria |
| R05 | high | 20 | Open blocker |
| R04 | high | 15 | Stale Confluence spec |
| R08 | high | 15 | Decision drift (number in decision not in spec) |
| R03 | medium | 10 | No spec linked |
| R02 | medium | 10 | Vague acceptance criteria |
| R10 | medium | 10 | Scope changed after work started |
| R06 | low | 5 | Unassigned (non-backlog) |
| R07 | low | 5 | In progress with no pull request |
| R09 | low | 5 | Unanswered question in comments |

**Score bands**: READY ≥ 80 AND no high flag; NOT_READY < 50; CAUTION otherwise.

---

## Architecture

```
MCP clients (Claude Code, Cursor, Inspector) ——▶ rovo:mcp tools (8 actions)
Rovo agent (rovo:agent)                    ——▶ same actions
                                                      │
                                                      ▼
                   action handlers ——▶ buildPack() / related-context adapter ——▶ 11 rules / TWG
                              │
                ┌──────────────┴──────────────┐
                ▼              ▼              ▼
           jira.js       confluence.js    teamworkGraph.js
        (adapter)        (adapter)          (adapter)
                │              │              │
                └──────────────┴──────────────┘
                    Forge APIs
                    (requestJira / requestConfluence / requestTeamworkGraph)

MCP server (rovo:mcp)  ——▶  action handlers  ——▶  buildPack()
Rovo agent (rovo:agent)——▶  same actions

Storage: @forge/kvs (site-scoped KV)
Settings: built-in defaults (staleDays, rule toggles, vague words);
kvs overrides are honoured when present, defaults used otherwise

Auth: Jira/Confluence REST calls prefer `asUser()` (user's permissions) and fall back to `asApp()`
when `asUser()` returns 401 — this happens for rovo:mcp tools invoked from external MCP
clients where the user lacks an app consent entry. Teamwork Graph (`requestTeamworkGraph`)
runs ONLY as the current user (`asUser()`); no `asApp()` fallback exists. If the calling
user has no TWG consent, TWG queries return `unavailable` while Jira/Confluence data still
returns via `asApp()` fallback. This means Jira/Confluence reads use the app's permissions
as a fallback; TWG reads strictly require the user's consent.
```

---

## Running the tests

```bash
npm test
# 211 tests, 14 test files
```
Tests cover all 11 rules, ADF→text conversion, AC extraction, staleness, decisions, scoring, defaults, the agent brief. No live network calls.

---

## Setup (for judges)

### Prerequisites

- Node.js 22+
- Forge CLI: `npm install -g @forge/cli`
- An Atlassian cloud developer site: [go.atlassian.com/cloud-dev](https://go.atlassian.com/cloud-dev)

### Deploy

```bash
# 1. Login
forge login

# 2. Register the app (one time)
forge register

# 3. Deploy to development
forge deploy -e development --approve MAJOR_VERSION_RULE

# 4. Install/upgrade on your site (Jira + Confluence)
forge install -e development --upgrade

# 5. (Optional) Seed demo data
JIRA_BASE_URL=https://yoursite.atlassian.net \
JIRA_EMAIL=you@example.com \
JIRA_API_TOKEN=xxxx \
node scripts/seed.js
```

**Step 6 — Enable MCP for external clients (for Claude Code / Cursor)**

See `docs/JUDGES.md` for permissions, seed data, expected results, and troubleshooting.

1. Go to **Atlassian Administration** (admin.atlassian.com)
2. From the sidebar, expand **Apps**
3. Expand **Sites**, then select the site where you installed Preflight
4. Select **Connected apps**
5. Find the Preflight app in the list, select it to open its app details
6. Under **Tools**, turn on the tools you want to expose to external clients
7. Copy the MCP endpoint URL: `https://mcp.atlassian.com/forge/<appId>`
   (the `<appId>` is the UUID from `app.id` in `manifest.yml` after `ari:cloud:ecosystem::app/`)

---

## Project structure

```
preflight/
├── manifest.yml              # Forge app manifest
├── package.json
├── vitest.config.js
├── src/
│   ├── core/
│   │   ├── adf.js             # ADF → plain text
│   │   ├── ac.js              # Acceptance criteria extraction + vagueness
│   │   ├── decisions.js       # Decision extraction from comments and pages
│   │   ├── staleness.js       # Spec staleness + scope change detection
│   │   ├── scoring.js         # Readiness score + band
│   │   ├── defaults.js        # Default settings + merge
│   │   ├── buildPack.js       # Central ContextPack assembler
│   │   └── rules/             # 11 rule modules + index
│   ├── adapters/
│   │   ├── jira.js             # Jira REST v3 adapter
│   │   ├── confluence.js       # Confluence v2 (pages) + v1 (CQL) adapter
│   │   └── teamworkGraph.js    # Teamwork Graph curated queries adapter
│   └── actions/              # 8 MCP action handlers
├── resource/
│   └── agent/prompts/        # Rovo agent system prompt
├── scripts/
│   └── seed.js               # Demo data seeder
├── tests/                    # 14 test files, 211 tests
└── docs/
    ├── JUDGES.md             # Judge setup, permissions, demo data
    ├── devpost.md            # Devpost submission text
    └── demo-script.md        # 5-minute demo script
```

---

## Submitting categories

- **Apps for Software Teams** (primary)
- Bonus: Best app with Atlassian MCP
- Bonus: Best Agents — Rovo/Assignable agents