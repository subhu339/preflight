import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildPack } from '../src/core/buildPack.js';
import { mergeSettings } from '../src/core/defaults.js';
import { renderAgentBrief } from '../src/core/agentBrief.js';

const settings = mergeSettings(null);

function makeIssue(overrides = {}) {
  return {
    key: 'PFD-1',
    summary: 'Implement checkout payment flow',
    descriptionText: 'Implement the checkout payment flow described in the linked spec.\n\n## Acceptance Criteria\n- User can select payment method: card, wallet, or bank transfer\n- Payment confirmation shown within 3 seconds\n- Notifications should be fast and reliable',
    status: 'To Do',
    statusCategory: 'new',
    assignee: 'Alice',
    priority: 'High',
    labels: [],
    issueType: 'Story',
    url: 'https://one-atlas-gogx.atlassian.net/browse/PFD-1',
    comments: [],
    changelog: [],
    created: '2026-12-15T10:00:00Z',
    updated: '2026-12-15T10:00:00Z',
    ...overrides,
  };
}

function makeSpec(overrides = {}) {
  return {
    pageId: '10',
    title: '[PFD] Payment Checkout Spec v2',
    url: 'https://one-atlas-gogx.atlassian.net/wiki/spaces/ENG/pages/10',
    space: 'ENG',
    lastModified: '2026-12-15T10:00:00Z',
    lastModifiedBy: 'Bob',
    excerpt: 'Spec text',
    labels: [],
    staleVsIssue: false,
    staleDays: 0,
    ...overrides,
  };
}

function makePack({ issue = {}, specs = [makeSpec()], blockers = [], prs = [] } = {}) {
  return buildPack({
    issue: makeIssue(issue),
    remoteLinks: [],
    prs,
    specs,
    blockers,
    settings,
    detail: 'full',
  });
}

describe('renderAgentBrief', () => {
  it('includes every requested section and the ticket facts', () => {
    const pack = makePack({
      issue: makeIssue({
        comments: [{
          id: '1',
          author: 'Carol',
          date: '2026-12-14T10:00:00Z',
          text: 'We decided to use card tokens, not PANs.',
          url: 'https://one-atlas-gogx.atlassian.net/browse/PFD-1?focusedCommentId=1',
        }],
      }),
      specs: [makeSpec({
        staleVsIssue: true,
        staleReason: 'desc-change-after-spec',
        staleDays: 2,
      })],
      blockers: [
        {
          key: 'PFD-9',
          summary: 'Refund API contract',
          status: 'In Progress',
          statusCategory: 'indeterminate',
          resolved: false,
          url: 'https://one-atlas-gogx.atlassian.net/browse/PFD-9',
          depth: 0,
          children: [],
        },
        {
          key: 'PFD-10',
          summary: 'Already done blocker',
          status: 'Done',
          statusCategory: 'done',
          resolved: true,
          url: 'https://one-atlas-gogx.atlassian.net/browse/PFD-10',
          depth: 0,
          children: [],
        },
      ],
    });

    const md = renderAgentBrief(pack, 'PFD-1');

    for (const heading of [
      '## Goal',
      '## Acceptance criteria',
      '## Decisions to follow',
      '## Spec drift to resolve',
      '## Blockers',
      '## Do not assume',
      '## Questions to ask before starting',
    ]) {
      expect(md).toContain(heading);
    }

    expect(md).toContain('Implement the checkout payment flow');
    expect(md).toContain('User can select payment method');
    expect(md).toContain('Carol, 2026-12-14');
    expect(md).toContain('Payment Checkout Spec v2');
    expect(md).toContain('PFD-9');
    expect(md).not.toContain('PFD-10');
    expect(md).toContain('Do not assume "Notifications should be fast and reliable"');
    expect(md).toContain('Who owns PFD-9');
  });

  it('is deterministic for the same input', () => {
    const pack = makePack();
    expect(renderAgentBrief(pack, 'PFD-1')).toBe(renderAgentBrief(pack, 'PFD-1'));
  });

  it('renders a clean brief for an empty ticket without throwing', () => {
    const pack = buildPack({
      issue: makeIssue({
        descriptionText: '',
        comments: [],
        changelog: [],
        status: 'To Do',
        statusCategory: 'new',
        assignee: null,
      }),
      remoteLinks: [],
      prs: [],
      specs: [],
      blockers: [],
      settings,
      detail: 'full',
    });

    const md = renderAgentBrief(pack, 'PFD-9');

    expect(md).toContain('## Goal');
    expect(md).toContain('_No description provided._');
    expect(md).toContain('_No acceptance criteria found._');
    expect(md).toContain('_No decisions found in comments or linked specs._');
    expect(md).toContain('_No stale specs._');
    expect(md).toContain('_No open blockers._');
    expect(md).toContain('Do not assume scope or acceptance criteria');
    expect(md).toContain('What is the goal and scope of this ticket?');
    expect(md).toContain('What are the acceptance criteria?');
    expect(md).toContain('Which spec should this implement');
  });
});

describe('get_agent_brief manifest registration', () => {
  it('registers the tool, action, agent action, and function', () => {
    const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
    expect(manifest.split('- get-agent-brief').length - 1).toBeGreaterThanOrEqual(2);
    expect(manifest).toContain('key: get-agent-brief');
    expect(manifest).toContain('function: getAgentBrief');
    expect(manifest).toContain('key: getAgentBrief');
    expect(manifest).toContain('handler: actions/getAgentBrief.handler');
  });
});