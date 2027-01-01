import { describe, expect, it } from 'vitest';
import record from './data/mir-withdrawals-2026-12-31.json';
import purposes from './data/early-treasury-purposes-2026-12-31.json';

const { entries } = record;
const byId = new Map(entries.map((entry) => [entry.id, entry]));
const sum = (values: string[]) =>
  values.reduce((total, value) => total + BigInt(value), 0n);
const treasury = entries.filter(({ pot }) => pot === 'treasury');
const transfers = treasury.filter(({ kind }) => kind === 'transfer');

describe('MIR withdrawals record', () => {
  it('covers the same 22 entries as the purposes', () => {
    expect(entries.map(({ id }) => id).sort()).toEqual(
      purposes.entries.map(({ id }) => id).sort(),
    );
    expect(treasury).toHaveLength(17);
  });

  it('adds up to the treasury total on the chain', () => {
    expect(sum(treasury.map(({ paid }) => paid))).toBe(302_274_674_814_947n);
    expect(
      treasury.reduce((total, { recipients }) => total + recipients.count, 0),
    ).toBe(121_598);
    expect(transfers).toHaveLength(9);
    expect(sum(transfers.map(({ paid }) => paid))).toBe(290_742_586_575_824n);
  });

  it('has the October 2021 payment to six wallets', () => {
    expect(byId.get('mir-reserves-298-transfer')).toMatchObject({
      paid: '318199980000000',
      recipients: { count: 6 },
      transactions: [
        {
          hash: '03b02cff29a5f2dfc827e00345eaab8b29a3d740e9878aa6e5dd2b52da0763c5',
        },
      ],
    });
  });

  it('marks only epoch 297 as a test', () => {
    expect(entries.filter(({ test }) => test).map(({ id }) => id)).toEqual([
      'mir-reserves-297-round',
    ]);
  });

  it.each(entries)('$id agrees with its transactions', (entry) => {
    const { transactions, notPaid, recipients, notes } = entry;
    expect(sum(transactions.map(({ paid }) => paid))).toBe(BigInt(entry.paid));
    expect(sum(transactions.map(({ certified }) => certified))).toBe(
      BigInt(entry.certified),
    );
    expect(BigInt(entry.paid) + BigInt(notPaid?.lovelace ?? 0)).toBe(
      BigInt(entry.certified),
    );
    expect(BigInt(recipients.smallest)).toBeLessThanOrEqual(
      BigInt(recipients.median),
    );
    expect(BigInt(recipients.median)).toBeLessThanOrEqual(
      BigInt(recipients.largest),
    );
    expect(
      notes.reduce((total, note) => total + note.transactions, 0),
    ).toBeLessThanOrEqual(transactions.length);
    expect(entry.spendableEpoch).toBe(entry.epoch + 1);
    expect(entry.signedBy.length).toBeGreaterThanOrEqual(5);
    const known = record.genesisKeys.map(({ hash }) => hash);
    expect(known).toEqual(expect.arrayContaining(entry.signedBy));
  });

  it('has one transaction in two entries, each with its own part', () => {
    const seen = entries.flatMap(({ id, transactions }) =>
      transactions.map((transaction) => ({ id, ...transaction })),
    );
    const shared = seen.filter(({ alsoIn }) => alsoIn);
    expect(shared).toEqual([
      expect.objectContaining({
        id: 'mir-treasury-278-round',
        alsoIn: 'mir-treasury-278-transfer',
        paid: '1076007467',
      }),
      expect.objectContaining({
        id: 'mir-treasury-278-transfer',
        alsoIn: 'mir-treasury-278-round',
        paid: '5368552000000',
      }),
    ]);
    expect(shared[0].hash).toMatch(/^67b355dc/);
    expect(new Set(seen.map(({ hash }) => hash)).size).toBe(seen.length - 1);
  });

  it('holds no address but those of the ten large payments', () => {
    const allowed = [...transfers, byId.get('mir-reserves-298-transfer')]
      .flatMap((entry) => entry?.wallets ?? [])
      .map(({ stakeAddress }) => stakeAddress);
    expect(new Set(allowed).size).toBe(8);
    const found = JSON.stringify(record).match(/(stake|addr)1[0-9a-z]+/g);
    expect(found?.sort()).toEqual(allowed.sort());
  });
});
