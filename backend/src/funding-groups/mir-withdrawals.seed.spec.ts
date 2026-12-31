import { describe, expect, it } from 'vitest';
import {
  type MirWithdrawal,
  potTotal,
} from '../actions-proposals/mir-withdrawal.contract';
import {
  proposalFunding,
  requestedFigure,
} from '../actions-proposals/proposal-funding';
import {
  type ProposalListRow,
  proposalListRowSchema,
} from '../actions-proposals/proposal-list.contract';
import labels from '../treasury-matches/data/early-treasury-purposes-2026-12-31.json';
import withdrawals from '../treasury-matches/data/mir-withdrawals-2026-12-31.json';
import catalogue from './data/catalogue-v3.json';
import groupFile from './data/mir-withdrawals-group-2026-12-31.json';
import { validateCatalogue } from './funding-groups.seed';
import { mirWithdrawalCatalogue } from './mir-withdrawal-group';

const { groups, cycles } = mirWithdrawalCatalogue(groupFile, withdrawals);
const [group] = groups;
const rowsOf = (slug: string) =>
  cycles.find((cycle) => cycle.slug === slug).proposalList.rows;
const rows = cycles.flatMap((cycle) => cycle.proposalList.rows);
const byId = (id: string) => rows.find((row) => row.id === id);

describe('MIR withdrawals seed (#935)', () => {
  it('has a cycle for each year and one for the reserves', () => {
    expect(
      cycles.map(({ slug, proposalList, startDate, endDate }) => [
        slug,
        proposalList.rows.length,
        startDate,
        endDate,
      ]),
    ).toEqual([
      ['reserves', 5, '2020-07-30', '2021-10-23'],
      ['2021', 7, '2021-01-11', '2021-11-04'],
      ['2022', 6, '2022-02-10', '2022-11-08'],
      ['2023', 2, '2023-05-02', '2023-10-09'],
      ['2024', 2, '2024-03-06', '2024-07-03'],
    ]);
    expect(rows.map(({ id }) => id).sort()).toEqual(
      labels.entries.map(({ id }) => id).sort(),
    );
  });

  it('adds up to the treasury total of the chain, without the reserves', () => {
    expect(potTotal(rows, 'treasury')).toEqual({
      paid: '302274674814947',
      withdrawals: 17,
    });
    expect(
      ['2021', '2022', '2023', '2024'].map(
        (slug) => potTotal(rowsOf(slug), 'treasury').paid,
      ),
    ).toEqual([
      '7954945141904',
      '81108324809660',
      '58931404863383',
      '154280000000000',
    ]);
    expect(potTotal(rowsOf('reserves'), 'treasury')).toEqual({
      paid: '0',
      withdrawals: 0,
    });
  });

  it('counts the test payment nowhere', () => {
    expect(byId('mir-reserves-297-round').mirWithdrawal.test).toBe(true);
    const reserves = rowsOf('reserves').filter(
      (row) => !row.mirWithdrawal.test,
    );
    expect(reserves).toHaveLength(4);
    expect(potTotal(rows, 'reserves')).toEqual({
      paid: String(
        reserves.reduce((sum, r) => sum + BigInt(r.mirWithdrawal.paid), 0n),
      ),
      withdrawals: 4,
    });
  });

  it('is a historical record beside the other groups, not an organisation', () => {
    expect(group).toMatchObject({
      kindLabel: 'Historical record',
      officialUrl: null,
      logo: null,
      participation: null,
      mechanism: {
        kind: 'genesis-keys',
        title: 'Approved by genesis keys, no governance vote',
      },
    });
    const beside = (change: object) => () =>
      validateCatalogue({
        groups: [...catalogue.groups, { ...group, ...change }],
        cycles,
      });
    expect(beside({})).not.toThrow();
    for (const wrong of [
      { officialUrl: 'https://example.org' },
      { fundingModel: 'per-proposal', fundingModelReason: null },
      { fundingModelReason: null },
      { mechanism: null },
      { mechanism: { ...group.mechanism, kind: 'committee' } },
    ])
      expect(beside(wrong)).toThrow();
    // Only such a record may do without an official site.
    const [first, ...others] = catalogue.groups;
    expect(() =>
      validateCatalogue({
        groups: [{ ...first, officialUrl: null }, ...others],
        cycles: [],
      }),
    ).toThrow(/official site/);
  });

  it('has neutral titles, and no purpose or source of its own', () => {
    expect(
      [
        'mir-treasury-495-transfer',
        'mir-treasury-374-round',
        'mir-reserves-298-transfer',
      ].map((id) => byId(id).title),
    ).toEqual([
      'Transfer, epoch 495',
      'Small payments, epoch 374',
      'Payments to six wallets, epoch 298',
    ]);
    for (const { purpose } of labels.entries)
      if (purpose) expect(JSON.stringify(cycles)).not.toContain(purpose);
  });

  it('names no wallet of a small payment, or of the reserves outside epoch 298', () => {
    const listing = rows.filter((row) => /stake1/.test(JSON.stringify(row)));
    expect(listing.map(({ id }) => id).sort()).toEqual(
      rows
        .filter(({ mirWithdrawal: w }) => w.kind === 'transfer')
        .map(({ id }) => id)
        .sort(),
    );
    expect(listing).toHaveLength(10);
  });

  it('has figures that do not apply, instead of unpublished ones', () => {
    const row = byId('mir-treasury-495-transfer');
    expect(requestedFigure(row)).toEqual(row.requested);
    expect(proposalFunding(row, null)).toEqual({
      requested: { availability: 'not applicable' },
      awarded: { availability: 'not applicable' },
      distributed: { availability: 'not applicable' },
    });
  });
});

