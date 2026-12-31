import { Encoder } from 'cbor';
import { describe, expect, it } from 'vitest';
import transaction409 from './data/mir-transaction-epoch-409.fixture.json';
import {
  buildMirWithdrawals,
  differingEntries,
  genesisKeys,
  readMirTransaction,
  type MirChainData,
} from './mir-withdrawals';

const million = 1_000_000_000_000n;
const signedBy = ['a', 'b', 'c', 'd', 'e'];

const chain = (
  pot: 'treasury' | 'reserves',
  epoch: number,
  transactions: Record<string, [address: string, lovelace: bigint][]>,
  paid: Record<string, bigint>,
): MirChainData => ({
  certified: Object.entries(transactions).flatMap(([txHash, payments]) =>
    payments.map(([stakeAddress, lovelace]) => ({
      pot,
      epoch,
      txHash,
      stakeAddress,
      lovelace,
    })),
  ),
  paid: Object.entries(paid).map(([stakeAddress, lovelace]) => ({
    pot,
    epoch,
    stakeAddress,
    lovelace,
  })),
  transactions: Object.entries(transactions).map(([hash, payments], index) => ({
    hash,
    epoch,
    blockHeight: index,
    time: `2021-01-0${index + 1}T00:00:00Z`,
    pot,
    certificates: 1,
    certified: payments.reduce((sum, [, lovelace]) => sum + lovelace, 0n),
    note: null,
    signedBy,
  })),
  deregistered: new Set(['gone']),
  openingBalances: { [epoch]: { treasury: '9', reserves: '8' } },
});

describe('buildMirWithdrawals', () => {
  it('splits a transaction that holds a transfer and small payments', () => {
    const [round, transfer] = buildMirWithdrawals(
      chain(
        'treasury',
        278,
        {
          both: [
            ['big', million],
            ['x', 5n],
          ],
          small: [['y', 8n]],
        },
        { big: million, x: 5n, y: 8n },
      ),
    );
    expect(transfer).toMatchObject({
      id: 'mir-treasury-278-transfer',
      spendableEpoch: 279,
      paid: '1000000000000',
      wallets: [{ stakeAddress: 'big', paid: '1000000000000' }],
      transactions: [{ hash: 'both', paid: '1000000000000', alsoIn: round.id }],
    });
    expect(round).toMatchObject({
      id: 'mir-treasury-278-round',
      paid: '13',
      recipients: { count: 2, smallest: '5', median: '6', largest: '8' },
      transactions: [
        { hash: 'both', paid: '5', alsoIn: transfer.id },
        { hash: 'small', paid: '8' },
      ],
    });
    expect(round).not.toHaveProperty('wallets');
    expect(JSON.stringify(round)).not.toMatch(/"[xy]"/);
  });

  it('counts only the later certificate of an address certified twice', () => {
    const [entry] = buildMirWithdrawals(
      chain('reserves', 285, { one: [['x', 7n]], two: [['x', 3n]] }, { x: 3n }),
    );
    expect(entry).toMatchObject({
      certified: '10',
      paid: '3',
      notPaid: { reason: 'replaced', payments: 1, lovelace: '7' },
      recipients: { count: 1 },
      transactions: [
        { hash: 'one', certified: '7', paid: '0' },
        { hash: 'two', certified: '3', paid: '3' },
      ],
    });
  });

  it('keeps a payment that a deregistered address did not get apart', () => {
    const data = chain(
      'treasury',
      300,
      {
        one: [
          ['gone', 7n],
          ['x', 3n],
        ],
      },
      { x: 3n },
    );
    expect(buildMirWithdrawals(data)[0]).toMatchObject({
      certified: '10',
      paid: '3',
      notPaid: { reason: 'deregistered', payments: 1, lovelace: '7' },
      recipients: { count: 1, smallest: '3' },
    });
    expect(() =>
      buildMirWithdrawals({ ...data, deregistered: new Set() }),
    ).toThrow('without a reason');
  });

  it('never splits the reserves, and records no wallet of a large reward', () => {
    const [entry, ...rest] = buildMirWithdrawals(
      chain(
        'reserves',
        271,
        {
          one: [
            ['big', million],
            ['x', 3n],
          ],
        },
        { big: million, x: 3n },
      ),
    );
    expect(rest).toEqual([]);
    expect(entry.id).toBe('mir-reserves-271-round');
    expect(JSON.stringify(entry)).not.toContain('"big"');
  });

  it('leaves a balance that is not on record empty', () => {
    const [entry] = buildMirWithdrawals(
      chain('reserves', 208, { one: [['x', 3n]] }, { x: 3n }),
    );
    expect(entry.potBalance).toEqual({
      before: { epoch: 208, lovelace: '8' },
      after: null,
    });
  });

  it.each([
    [
      'a paid amount that no certificate explains',
      (data: MirChainData) => ({
        ...data,
        paid: [{ ...data.paid[0], lovelace: 4n }],
      }),
      'does not match its certificate',
    ],
    [
      'a payment without a certificate',
      (data: MirChainData) => ({
        ...data,
        paid: [...data.paid, { ...data.paid[0], stakeAddress: 'y' }],
      }),
      'without a certificate',
    ],
    [
      'rows that are not the whole transaction',
      (data: MirChainData) => ({
        ...data,
        transactions: [{ ...data.transactions[0], certified: 9n }],
      }),
      'differs from its rows',
    ],
    [
      'fewer than five signatures',
      (data: MirChainData) => ({
        ...data,
        transactions: [{ ...data.transactions[0], signedBy: ['a'] }],
      }),
      'five genesis keys',
    ],
  ])('refuses %s', (_, change, message) => {
    const data = chain('treasury', 300, { one: [['x', 3n]] }, { x: 3n });
    expect(() => buildMirWithdrawals(change(data))).toThrow(message);
  });
});

