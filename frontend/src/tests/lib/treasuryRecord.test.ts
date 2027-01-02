import { describe, expect, test } from 'vitest';
import {
  entityBodyOfWorkSchema,
  type LinkedAward,
  type WorkAward,
} from '@/lib/entityBodyOfWork';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { fundedBefore, paidOf, treasuryRecord } from '@/lib/treasuryRecord';

const ref = (n: number) => `${String(n).padStart(64, '0')}#0`;
const ada = (value: string) => ({ currency: 'ADA', value });
const voted = ref(9);

function award(n: number, more: Partial<WorkAward> = {}): WorkAward {
  return {
    source: 'cardano-treasury',
    id: ref(n),
    round: { label: 'Cardano Budget 2026' },
    title: `Award ${n}`,
    record: { kind: 'governance-action', id: ref(n) },
    status: 'enacted',
    date: '2026-03-01',
    amount: { availability: 'published', meaning: 'withdrawn', ...ada('100') },
    shared: false,
    ...more,
  };
}
const unpublished = { availability: 'not published', meaning: 'withdrawn' };

describe('the treasury record of an entity', () => {
  test('counts only other treasury awards, and no shared one', () => {
    const record = treasuryRecord(
      [
        award(1, { amount: { ...award(1).amount, ...ada('100.25') } as never }),
        award(2, { amount: { ...award(2).amount, ...ada('0.75') } as never }),
        award(3, { shared: true }),
        award(4, { amount: unpublished as never }),
        award(5, { source: 'project-catalyst', shared: null }),
        award(9),
      ],
      // The list names an action by its transaction, and a page by its CIP-129 ID.
      canonicalGovernanceActionId(voted)!,
    );
    expect(record.earlier.map(({ id }) => id)).toEqual([1, 2, 3, 4].map(ref));
    expect(record.awarded).toEqual([ada('101')]);
    expect(record).toMatchObject({ counted: 2, shared: 1, notPublished: 1 });
  });

  test('works the percentage out only from awards with published payments', () => {
    const { paid, paymentsNotPublished } = treasuryRecord(
      [
        award(1, { reached: [ada('30')] }),
        award(2, { reached: [ada('18.6')] }),
        award(3, { date: '2025-08-01' }),
        award(4, { shared: true, date: '2026-01-01' }),
      ],
      voted,
    );
    expect(paid).toEqual([
      { ...ada('48.6'), share: { fraction: 0.24, count: 2, years: ['2026'] } },
    ]);
    expect(paymentsNotPublished).toEqual({ count: 1, years: ['2025'] });
  });

  test('counts awards instead of years when one year has both kinds, or a date is missing', () => {
    for (const other of [{}, { date: null }])
      expect(
        treasuryRecord(
          [award(1, { reached: [ada('50')] }), award(2, other)],
          voted,
        ),
      ).toMatchObject({
        paid: [{ share: { count: 1, years: null } }],
        paymentsNotPublished: { count: 1, years: null },
      });
  });

  test('keeps currencies apart and out of a percentage that would need a conversion', () => {
    const { paid, notCompared } = treasuryRecord(
      [
        award(1, { reached: [ada('25')] }),
        award(2, { reached: [{ currency: 'USDM', value: '70' }] }),
        award(3, { amount: unpublished as never, reached: [ada('5')] }),
      ],
      voted,
    );
    expect(paid).toEqual([
      { ...ada('30'), share: { fraction: 0.25, count: 1, years: null } },
      { currency: 'USDM', value: '70', share: null },
    ]);
    expect(notCompared).toBe(2);
  });

  test('says nothing was paid only when the chain says so', () => {
    expect(treasuryRecord([award(1)], voted).paid).toEqual([]);
    expect(
      treasuryRecord([award(1, { reached: [] })], voted).paid,
    ).toMatchObject([{ ...ada('0'), share: { fraction: 0 } }]);
    expect(paidOf(award(1))).toBeUndefined();
    expect(paidOf(award(1, { reached: [] }))).toEqual([ada('0')]);
    expect(
      paidOf(award(1, { reached: [], amount: unpublished as never })),
    ).toEqual([]);
  });

  test('never rounds a part up to the whole, or a payment down to nothing', () => {
    const share = (value: string) =>
      treasuryRecord([award(1, { reached: [ada(value)] })], voted).paid[0].share
        ?.fraction;
    expect(share('99.9')).toBe(0.99);
    expect(share('0.4')).toBe(0.004);
    expect(share('0.05')).toBe(0.0005);
    expect(share('0')).toBe(0);
    expect(share('29')).toBe(0.29);
  });
});

describe('work that was funded before', () => {
  const linked = (
    item: WorkAward,
    link: LinkedAward['link'],
    organisation: string | null = null,
  ) => ({ link, organisation, source: item.source, award: item });
  const repository = (name: string, more: object) => ({
    name,
    url: `https://github.com/${name}`,
    description: null,
    language: null,
    shared: false,
    missingSince: null,
    activity: null,
    awards: [],
    ...more,
  });
  const read = (repositories: object[], apps: object[] = []) =>
    entityBodyOfWorkSchema.parse({
      groups: [],
      repositories,
      awardsWithoutWork: [],
      apps,
      commits: null,
      sources: { funding: [], github: null, leaderboard: null },
    });
  const request = (link: string, organisation: string | null = null) => ({
    link,
    organisation,
    action: voted,
  });
  const earlier = [award(1)];
  const found = (...repositories: object[]) =>
    fundedBefore(read(repositories), earlier, voted).map(
      ({ name, link, award: { id } }) => [name, link, id],
    );

  test('needs a link to this action and to an earlier award', () => {
    expect(
      found(
        repository('a/both', {
          awards: [linked(award(1), 'confirmed')],
          requests: [request('confirmed')],
        }),
        repository('a/earlier', { awards: [linked(award(1), 'confirmed')] }),
        repository('a/now', { requests: [request('confirmed')] }),
      ),
    ).toEqual([['a/both', 'confirmed', ref(1)]]);
  });

  test('is confirmed only when both links are', () => {
    expect(
      found(
        repository('a/one', {
          awards: [linked(award(1), 'suggested')],
          requests: [request('confirmed')],
        }),
        repository('a/two', {
          awards: [linked(award(1), 'confirmed')],
          requests: [request('suggested')],
        }),
      ).map(([, link]) => link),
    ).toEqual(['suggested', 'suggested']);
  });

  test('finds an action that was enacted since, and ignores links to a whole organisation', () => {
    expect(
      found(
        repository('a/enacted', {
          awards: [
            linked(award(1), 'confirmed'),
            linked(award(9), 'confirmed'),
          ],
        }),
        repository('a/organisation', {
          awards: [linked(award(1), 'confirmed')],
          requests: [request('confirmed', 'a')],
        }),
      ).map(([name]) => name),
    ).toEqual(['a/enacted']);
  });

  test('tells two apps of the same name apart', () => {
    const app = (label: string, more: object) => ({
      label,
      shared: false,
      status: 'tracked',
      name: 'Kijani Swap',
      last30Days: null,
      last365Days: null,
      trend: [],
      awards: [],
      ...more,
    });
    const earlierLink = { awards: [linked(award(1), 'confirmed')] };
    const now = { requests: [request('confirmed')] };
    const ids = (...apps: object[]) =>
      fundedBefore(read([], apps), earlier, voted).map(({ id }) => id);
    expect(ids(app('swap-v1', earlierLink), app('swap-v2', now))).toEqual([]);
    expect(ids(app('swap-v1', { ...earlierLink, ...now }))).toEqual([
      'swap-v1',
    ]);
  });
});
