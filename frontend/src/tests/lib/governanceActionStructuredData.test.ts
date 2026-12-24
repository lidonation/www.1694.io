import { expect, test } from 'vitest';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import {
  governanceActionNodeId,
  governanceActionPageGraph,
} from '@/lib/governanceActionStructuredData';
import {
  governanceActionDetailRecord,
  type GovernanceActionDetailRecord,
} from '@/services/requests/governanceActionDetail.contract';

const complete = governanceActionDetailRecord.parse({
  ...fixture.record,
  title: ' Fund the treasury audit ',
  anchor: {
    ...fixture.record.anchor,
    abstract:
      'Pays for **one** [audit](https://audit.example) of\n\n`treasury_v2`.',
  },
});
const { id } = complete;
const nodeId = `https://www.1694.io/cardano-governance-actions/${id}#action`;
const url = `https://www.1694.io/en/cardano-governance-actions/${id}`;
const trail = [
  { label: 'Home', href: '/' },
  { label: 'Proposals' },
  { label: 'Fund the treasury audit' },
];
const labels = { type: 'Info action', status: 'Voting open' };

const nodes = (
  record: Partial<GovernanceActionDetailRecord> = {},
  badges: Parameters<typeof governanceActionPageGraph>[0]['labels'] = labels,
) =>
  governanceActionPageGraph({
    locale: 'en',
    indexable: true,
    result: { kind: 'ok', data: { ...complete, ...record } },
    labels: badges,
    trail,
  })?.['@graph'];

test('an action page describes the action as a creative work', () => {
  // toStrictEqual tells an omitted field from an undefined one, and proves that
  // no vote tally, author or publisher is published.
  expect(nodes()).toStrictEqual([
    {
      '@type': 'WebPage',
      '@id': url,
      url,
      name: 'Fund the treasury audit',
      breadcrumb: { '@id': `${url}#breadcrumbs` },
      mainEntity: { '@id': nodeId },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumbs`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: 'https://www.1694.io/en',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Fund the treasury audit',
          item: url,
        },
      ],
    },
    {
      '@type': 'CreativeWork',
      '@id': nodeId,
      name: 'Fund the treasury audit',
      identifier: id,
      abstract: 'Pays for one audit of treasury_v2.',
      datePublished: '2025-07-18T00:00:00.000Z',
      additionalType: 'Info action',
      creativeWorkStatus: 'Voting open',
    },
  ]);
});

test('an action that published no title keeps its ID and chain facts', () => {
  for (const title of [null, '  ']) {
    const [page, , action] = nodes({
      title,
      anchor: { ...complete.anchor, abstract: null },
    }) ?? [{}, {}, {}];
    expect(page).not.toHaveProperty('name');
    expect(action).toStrictEqual({
      '@type': 'CreativeWork',
      '@id': nodeId,
      identifier: id,
      datePublished: '2025-07-18T00:00:00.000Z',
      additionalType: 'Info action',
      creativeWorkStatus: 'Voting open',
    });
  }
});

test('a title and abstract are published only when they match the on-chain hash', () => {
  for (const state of ['unreachable', 'mismatch', null] as const) {
    const [page, , action] = nodes({
      anchor: { ...complete.anchor, state },
    }) ?? [{}, {}, {}];
    // The page keeps the title it shows; unreachable metadata has none to show.
    if (state === 'unreachable') expect(page).not.toHaveProperty('name');
    else expect(page).toHaveProperty('name', 'Fund the treasury audit');
    expect(action).toHaveProperty('identifier', id);
    expect(action).not.toHaveProperty('name');
    expect(action).not.toHaveProperty('abstract');
  }
});

test('unknown chain facts and a status that may be out of date are left out', () => {
  const [, , action] = nodes(
    { type: null, submissionDate: null, stale: true },
    { ...labels, type: null },
  ) ?? [{}, {}, {}];
  expect(action).toStrictEqual({
    '@type': 'CreativeWork',
    '@id': nodeId,
    name: 'Fund the treasury audit',
    identifier: id,
    abstract: 'Pays for one audit of treasury_v2.',
  });
});

test('every form of an action ID names the same action', () => {
  expect(governanceActionNodeId(id)).toBe(nodeId);
  expect(governanceActionNodeId(`${'ab'.repeat(32)}#0`)).toBe(nodeId);
  expect(governanceActionNodeId('not-an-action')).toBeNull();
});

test('a failed read, a missing action and a noindex page publish nothing', () => {
  const input = { locale: 'en', indexable: true, labels, trail } as const;
  for (const kind of ['not-found', 'unavailable'] as const)
    expect(
      governanceActionPageGraph({ ...input, result: { kind } }),
    ).toBeNull();
  expect(
    governanceActionPageGraph({
      ...input,
      indexable: false,
      result: { kind: 'ok', data: complete },
    }),
  ).toBeNull();
});
