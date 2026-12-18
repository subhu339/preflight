# Privacy Policy for Preflight

**Last updated:** December 16, 2026

Preflight is an Atlassian Forge application that runs entirely on Atlassian cloud infrastructure (*Runs on Atlassian*).

- **Data Accessed:** Preflight reads Jira issue metadata, comments, issue links, and linked Confluence pages solely to calculate ship-readiness scores and surface context for the requesting user or agent.
- **Data Storage:** Application settings (such as staleness thresholds and custom vague terms) are stored securely inside Atlassian-hosted Forge Key-Value Storage (`@forge/kvs`), isolated to your Atlassian site.
- **External Data Sharing:** Preflight does not transmit, sell, or store any Jira or Confluence data on external third-party servers.
- **No AI/LLM usage:** Preflight does not use or send data to any AI or LLM service, and all analysis is deterministic.
- **Auth behavior:** Jira/Confluence REST calls prefer `asUser()` (user's permissions) and fall back to `asApp()` in some invocation paths — such as external MCP clients where the user lacks an app consent entry. When the fallback occurs, Jira and Confluence reads use the app's permissions. Teamwork Graph (`requestTeamworkGraph`) runs ONLY as the current user (`asUser()`); no `asApp()` fallback exists. If the calling user has no TWG consent, TWG queries return `unavailable` while Jira/Confluence data may still return via `asApp()` fallback.
- **Contact:** For privacy or support inquiries, contact `sk3656770@gmail.com` or open an issue at `https://github.com/subhu339/preflight`.