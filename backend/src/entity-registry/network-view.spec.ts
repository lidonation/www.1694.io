import { describe, expect, it } from 'vitest';
import { networkView, type NetworkRecords } from './network-view';
import type { EntityAward } from './entity-awards.contract';
import type { FunderNode, RelatedLink } from './network-view.contract';

const urlsOf = (evidence: string) => {
  const entity = (id: string) => ({
    id,
    slug: id,
    name: id,
    kind: 'company',
    status: 'unclaimed',
    groups: [],
  });
  const records: NetworkRecords = {
    entities: [entity('a'), entity('b')],
    relationships: [
      {
        entityId: 'a',
        ofEntityId: 'b',
        kind: 'parent',
        startedOn: null,
        endedOn: null,
        source: { basis: 'public_record', recordedOn: '2026-12-31', evidence },
      },
    ],
    people: [],
  };
  const nothing = { reads: [], administered: [], unavailable: [] };
  const { links } = networkView(
    records,
    new Map([
      ['a', nothing],
      ['b', nothing],
    ]),
    new Map(),
  );
  return (links[0] as RelatedLink).source.urls;
};

it.each([
  ['Named at https://example.test/team.', 'https://example.test/team'],
  ['On its page (https://example.test/team).', 'https://example.test/team'],
  ['See https://example.test/A_(b).', 'https://example.test/A_(b)'],
  ['An article (https://example.test/A_(b)).', 'https://example.test/A_(b)'],
])('reads the address in "%s"', (evidence, address) => {
  expect(urlsOf(evidence)).toEqual([address]);
});

describe('what a funding source gave', () => {
  const award = (
    id: string,
    value: string | null,
    more: Partial<EntityAward> = {},
  ): EntityAward => ({
    source: 'amaru',
    id,
    round: null,
    title: null,
    record: { kind: 'proposal', id },
    status: 'paid',
    date: null,
    amount: value
      ? { availability: 'published', meaning: 'paid', currency: 'ADA', value }
      : { availability: 'not published', meaning: 'paid' },
    shared: false,
    ...more,
  });
  const funderOf = (
    a: EntityAward[],
    b: EntityAward[],
    unavailable: 'amaru'[] = [],
  ) => {
    const records: NetworkRecords = {
      entities: ['a', 'b'].map((id) => ({
        id,
        slug: id,
        name: id,
        kind: 'company',
        status: 'unclaimed',
        groups: [],
      })),
      relationships: [],
      people: [],
    };
    const reads = (awards: EntityAward[]) => ({
      reads: awards.length
        ? [{ source: 'amaru' as const, readAt: '2026-12-31', awards }]
        : [],
      administered: [],
      unavailable,
    });
    return networkView(
      records,
      new Map([
        ['a', reads(a)],
        ['b', reads(b)],
      ]),
      new Map(),
    ).nodes.find((node): node is FunderNode => node.id === 'funder:amaru');
  };

  it('counts an award of two entities once, and adds no two currencies', () => {
    const team = award('team', '100', { shared: true });
    const usdm = award('usdm', '7.5', { date: '2026-01-02' });
    usdm.amount = {
      availability: 'published',
      meaning: 'paid',
      currency: 'USDM',
      value: '7.5',
    };
    expect(funderOf([team, usdm], [team, award('own', '20.25')])).toMatchObject(
      {
        awards: 3,
        totals: [
          { meaning: 'paid', currency: 'ADA', value: '120.25' },
          { meaning: 'paid', currency: 'USDM', value: '7.5' },
        ],
        notPublished: 0,
        undated: 2,
      },
    );
  });

  it('counts an amount that is not published, and never as 0', () => {
    expect(funderOf([award('quiet', null)], [])).toMatchObject({
      awards: 1,
      totals: [],
      notPublished: 1,
    });
  });

  it('gives no figure when it could not be read', () => {
    const funder = funderOf([], [], ['amaru']);
    expect(funder.awards).toBeNull();
    expect(funder).not.toHaveProperty('totals');
    expect(funder).not.toHaveProperty('undated');
  });
});
