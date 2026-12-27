import { expect, test } from 'vitest';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import {
  governanceActionNodeId,
  governanceActionPageGraph,
} from '@/lib/governanceActionStructuredData';
import { actionTypes } from '@/lib/governanceActionParams';
import { actionTypeNodeId } from '@/lib/webpageStructuredData';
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
const infoType = {
  '@type': 'CategoryCode',
  '@id':
    'https://www.1694.io/learn/cardano-governance-action-types#info' as const,
  name: 'Info action',
};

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

test('an action page describes the action as a legal document of Cardano', () => {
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
      '@type': 'Legislation',
      '@id': nodeId,
      name: 'Fund the treasury audit',
      identifier: id,
      abstract: 'Pays for one audit of treasury_v2.',
      datePublished: '2025-07-18T00:00:00.000Z',
      legislationIdentifier: id,
      legislationType: infoType,
      legislationJurisdiction: 'Cardano',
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
      '@type': 'Legislation',
      '@id': nodeId,
      identifier: id,
      datePublished: '2025-07-18T00:00:00.000Z',
      legislationIdentifier: id,
      legislationType: infoType,
      legislationJurisdiction: 'Cardano',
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
    '@type': 'Legislation',
    '@id': nodeId,
    name: 'Fund the treasury audit',
    identifier: id,
    abstract: 'Pays for one audit of treasury_v2.',
    legislationIdentifier: id,
    legislationJurisdiction: 'Cardano',
  });
});

test('legal force is stated only when the record settles it', () => {
  const force = (record: Partial<GovernanceActionDetailRecord>) =>
    nodes({ type: 'treasury-withdrawal', ...record })?.at(-1)
      ?.legislationLegalForce;
  for (const status of ['voting', 'ratified', 'expired', 'dropped'] as const)
    expect(force({ status })).toBe('https://schema.org/NotInForce');
  for (const [state, published] of [
    ['in_force', 'InForce'],
    ['partially_in_force', 'PartiallyInForce'],
    ['not_in_force', 'NotInForce'],
  ] as const) {
    const enacted: Partial<GovernanceActionDetailRecord> = {
      status: 'enacted',
      force: { state, replacedBy: [], replaces: [] },
    };
    expect(force(enacted)).toBe(`https://schema.org/${published}`);
    expect(force({ ...enacted, stale: true })).toBeUndefined();
  }
  // A paid withdrawal, an unknown answer, and a record from an older API.
  expect(force({ status: 'enacted', force: null })).toBeUndefined();
  expect(force({ status: 'enacted', force: undefined })).toBeUndefined();
  expect(force({ type: 'info' })).toBeUndefined();
  expect(force({ type: null })).toBeUndefined();
  expect(force({ stale: true })).toBeUndefined();
});

test('an enacted action refers to the ones it replaced, wholly or in part', () => {
  const [whole, part] = [
    'gov_action1cadmygtqv6r64pvwezw859wg36wpwp209cz94cc7ej9fdp7dyphqq58n5ur',
    'gov_action1eqhnsdyf3exhp5mqt7sdjtl7xy69wqg8tvg854psns2jt72cra3qqrcnr8r',
  ];
  const action = nodes({
    type: 'parameter-change',
    status: 'enacted',
    force: {
      state: 'in_force',
      replacedBy: [],
      replaces: [
        { id: whole, title: null, effect: 'repeals' },
        { id: part, title: null, effect: 'amends' },
      ],
    },
  })?.at(-1);
  expect(action).toMatchObject({
    legislationRepeals: [{ '@id': governanceActionNodeId(whole) }],
    legislationAmends: [{ '@id': governanceActionNodeId(part) }],
  });
});

test('an action gives the days it was ratified and enacted, never an expected one', () => {
  const { lifecycle } = complete;
  const ratification = { epoch: 580, date: '2025-09-06T21:44:51.000Z' };
  const enactment = { epoch: 581, date: '2025-09-11T21:44:51.000Z' };
  const enacted = nodes({
    status: 'enacted',
    lifecycle: { ...lifecycle, ratification, enactment },
  })?.at(-1);
  expect(enacted).toMatchObject({
    legislationDate: '2025-09-06',
    legislationDateOfApplicability: '2025-09-11',
  });
  const ratified = nodes({
    status: 'ratified',
    lifecycle: { ...lifecycle, ratification, expectedEnactment: enactment },
  })?.at(-1);
  expect(ratified).toHaveProperty('legislationDate', '2025-09-06');
  expect(ratified).not.toHaveProperty('legislationDateOfApplicability');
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

test('the type points at its own definition, in the words of the badge', () => {
  for (const type of actionTypes) {
    const action = nodes({ type }, { ...labels, type: `Badge of ${type}` });
    expect(action?.at(-1)).toHaveProperty('legislationType', {
      '@type': 'CategoryCode',
      '@id': actionTypeNodeId(type),
      name: `Badge of ${type}`,
    });
  }
  expect(new Set(actionTypes.map(actionTypeNodeId)).size).toBe(
    actionTypes.length,
  );
  // Without a type there is no badge, and nothing to point at.
  expect(
    nodes({ type: null }, { ...labels, type: null })?.at(-1),
  ).not.toHaveProperty('legislationType');
});