describe('differingEntries', () => {
  const entries = (paid: bigint) =>
    buildMirWithdrawals(
      chain(
        'treasury',
        278,
        {
          one: [
            ['big', million],
            ['x', paid],
          ],
        },
        { big: million, x: paid },
      ),
    );
  const saved = entries(3n);
  const [round, transfer] = saved.map(({ id }) => id);

  it('names an entry with other figures, and only among those asked for', () => {
    expect(differingEntries(saved, entries(3n))).toEqual([]);
    expect(differingEntries(saved, entries(4n))).toEqual([round]);
    expect(differingEntries(saved, entries(4n), [transfer])).toEqual([]);
  });

  it('names an entry that only the file or only the chain has', () => {
    expect(differingEntries(saved, saved.slice(1))).toEqual([round]);
    expect(differingEntries(saved, [], [transfer])).toEqual([transfer]);
    expect(differingEntries(saved.slice(1), saved)).toEqual([round]);
  });
});

describe('readMirTransaction', () => {
  // Encoder.encodeOne returns only the first chunk from Node 26 on.
  const encode = (value: unknown) => {
    const encoder = new Encoder();
    encoder.pushAny(value);
    const chunks: Buffer[] = [];
    for (let chunk = encoder.read(); chunk; chunk = encoder.read())
      chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('hex');
  };
  const unsigned = new Map([[0, [] as Buffer[]]]);
  const body = (pot: number) =>
    new Map([
      [
        4,
        [
          [
            6,
            [
              pot,
              new Map([
                [[0, Buffer.alloc(28, 1)], 5],
                [[0, Buffer.alloc(28, 2)], 6],
              ]),
            ],
          ],
        ],
      ],
    ]);

  it('reads the pot, the certificate, its amount and the note', () => {
    const note = new Map([[0, new Map([['catalyst', 'seed-fund8']])]]);
    expect(readMirTransaction(encode([body(1), unsigned, [note, []]]))).toEqual(
      {
        pot: 'treasury',
        certificates: 1,
        certified: 11n,
        note: '{"0":{"catalyst":"seed-fund8"}}',
        signedBy: [],
      },
    );
  });

  it('reads a real transaction, also signed by the two later delegates', () => {
    expect(readMirTransaction(transaction409.cbor)).toEqual({
      pot: 'treasury',
      certificates: 1,
      certified: 8_931_404_863_383n,
      note: '{"0":{"catalyst":"seed-catalyst-fund","x-rate":"0.3893"}}',
      signedBy: genesisKeys,
    });
  });

  it('reads the reserves, and a transaction without a note', () => {
    expect(
      readMirTransaction(encode([body(0), unsigned, true, null])),
    ).toMatchObject({ pot: 'reserves', note: null });
  });

  it('refuses a signature by a key it does not know', () => {
    const witnesses = new Map([[0, [[Buffer.alloc(32), Buffer.alloc(64)]]]]);
    expect(() =>
      readMirTransaction(encode([body(0), witnesses, null])),
    ).toThrow('Unknown key');
  });
});
