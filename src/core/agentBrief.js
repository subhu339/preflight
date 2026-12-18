export function renderAgentBrief(pack, issueKey) {
  const issue = pack.issue;
  const lines = [];

  lines.push(`# Agent brief: ${issueKey}`);
  lines.push('');
  lines.push(`**Verdict:** ${pack.verdict.band} (${pack.verdict.score}/100)`);
  lines.push(`**Ticket:** [${issue.key}](${issue.url}) — ${issue.summary}`);
  lines.push('');

  lines.push('## Goal');
  lines.push(extractGoal(issue));
  lines.push('');

  lines.push('## Acceptance criteria');
  if (pack.acceptanceCriteria.found && pack.acceptanceCriteria.items.length > 0) {
    for (const item of pack.acceptanceCriteria.items) {
      const vague = (pack.acceptanceCriteria.vagueItems || []).find(v => v.text === item);
      lines.push(`- [ ] ${item}${vague ? ` _(vague: ${vague.reason})_` : ''}`);
    }
  } else {
    lines.push('_No acceptance criteria found._');
  }
  lines.push('');

  lines.push('## Decisions to follow');
  if (pack.decisions.length > 0) {
    for (const d of pack.decisions) {
      const date = d.date ? String(d.date).slice(0, 10) : 'unknown date';
      const source = d.source === 'confluence' ? 'Confluence' : 'Jira comment';
      const link = d.url ? ` ([${source}](${d.url}))` : ` (${source})`;
      lines.push(`- ${d.text} — ${d.author || 'Unknown'}, ${date}${link}`);
    }
  } else {
    lines.push('_No decisions found in comments or linked specs._');
  }
  lines.push('');

  lines.push('## Spec drift to resolve');
  const stale = pack.specs.filter(s => s.staleVsIssue);
  if (stale.length > 0) {
    for (const s of stale) {
      const why = s.staleReason === 'desc-change-after-spec'
        ? 'the ticket description or summary changed after the spec was last edited'
        : `the spec is ${s.staleDays} days older than the last ticket change`;
      lines.push(`- [ ] ${s.title}: ${why}. Review the spec or the ticket before implementing.${s.url ? ` ([spec](${s.url}))` : ''}`);
    }
  } else {
    lines.push('_No stale specs._');
  }
  if (pack.scopeChangedAfterStart) {
    lines.push('- [ ] Scope changed after work started: confirm the current scope with the team.');
  }
  lines.push('');

  lines.push('## Blockers');
  const open = flattenBlockers(pack.blockers).filter(b => !b.resolved);
  if (open.length > 0) {
    for (const b of open) {
      const indent = '  '.repeat(b.depth || 0);
      lines.push(`${indent}- ${b.key}: ${b.summary} — ${b.status || 'unknown status'}${b.url ? ` ([${b.key}](${b.url}))` : ''}`);
    }
  } else {
    lines.push('_No open blockers._');
  }
  lines.push('');

  lines.push('## Do not assume');
  for (const item of buildDoNotAssume(pack)) lines.push(`- ${item}`);
  lines.push('');

  lines.push('## Questions to ask before starting');
  for (const q of buildQuestions(pack)) lines.push(`- ${q}`);
  lines.push('');

  return lines.join('\n');
}

function extractGoal(issue) {
  const summary = (issue.summary || '').trim();
  const description = (issue.descriptionText || '').trim();
  if (!description) {
    return summary ? `${summary}\n\n_No description provided._` : '_No description provided._';
  }

  const paragraphs = description.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  const candidates = paragraphs.filter(p => !/^#{1,6}\s/.test(p));
  const chosen = candidates[0] || paragraphs[0] || description;
  const text = chosen.replace(/\s+/g, ' ').trim();
  if (!text) return summary || '_No description provided._';

  return text.length > 800 ? `${text.slice(0, 800)}…` : text;
}

function flattenBlockers(list, depth = 0) {
  const out = [];
  for (const b of list || []) {
    if (!b) continue;
    out.push({ ...b, depth });
    if (Array.isArray(b.children)) out.push(...flattenBlockers(b.children, depth + 1));
  }
  return out;
}

function buildDoNotAssume(pack) {
  const items = [];
  const add = item => {
    if (item && !items.includes(item)) items.push(item);
  };

  if (!pack.issue.descriptionText || !pack.issue.descriptionText.trim()) {
    add('Do not assume scope or acceptance criteria; the ticket has no description.');
  }
  if (!pack.acceptanceCriteria.found || pack.acceptanceCriteria.items.length === 0) {
    add('Do not assume acceptance criteria; none were found in the description.');
  }
  for (const v of pack.acceptanceCriteria.vagueItems || []) {
    add(`Do not assume "${v.text}" is acceptable; it is vague (${v.reason}).`);
  }
  if (pack.specs.length === 0) {
    add('Do not assume an existing spec; the ticket has no linked Confluence spec.');
  }
  for (const s of pack.specs.filter(s => s.staleVsIssue)) {
    add(`Do not assume the spec "${s.title}" reflects the ticket; it is stale.`);
  }
  if (pack.unansweredQuestions.length > 0) {
    add(`Do not assume answers to open questions: ${pack.unansweredQuestions.map(q => q.text).join(' ')}`);
  }
  if (pack.decisions.length === 0) {
    add('Do not assume there are no decisions; none were found in the ticket comments or linked specs.');
  }
  if (pack.blockers.some(b => !b.resolved)) {
    add('Do not start work until the open blockers are resolved.');
  }
  if (pack.scopeChangedAfterStart) {
    add('Do not assume the original scope still applies; scope changed after work started.');
  }
  if (pack.pullRequests.length === 0 && pack.issue.statusCategory === 'indeterminate') {
    add('Do not assume a review or PR exists; no pull request is linked.');
  }

  if (items.length === 0) items.push('No specific gaps were flagged by the tools.');
  return items;
}

function buildQuestions(pack) {
  const questions = [];
  const add = question => {
    if (question && !questions.includes(question)) questions.push(question);
  };

  if (!pack.issue.descriptionText || !pack.issue.descriptionText.trim()) {
    add('What is the goal and scope of this ticket?');
  }
  if (!pack.acceptanceCriteria.found || pack.acceptanceCriteria.items.length === 0) {
    add('What are the acceptance criteria?');
  }
  for (const v of pack.acceptanceCriteria.vagueItems || []) {
    add(`Can you make "${v.text}" specific and testable?`);
  }
  if (pack.specs.length === 0) {
    add('Which spec should this implement, or should one be created?');
  }
  for (const s of pack.specs.filter(s => s.staleVsIssue)) {
    add(`Should the spec "${s.title}" be updated before implementation?`);
  }
  for (const q of pack.unansweredQuestions) {
    add(q.text);
  }
  if (pack.decisions.length === 0) {
    add('Are there any decisions or constraints we should follow?');
  }
  for (const b of flattenBlockers(pack.blockers).filter(b => !b.resolved)) {
    add(`Who owns ${b.key}, and when will it be resolved?`);
  }
  if (pack.scopeChangedAfterStart) {
    add('What is the current approved scope after the change?');
  }

  if (questions.length === 0) questions.push('No blocking questions; proceed with the acceptance criteria and spec.');
  return questions;
}