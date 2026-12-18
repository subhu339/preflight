import { buildPack, annotateSpecStaleness } from '../../src/core/buildPack.js';
import { findLastDescriptionChange } from '../../src/core/staleness.js';
import { mergeSettings } from '../../src/core/defaults.js';

export const SITE = 'https://example.atlassian.net';
export const WIKI = 'https://example.atlassian.net/wiki/spaces/ENG/pages';

export function makeSpec(overrides = {}) {
  return {
    pageId: '100',
    title: 'PAY Spec',
    url: `${WIKI}/100`,
    space: 'ENG',
    lastModified: '2026-12-15T00:00:00Z',
    lastModifiedBy: 'Bob',
    excerpt: 'Spec content.',
    labels: [],
    staleVsIssue: false,
    staleDays: 0,
    ...overrides,
  };
}

export function makeIssue(overrides = {}) {
  return {
    id: '10001',
    key: 'PAY-101',
    summary: 'Checkout retry and retention rollout',
    descriptionText: '## Acceptance Criteria\n- Payments should be fast and easy\n- Failed payments show an error code and retry option\n\n## Scope\n- Card and wallet checkout\n- Retry and retention controls',
    status: 'In Progress',
    statusCategory: 'indeterminate',
    assignee: 'Alice',
    priority: 'High',
    labels: ['checkout'],
    issueType: 'Story',
    url: `${SITE}/browse/PAY-101`,
    comments: [],
    changelog: [],
    created: '2026-11-20T00:00:00.000Z',
    updated: '2026-12-10T12:00:00.000Z',
    ...overrides,
  };
}

export function makeBlocker(overrides = {}) {
  return {
    key: 'PAY-100',
    summary: 'Legal sign-off on retention window',
    status: 'In Review',
    statusCategory: 'indeterminate',
    resolved: false,
    url: `${SITE}/browse/PAY-100`,
    depth: 1,
    children: [],
    ...overrides,
  };
}

export function makePullRequest(overrides = {}) {
  return {
    url: 'https://github.com/example/checkout/pull/101',
    title: 'Add retry and retention flags',
    status: 'Merged',
    branchName: 'feature/retry-retention',
    ...overrides,
  };
}

export function makeRemoteLink(overrides = {}) {
  return {
    url: `${WIKI}/1010`,
    title: 'PAY-101 Checkout Spec',
    type: 'links to',
    id: 'remote-101',
    ...overrides,
  };
}

export function twoTicketScenario() {
  const pay101Spec = makeSpec({
    pageId: '1010',
    title: 'PAY-101 Checkout Spec (draft)',
    url: `${WIKI}/1010`,
    lastModified: '2026-11-01T00:00:00Z',
    excerpt: 'Retention is 90 days. Checkout must support card and wallet payments.',
  });

  const pay102Spec = makeSpec({
    pageId: '1020',
    title: 'PAY-102 Refund Notification Spec',
    url: `${WIKI}/1020`,
    lastModified: '2026-12-11T00:00:00Z',
    excerpt: 'Refund notifications update within 30 seconds. Confirmation appears within 3 seconds.',
  });

  const pay101 = makeIssue({
    key: 'PAY-101',
    id: '10101',
    summary: 'Checkout retry and retention rollout',
    descriptionText: '## Acceptance Criteria\n- Payments should be fast and easy\n- Failed payments show an error code and retry option\n\n## Scope\n- Card and wallet checkout\n- Retry and retention controls',
    status: 'In Progress',
    statusCategory: 'indeterminate',
    assignee: 'Alice',
    priority: 'High',
    labels: ['checkout'],
    created: '2026-11-20T00:00:00.000Z',
    updated: '2026-12-10T12:00:00.000Z',
    comments: [{
      id: 'c101',
      author: 'Alice',
      date: '2026-12-10T12:05:00.000Z',
      text: 'We decided to keep 30 days retention after legal review.',
      url: `${SITE}/browse/PAY-101?focusedCommentId=c101`,
    }],
    changelog: [
      {
        created: '2026-11-21T09:00:00.000Z',
        items: [{ field: 'status', fromString: 'To Do', toString: 'In Progress' }],
      },
      {
        created: '2026-12-10T12:00:00.000Z',
        items: [{ field: 'description', fromString: 'v1', toString: 'v2 — 30 day retention' }],
      },
    ],
  });

  const pay102 = makeIssue({
    key: 'PAY-102',
    id: '10202',
    summary: 'Refund notification improvements',
    descriptionText: '## Acceptance Criteria\n- Payment confirmation appears within 3 seconds of authorisation\n- Failed payments display a retry option\n- Refund status updates within 30 seconds',
    status: 'In Review',
    statusCategory: 'indeterminate',
    assignee: 'Bob',
    priority: 'High',
    labels: ['notifications'],
    created: '2026-12-10T00:00:00.000Z',
    updated: '2026-12-11T00:00:00.000Z',
    comments: [],
    changelog: [],
  });

  return {
    'PAY-101': {
      issue: pay101,
      specs: [pay101Spec],
      blockers: [makeBlocker()],
      prs: [makePullRequest()],
      remoteLinks: [makeRemoteLink()],
    },
    'PAY-102': {
      issue: pay102,
      specs: [pay102Spec],
      blockers: [],
      prs: [makePullRequest({ url: 'https://github.com/example/checkout/pull/102', title: 'Refund notification updates' })],
      remoteLinks: [makeRemoteLink({ url: `${WIKI}/1020`, title: 'PAY-102 Refund Notification Spec', id: 'remote-102' })],
    },
  };
}

export function buildTwoTicketPacks(settings = mergeSettings(null)) {
  const scenario = twoTicketScenario();
  const packs = {};

  for (const [issueKey, data] of Object.entries(scenario)) {
    const lastDescriptionChange = findLastDescriptionChange(data.issue.changelog, data.issue.created);
    const specs = annotateSpecStaleness(
      data.specs.map(spec => ({ ...spec })),
      data.issue,
      lastDescriptionChange,
      settings.staleDays,
    );

    packs[issueKey] = buildPack({
      issue: data.issue,
      remoteLinks: data.remoteLinks,
      prs: data.prs,
      specs,
      blockers: data.blockers,
      settings,
      detail: 'full',
    });
  }

  return packs;
}

export const seedTwoTickets = twoTicketScenario;