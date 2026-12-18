# Preflight — Devpost Submission Text

## Project name
Preflight

## Tagline
Ship-readiness context for AI agents and teams — 8 MCP tools, 11 rules, real Jira + Confluence data, Teamwork Graph integration.

## Category
Apps for Software Teams

## Bonus prizes submitting for
- Best app with Atlassian MCP
- Best Agents — Rovo/Assignable agents

---

## Description

### The problem

AI coding assistants can write code fast. But before they write the first line, they need to know: what are the acceptance criteria? Is the spec current? Are there blockers? Right now, that context is scattered — in Jira comments, Confluence pages, PR links, and decision threads. Agents guess, miss things, and ship work that doesn't match the requirements.

Teams have the same problem. Sprint planning spends 30 minutes asking "is this ticket ready?" Developers start work, then discover the spec is 6 weeks old or the AC is two bullet points that say "fast" and "user-friendly".

### What Preflight does

Preflight is a Forge app that assembles the full context a ticket needs and delivers a verdict before work starts.

It exposes 8 tools over MCP:

**get-context-pack** — The core tool. For any Jira issue key, it returns: acceptance criteria (extracted from the description), vague AC items flagged by name, all linked Confluence specs with staleness status, decisions extracted from comments and Confluence pages, open blockers, linked pull requests, unanswered questions, and a readiness score from 0–100 with the top 3 reasons.

**check-ready-to-ship** — Called before opening a PR. Returns the verdict (READY / CAUTION / NOT_READY), score, and an AC checklist ready to paste into the PR.

**find-decisions** — Searches Jira comments and Confluence for decisions about a topic. Returns decisions sorted by date with links.

**get-blockers** — Traverses the blocker dependency chain up to 3 levels deep.

**draft-pr-description** — Builds a structured PR description from the ticket: summary, AC checklist, spec links, risk flags. Deterministic — no LLM calls.

**list-not-ready** — Lists open tickets in a project ranked by readiness score, worst first. Used for sprint triage.

**get-agent-brief** — Deterministic markdown brief for a coding agent: verdict, top flags, AC checklist, spec links, decisions, and next actions.

**get-related-context** — Returns recent ticket comments with authors, and the people connected to the ticket's linked Confluence spec (contributors, creator, owners) using the Teamwork Graph Preview API curated queries (`jiraWorkItemComments`, `confluencePageContributors`, `confluencePageCreator`, `confluencePageOwners`). Related-work hierarchy (`jiraWorkItemHierarchy` for parent/child/blocks/linked) depends on Preview availability and returns a friendly notice if unavailable. Requires 8 `read:graph:*` scopes. Jira/Confluence REST calls prefer `asUser()` and fall back to `asApp()`; Teamwork Graph runs strictly as the current user (`asUser()`) with no fallback.

### How it uses Atlassian platform features

**Forge** hosts the entire app: functions, MCP server, and Rovo agent. No external infrastructure.

**rovo:mcp** exposes all 8 tools over the standard MCP protocol. Any MCP-compatible AI tool (Claude Code, Cursor, any client) can call them with no additional setup beyond enabling the server in Atlassian Administration.

**rovo:agent** wraps the tools as a Rovo assistant with a conversational system prompt. Teams can ask questions in natural language inside Jira.

**Jira REST v3** for issue data, comments, changelog, and remote links.

**Confluence v2 API** for page fetch; v1 CQL for search. Two separate response normalisers, both mapping to one internal spec shape.

**Teamwork Graph Preview API** (curated queries: `jiraWorkItemComments`, `confluencePageContributors`, `confluencePageCreator`, `confluencePageOwners` — for ticket comments and spec people; `jiraWorkItemHierarchy` for related-work hierarchy depends on Preview availability) for unified cross-product context. Requires 8 `read:graph:*` scopes.

**Built-in settings defaults** — the staleness threshold and rule toggles ship as code defaults; actions fall back to them when no stored overrides exist.

### Technical implementation

The readiness engine is 11 pure-function rules that each take a ContextPack and return a flag or null. Rules fire independently with no shared state. Penalties sum to a 0–100 score. The band logic: READY ≥ 80 AND no high-severity flag; NOT_READY < 50; CAUTION otherwise.

ADF (Atlassian Document Format) is converted to plain text before any text analysis. The converter handles 20+ node types including tables, task lists, and expandable sections.

The R08 (decision drift) rule extracts numeric tokens from decision comments and spec excerpts and fires when a decision contains a number not present in the spec. The heuristic is documented with its known false-positive case (numbers that appear in both but in different contexts).

All core functions are covered by 211 unit tests across 14 test files, with no network calls or Forge dependencies.

### Installation

```bash
forge login
forge register
forge deploy -e development --approve MAJOR_VERSION_RULE
forge install -e development --upgrade
```

The `--approve MAJOR_VERSION_RULE` is needed because this release bumps the manifest version. An existing install must be upgraded for the new version to appear. If you are deploying a fresh app, `forge install -e development` is enough; the approval is only for the version change.

A seed script (`node scripts/seed.js`) creates 4 demo tickets (one READY, one CAUTION, one NOT_READY, one blocker) with linked Confluence specs and decision comments.

---

## Demo video
[link to YouTube — added before submission]

## Installation link
[link from `forge install --sharing` — added before submission]

## Repository
[GitHub link — added before submission]