describe('a refused MIR withdrawal', () => {
  const row = byId('mir-treasury-242-round');
  const refused = (change: Partial<ProposalListRow>) =>
    !proposalListRowSchema.safeParse({ ...row, ...change }).success;
  const refusedBlock = (change: Partial<MirWithdrawal>) =>
    refused({ mirWithdrawal: { ...row.mirWithdrawal, ...change } });

  it('has no transactions, no certified amount or no paid amount', () => {
    expect(refused({})).toBe(false);
    expect(refusedBlock({ transactions: [] })).toBe(true);
    for (const key of ['transactions', 'certified', 'paid'] as const)
      expect(refusedBlock({ [key]: undefined }), key).toBe(true);
    expect(refusedBlock({ paid: '0' })).toBe(true);
    expect(() =>
      mirWithdrawalCatalogue(groupFile, {
        ...withdrawals,
        entries: withdrawals.entries.map((entry, i) =>
          i ? entry : { ...entry, transactions: undefined },
        ),
      }),
    ).toThrow('1 MIR withdrawals have no transaction');
  });

  it('can miss any other fact', () => {
    expect(
      refusedBlock({
        spendableEpoch: null,
        recipients: null,
        potBalance: { before: null, after: null },
        notes: [],
        signedBy: [],
      }),
    ).toBe(false);
  });

  it('has a vote, a proposer or a requested amount', () => {
    const source = {
      name: 'Koios',
      url: 'https://api.koios.rest',
      readAt: '2026-12-31',
    };
    const amount = {
      availability: 'measured',
      value: 1,
      unit: 'ADA',
      source,
      mark: 'verified',
      note: 'An amount',
    } as const;
    for (const change of [
      { poll: { yesShare: 60, responses: 5 } },
      {
        vendor: { value: 'Somebody', source, mark: 'reported', note: 'A name' },
      },
      { requested: amount },
      { awarded: amount },
      { paid: amount },
      { reportedFigures: { paid: amount } },
      { recipientAddress: 'stake1abc' },
      { kind: 'proposal' as const },
    ])
      expect(refused(change), Object.keys(change)[0]).toBe(true);
  });

  it('has parts that do not add up, a wallet of a small payment, or the ID of another', () => {
    const { transactions, notPaid } = row.mirWithdrawal;
    expect(refusedBlock({ transactions: transactions.slice(1) })).toBe(true);
    expect(
      refusedBlock({ transactions: [...transactions, transactions[0]] }),
    ).toBe(true);
    expect(refusedBlock({ notPaid: null })).toBe(true);
    expect(refusedBlock({ notPaid: { ...notPaid, lovelace: '1' } })).toBe(true);
    expect(
      refusedBlock({
        wallets: [{ stakeAddress: 'stake1abc', paid: row.mirWithdrawal.paid }],
      }),
    ).toBe(true);
    expect(refused({ id: 'mir-treasury-247-round' })).toBe(true);
  });

  it('is outside the record, or an ordinary row has a figure that does not apply', () => {
    expect(refused({ mirWithdrawal: undefined })).toBe(true);
    expect(() =>
      validateCatalogue({
        groups: catalogue.groups,
        cycles: [{ ...cycles[1], groupSlug: 'amaru' }],
      }),
    ).toThrow(/historical record/);
    expect(() =>
      validateCatalogue({
        groups,
        cycles: [{ ...cycles[1], round: 'vote' }],
      }),
    ).toThrow(/no vote/);
  });
});
