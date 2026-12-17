# Preflight — Demo Script (5 min video)

This script guides the demo video for Codegeist 2026. Film it in one continuous take or cut between scenes.

---

## Setup before recording

1. Run `node scripts/seed.js` to create PFD-1, PFD-2, PFD-3, PFD-4 on your dev site.
2. Install Preflight on the site (`forge install -e development`).
3. Enable the app's tools in Atlassian Administration → Apps → Sites → (your site) → Connected apps → Preflight → Tools.
4. Have Claude Code (or Cursor) open with the MCP config pointing at `https://mcp.atlassian.com/forge/<appId>`.
5. Have the Jira dev site open in a browser.

---

## Scene 1: The problem (0:00 – 0:30)

**Narration**: "AI coding assistants are great at writing code. But before they write a single line, they need context: what are the acceptance criteria? Is the spec up to date? Are there blockers? Right now, they have to guess. Preflight fixes that."

**On screen**: Show a Jira ticket (PFD-3) with no AC, no spec, and an open blocker.

---

## Scene 2: The Rovo agent in Jira (0:30 – 1:30)

**Action**: Open Jira. Use Ask Rovo with the Preflight agent and ask:

```
Is PFD-3 ready to build?
```

**On screen**:
- Agent reply: **✗ NOT READY — 25/100**
- Reasons: "No acceptance criteria", "No linked spec", "1 open blocker"

**Narration**: "Inside Jira, the Preflight Rovo agent gives every ticket a readiness score. PFD-3 scores 25 — not ready to start."

**Action**: Ask the agent about PFD-1.

**On screen**:
- Agent reply: **✓ READY — 100/100**

**Narration**: "PFD-1 has everything: clear AC, a linked spec, an assignee. Score: 100."

---

## Scene 3: AI agent via MCP — getting context (1:30 – 2:45)

**Action**: Switch to Claude Code. Type:

```
Is PFD-2 ready to build?
```

**On screen**: Claude calls `get-context-pack` with `issueKey=PFD-2`.

**Result shown by Claude**:
```
CAUTION — 60/100

Flags:
• R02: "Notifications should be fast and responsive" is vague (no measurable target)
• R04: Linked spec "[Demo] Notification Service Spec" is 0 days older than the last
       ticket change — the description was edited after the spec was created.
• R08: Decision by Alice (2026-12-16) mentions "50" (per-second batch rate) which
       does not appear in the spec. The spec may be out of date.

Decisions:
• Alice (2026-12-16): "We decided to send notifications in batches of 50 per second..."
  [link]

Linked spec: [Demo] Notification Service Spec (DRAFT) [link]
```

**Narration**: "Preflight tells Claude the spec is stale, the AC is vague, and there is a decision that isn't reflected in the spec — all from real Jira and Confluence data, no LLM hallucination."

---

## Scene 4: Draft PR description (2:45 – 3:15)

**Action**: Type in Claude Code:

```
Draft a PR description for PFD-1
```

**On screen**: Claude calls `draft-pr-description`. Shows the markdown PR body with AC checklist, links, and risk flags.

**Narration**: "Before opening a PR, Preflight drafts the description: AC as a checklist, links to the spec, risk flags. Paste it straight into GitHub or Bitbucket."

---

## Scene 5: Sprint triage — list-not-ready (3:15 – 4:00)

**Action**: Type in Claude Code:

```
Which tickets in PFD are not ready?
```

**On screen**: Claude calls `list-not-ready`. Shows a table: PFD-3 (25), PFD-2 (60), PFD-1 (not in list).

**Narration**: "Before sprint planning, ask Preflight which tickets aren't ready. It ranks them worst-first so the team knows exactly what to fix before the sprint starts."

---

## Scene 6: Close (4:30 – 5:00)

**On screen**: Split view — Rovo agent READY verdict for PFD-1, Claude Code with the context pack result.

**Narration**: "Preflight gives AI agents and teams the context they need to ship with confidence. 6 MCP tools, 11 readiness rules, real data from Jira and Confluence. No hallucination. No guessing. Just context."

**Show**: The Rovo agent's READY verdict for PFD-1 next to Claude Code with the context pack result.

---

## Enable MCP (Atlassian Administration path)

1. Go to **admin.atlassian.com** → **Apps** → **Sites** → (your site) → **Connected apps**
2. Find Preflight in the list and open its app details
3. Under **Tools**, enable the tools you want to expose
4. The MCP endpoint URL is `https://mcp.atlassian.com/forge/<appId>`

Add to your MCP client config:

```json
{
  "mcpServers": {
    "preflight": {
      "url": "https://mcp.atlassian.com/forge/<YOUR_APP_ID>"
    }
  }
}
```

Replace `<YOUR_APP_ID>` with the value from `forge variables list`.

---

## Troubleshooting

**MCP tools not visible in Claude Code** — go to Atlassian Administration → Apps → Sites → (your site) → Connected apps → Preflight and confirm its tools are enabled.

**Seed script fails with 404 on `/rest/api/3/issue`** — confirm `JIRA_BASE_URL` has no trailing slash, and that your API token is a classic token (not OAuth).
