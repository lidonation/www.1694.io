import { beforeEach, expect, test, vi } from 'vitest';
import type { Grant } from '@/lib/grantRecord';
import type { MboGroupDetailResult } from '@/lib/mboGroupDetail';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { proposalDetailGraph } from '@/lib/proposalMetadata';
import grantFixture from '../../../cypress/fixtures/proposal-grant.json';
import proposalFixture from '../../../cypress/fixtures/proposal-detail.json';
import { detail as group } from '../components/mboDetailFixtures';

const loadGroup = vi.hoisted(() =>
  vi.fn<(slug: string) => Promise<MboGroupDetailResult>>(),
);
vi.mock('@/services/requests/getMboGroupDetail', () => ({
  loadMboGroupDetail: loadGroup,
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}));

const site = 'https://www.1694.io';
const grantRecord = grantFixture.record;
const id = `${site}/cardano-governance-proposals/${grantRecord.id}#proposal`;
const funding = {
  '@type': 'MonetaryGrant',
  name: '2024 Intersect community grants',
  funder: { '@type': 'Organization', name: 'Intersect (CDH grants)' },
  fundedItem: 'dcSpark',
};

/** The nodes a page publishes, read back from its JSON as a crawler does. */
async function published(
  envelope: unknown,
  { routeId = grantRecord.id, sourceFailed = false } = {},
) {
  const value = { ...detailFromEnvelope(envelope)!, sourceFailed };
  const graph = await proposalDetailGraph('de', routeId, {
    status: 'found',
    value,
  });
  if (!graph) return null;
  const [webpage, , proposal] = JSON.parse(JSON.stringify(graph))['@graph'];
  return { webpage, proposal };
}

const withGrant = (changes: Record<string, unknown>) => ({
  record: { ...grantRecord, ...changes },
});

const inState = (state: Grant['status']['state']) =>
  withGrant({ grant: { ...grantRecord.grant, status: { text: 'x', state } } });

beforeEach(() => {
  loadGroup.mockReset();
  loadGroup.mockImplementation(async (slug) => ({
    status: 'ok',
    detail: group(slug),
  }));
});

test('an awarded grant names the proposal, who submitted it and who funded it', async () => {
  const page = await published(grantFixture);
  expect(page?.webpage.mainEntity).toEqual({ '@id': id });
  expect(page?.proposal).toStrictEqual({
    '@type': 'CreativeWork',
    '@id': id,
    name: grantRecord.title,
    creator: {
      '@id': `${site}/cardano-treasury-funded-entities/dcspark#entity`,
    },
    mentions: { '@id': `${site}/cardano-mbos-groups/intersect#group` },
    funding: {
      ...funding,
      amount: { '@type': 'MonetaryAmount', currency: 'ADA', value: 70000 },
    },
  });
});

test('a proposal without an entity, a readable group or a grant leaves them out', async () => {
  loadGroup.mockResolvedValue({ status: 'failed' });
  const page = await published(proposalFixture, { routeId: '20' });
  expect(page?.proposal).toStrictEqual({
    '@type': 'CreativeWork',
    '@id': `${site}/cardano-governance-proposals/20#proposal`,
    name: 'Libraries for all',
  });
});

test('a proposal known only from its source document is still described', async () => {
  const page = await published(
    {
      data: {
        attributes: {
          bd_proposal_detail: {
            data: { attributes: { proposal_name: 'Only a document' } },
          },
        },
      },
    },
    { routeId: '0021' },
  );
  expect(page?.proposal).toStrictEqual({
    '@type': 'CreativeWork',
    '@id': `${site}/cardano-governance-proposals/21#proposal`,
    name: 'Only a document',
  });
  expect(loadGroup).not.toHaveBeenCalled();
});

test('a proposal opened under an older ID keeps one @id', async () => {
  const page = await published(grantFixture, { routeId: '77' });
  expect(page?.webpage['@id']).toBe(
    `${site}/de/cardano-governance-proposals/77`,
  );
  expect(page?.webpage.mainEntity).toEqual({ '@id': id });
});

test("a group linked to an entity is referred to by the entity's @id", async () => {
  const { identity, ...rest } = group('intersect');
  const { slug, name, kind, kindLabel, identitySource } = identity;
  loadGroup.mockResolvedValue({
    status: 'ok',
    detail: {
      ...rest,
      identity: {
        variant: 'entity-linked',
        slug,
        name,
        kind,
        kindLabel,
        identitySource,
        entity: {
          slug: 'intersect-mbo',
          href: '/cardano-treasury-funded-entities/intersect-mbo',
        },
      },
    },
  });
  const page = await published(grantFixture);
  expect(page?.proposal.mentions).toEqual({
    '@id': `${site}/cardano-treasury-funded-entities/intersect-mbo#entity`,
  });
});

test.each(['awarded', 'in-progress', 'complete', 'closed'] as const)(
  'a grant that is %s was awarded',
  async (state) => {
    const page = await published(inState(state));
    expect(page?.proposal.funding).toMatchObject(funding);
  },
);

test('a grant in an unknown state is not published as awarded', async () => {
  const page = await published(inState('unknown'));
  expect(page?.proposal).not.toHaveProperty('funding');
});

test.each(['N/A', '(not published)'])(
  'a grantee the source gives as %s is left out',
  async (grantee) => {
    const page = await published(
      withGrant({ grant: { ...grantRecord.grant, grantee } }),
    );
    const { fundedItem: _, ...unnamed } = funding;
    expect(page?.proposal.funding).toStrictEqual({
      ...unnamed,
      amount: { '@type': 'MonetaryAmount', currency: 'ADA', value: 70000 },
    });
  },
);

test('a grant block on another kind of record is not published', async () => {
  const page = await published(withGrant({ kind: 'proposal' }));
  expect(page?.proposal).not.toHaveProperty('funding');
});

test('a requested amount is never published, with or without a grant', async () => {
  const requested = { availability: 'reported', value: 987654, unit: 'ADA' };
  const missing = { availability: 'not published', reason: 'Not stated.' };
  const granted = await published(withGrant({ requested, awarded: missing }));
  expect(granted?.proposal.funding).toStrictEqual(funding);
  expect(JSON.stringify(granted)).not.toContain('987654');
  const asked = await published({
    record: { ...proposalFixture.record, group: grantRecord.group, requested },
  });
  expect(JSON.stringify(asked)).not.toContain('987654');
});

test('a proposal whose source failed publishes nothing and reads no group', async () => {
  expect(await published(grantFixture, { sourceFailed: true })).toBeNull();
  expect(loadGroup).not.toHaveBeenCalled();
});
