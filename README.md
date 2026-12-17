# Preflight ✈️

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
| **Best app with Atlassian MCP** | `rovo:mcp` module exposes 6 tools over MCP |
| **Best Agents – Rovo/Assignable agents** | `rovo:agent` module wraps all tools with a conversational layer |
| **Best apps with Teamwork Graph integration** | Consumes issue graph, spec links, and decision comments as organisational context |

---

## 6 MCP tools

| Tool | What it returns |
|------|----------------|
| `get-context-pack` | Full context pack: AC, specs, decisions, blockers, PRs, score |
| `check-ready-to-ship` | Verdict + score + AC checklist |
| `find-decisions` | Decisions about a topic from comments and Confluence |
| `get-blockers` | Dependency chain up to 3 levels deep |
| `draft-pr-description` | Structured PR description (deterministic, no LLM) |
| `list-not-ready` | Open tickets in a project ranked worst-first |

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
MCP clients (Claude Code, Cursor, Inspector) ─▶ rovo:mcp tools (6 actions)
Rovo agent (rovo:agent)                    ─▶ same actions
                                                     │
                                                     ▼
                  action handlers ──▶  buildPack()  ──▶  11 rules  ──▶  score
                             │
              ┌──────────────┤──────────────┐
              ▼              ▼              ▼
         jira.js       confluence.js    core/*.js
       (adapter)        (adapter)      (pure fns)
              │              │
              └──────────────┘
                  Forge APIs
                  (requestJira / requestConfluence)

MCP server (rovo:mcp)  ──▶  action handlers  ──▶  buildPack()
Rovo agent (rovo:agent)──▶  same actions

Storage: @forge/kvs (site-scoped KV)
Settings: built-in defaults (staleDays, rule toggles, vague words);
kvs overrides are honoured when present, defaults used otherwise
```

---

## Running the tests

```bash
npm test
# 170 tests, 9 test files
```

Tests cover all 11 rules, ADF→text conversion, AC extraction, staleness, decisions, scoring, and defaults. No network calls — pure functions only.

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
forge deploy -e development

# 4. Install on your site (Jira + Confluence)
forge install -e development

# 5. (Optional) Seed demo data
JIRA_BASE_URL=https://yoursite.atlassian.net \
JIRA_EMAIL=you@example.com \
JIRA_API_TOKEN=xxxx \
node scripts/seed.js
```

**Step 6 — Enable MCP for external clients (for Claude Code / Cursor)**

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
│   │   ├── adf.js            # ADF → plain text
│   │   ├── ac.js             # Acceptance criteria extraction + vagueness
│   │   ├── decisions.js      # Decision extraction from comments and pages
│   │   ├── staleness.js      # Spec staleness + scope change detection
│   │   ├── scoring.js        # Readiness score + band
│   │   ├── defaults.js       # Default settings + merge
│   │   ├── buildPack.js      # Central ContextPack assembler
│   │   └── rules/            # 11 rule modules + index
│   ├── adapters/
│   │   ├── jira.js           # Jira REST v3 adapter
│   │   └── confluence.js     # Confluence v2 (pages) + v1 (CQL) adapter
│   ├── actions/              # 6 MCP action handlers
├── resource/
│   └── agent/prompts/        # Rovo agent system prompt
├── scripts/
│   └── seed.js               # Demo data seeder
├── tests/                    # 9 test files, 170 tests
└── docs/
    └── demo-script.md        # Video demo walkthrough
```

---

## Submitting categories

- **Apps for Software Teams** (primary)
- Bonus: Best app with Atlassian MCP
- Bonus: Best Agents – Rovo/Assignable agents
- Bonus: Best apps with Teamwork Graph integration
