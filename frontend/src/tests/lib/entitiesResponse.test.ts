import { expect, test } from 'vitest';
import { entitiesResponse } from '@/lib/entitiesResponse';

const source = { kind: 'on chain', readAt: '2026-12-02' };
const row = {
  slug: 'sample-entity',
  name: 'Sample entity',
  kind: 'company',
  status: 'unclaimed',
  logoAllowed: false,
  logo: null,
  governanceActionsCount: 2,
  offChainProposalsCount: 3,
  awarded: { kind: 'zero', amount: '0', source },
};
const page = {
  data: [row],
  totalEntities: 512,
  totalItems: 512,
  currentPage: 1,
  itemsPerPage: 24,
  totalPages: 22,
  readAt: source.readAt,
  updatedAt: '2026-12-02T00:00:00Z',
  epoch: null,
  chainEpoch: 500,
  stale: null,
};
test('accepts public directory and all headline figure variants without coercing missing into zero', () => {
  for (const awarded of [
    row.awarded,
    { kind: 'amount', amount: '12345678901234567890', source },
    { kind: 'not published' },
    { kind: 'not attributable', reason: 'shared-between-entities' },
    { kind: 'on group page', groups: ['intersect'] },
  ]) {
    expect(
      entitiesResponse.parse({ ...page, data: [{ ...row, awarded }] }).data[0]
        .awarded,
    ).toEqual(awarded);
  }
});
test('refuses malformed public rows and unsafe pagination', () => {
  for (const change of [
    { slug: '../edit' },
    { kind: 'unknown' },
    { status: 'pending' },
    { awarded: { kind: 'amount', amount: '-1', source } },
    {
      logo: {
        light: 'javascript:alert(1)',
        dark: 'https://example.com/logo.svg',
        icon: null,
      },
    },
  ])
    expect(
      entitiesResponse.safeParse({ ...page, data: [{ ...row, ...change }] })
        .success,
    ).toBe(false);
  expect(
    entitiesResponse.safeParse({ ...page, itemsPerPage: 25 }).success,
  ).toBe(false);
  expect(entitiesResponse.safeParse({ ...page, totalItems: -1 }).success).toBe(
    false,
  );
});

test('matches the backend calendar dates and permissioned local logo paths', () => {
  const logo = {
    light: '/images/funding-groups/intersect.svg',
    dark: '/images/funding-groups/intersect-dark.svg',
    icon: null,
  };
  expect(
    entitiesResponse.parse({
      ...page,
      data: [
        {
          ...row,
          logoAllowed: true,
          logo,
          awarded: {
            kind: 'amount',
            amount: '1',
            source: { kind: 'entity', recordedOn: '2026-12-02' },
          },
        },
      ],
    }).data[0].logo,
  ).toEqual({ ...logo, plate: 'light' });
});

test('reads the table columns of the API, and rows of an older API without them', () => {
  const columns = {
    actionsReceivedCount: 1,
    actionsAdministeredCount: 0,
    paidTotals: { totals: [{ ticker: 'USDM', amount: '791390.75' }] },
    fundingSources: ['amaru', 'project-catalyst'],
    unavailableSources: ['project-catalyst'],
    lastAwardDate: null,
  };
  const read = (extra: object) =>
    entitiesResponse.parse({ ...page, data: [{ ...row, ...extra }] }).data[0];
  expect(read(columns)).toMatchObject(columns);
  expect(read({ lastAwardDate: '2026-12-11' }).lastAwardDate).toBe(
    '2026-12-11',
  );
  expect(read({})).not.toHaveProperty('actionsReceivedCount');
});
