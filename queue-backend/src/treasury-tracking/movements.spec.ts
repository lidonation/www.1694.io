import {
  BigInt as CardanoInt,
  BigNum,
  ConstrPlutusData,
  PlutusData,
  PlutusList,
  PlutusMap,
  PlutusMapValues,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { describe, expect, it } from 'vitest';
import {
  RecordedGateway,
  recording,
} from '../../test/treasury-tracking/recorded-gateway';
import { balanceProblem } from './balance-check';
import { deriveLedgers } from './movements';
import { TransactionReader } from './transaction-reader';
import type {
  ContractAction,
  StoredOutput,
  TrackedInstance,
  TreasuryTransaction,
} from './treasury-ledger.types';
import { readVendorDatum } from './vendor-datum';

// What the contracts allow but had not happened on Mainnet by 27 December 2026.
const instance: TrackedInstance = {
  instanceId: '1'.repeat(56),
  treasuryScriptHash: 'a'.repeat(56),
  vendorScriptHash: 'b'.repeat(56),
  readBlock: null,
  unbalanced: false,
  version: '0',
};
const usd = 'c'.repeat(56) + '555344';

const record = (alternative: number, ...fields: PlutusData[]) => {
  const list = PlutusList.new();
  for (const field of fields) list.add(field);
  return PlutusData.new_constr_plutus_data(
    ConstrPlutusData.new(BigNum.from_str(`${alternative}`), list),
  );
};
const whole = (value: number) =>
  PlutusData.new_integer(CardanoInt.from_str(`${value}`));
const map = (entries: [string, PlutusData][]) => {
  const result = PlutusMap.new();
  for (const [key, value] of entries) {
    const values = PlutusMapValues.new();
    values.add(value);
    result.insert(PlutusData.new_bytes(Buffer.from(key, 'hex')), values);
  }
  return PlutusData.new_map(result);
};
type Due = [day: number, amount: number, options?: 'paused' | 'usd'];
/** A vendor datum with one payout for each entry. */
const datum = (payouts: Due[]) => {
  const list = PlutusList.new();
  for (const [day, amount, option] of payouts)
    list.add(
      record(
        0,
        whole(Date.UTC(2027, 0, day)),
        option === 'usd'
          ? map([['c'.repeat(56), map([['555344', whole(amount)]])]])
          : map([['', map([['', whole(amount)]])]]),
        record(option === 'paused' ? 1 : 0),
      ),
    );
  return record(0, whole(0), PlutusData.new_list(list)).to_hex();
};

type Held = Record<string, number>;
const output = (
  address: string,
  script: string | null,
  held: Held,
  payouts?: Due[],
) => ({
  address,
  script,
  amounts: Object.fromEntries(
    Object.entries(held).map(([asset, amount]) => [asset, `${amount}`]),
  ),
  ...(payouts ? { datum: datum(payouts) } : {}),
});
const treasury = (held: Held) =>
  output('treasury', instance.treasuryScriptHash, held);
const vendor = (held: Held, payouts?: Due[]) =>
  output('vendor', instance.vendorScriptHash, held, payouts);
const wallet = (held: Held, address = 'wallet') => output(address, null, held);

/** A chain of transactions; an input names the transaction and output it spends. */
class Chain {
  readonly transactions: TreasuryTransaction[] = [];

  add(
    day: number,
    actions: ContractAction[],
    spends: [number, number][],
    outputs: Omit<StoredOutput, 'ref'>[],
    more: Partial<TreasuryTransaction> = {},
  ) {
    const height = this.transactions.length;
    const txHash = `${height}`.padStart(64, '0');
    const time = new Date(Date.UTC(2027, 0, day));
    this.transactions.push({
      txHash,
      blockHash: txHash,
      blockHeight: height,
      blockIndex: 0,
      blockTime: time,
      validFrom: time,
      actions,
      inputs: spends.map(([tx, index]) => this.transactions[tx].outputs[index]),
      outputs: outputs.map((created, i) => ({
        ref: `${txHash}#${i}`,
        ...created,
      })),
      withdrawn: '0',
      donation: '0',
      note: null,
      ...more,
    });
    return this;
  }

  ledger() {
    return deriveLedgers(
      [instance],
      // Out of order on purpose: the rules sort by block.
      new Map([[instance.instanceId, [...this.transactions].reverse()]]),
    ).get(instance.instanceId);
  }

  /** What one transaction did, without its hash. */
  did(tx: number) {
    return this.ledger()
      .movements.filter(({ tx_hash }) => Number(tx_hash) === tx)
      .map(({ kind, asset, amount }) =>
        amount === null ? kind : `${kind} ${amount} ${asset}`,
      )
      .sort();
  }

  states() {
    return this.ledger().milestones.map(
      ({ position, state }) => `${position} ${state}`,
    );
  }
}

/** 100 ada received, then a project of 60 in three milestones on days 10, 20 and 30. */
const project = (
  payouts: Due[] = [
    [10, 10],
    [20, 20],
    [30, 30],
  ],
) =>
  new Chain()
    .add(1, [], [], [treasury({ lovelace: 100 })], { withdrawn: '100' })
    .add(
      2,
      ['fund'],
      [[0, 0]],
      [treasury({ lovelace: 40 }), vendor({ lovelace: 60 }, payouts)],
    );

describe('a project change', () => {
  it('pays when what leaves is the total of matured milestones', () => {
    const chain = project().add(
      25,
      ['modify'],
      [[1, 1]],
      [vendor({ lovelace: 30 }, [[40, 30]]), wallet({ lovelace: 30 })],
    );
    expect(chain.did(2)).toEqual(['changed', 'paid 30 lovelace']);
    expect(chain.states()).toEqual([
      '1 paid',
      '2 paid',
      '3 replaced',
      '4 scheduled',
    ]);
  });

  it('pays only the milestones whose total left', () => {
    const chain = project().add(
      25,
      ['modify'],
      [[1, 1]],
      [
        vendor({ lovelace: 30 }, [[30, 30]]),
        treasury({ lovelace: 10 }),
        wallet({ lovelace: 20 }),
      ],
    );
    expect(chain.did(2)).toEqual([
      'cancelled 10 lovelace',
      'changed',
      'paid 20 lovelace',
    ]);
    expect(chain.states()).toEqual(['1 cancelled', '2 paid', '3 scheduled']);
  });

  it('calls it a direct send, for the balance check to catch, when no milestones explain it', () => {
    const chain = project().add(
      15, // Only the first milestone has matured.
      ['modify'],
      [[1, 1]],
      [vendor({ lovelace: 30 }, [[30, 30]]), wallet({ lovelace: 30 })],
    );
    expect(chain.did(2)).toEqual([
      'cancelled 30 lovelace',
      'changed',
      'sent_out 30 lovelace',
    ]);
    expect(
      balanceProblem(
        chain.ledger(),
        chain.transactions,
        new Map([['lovelace', 70n]]),
      ),
    ).toBe(`money left in ${chain.transactions[2].txHash} without a Disburse`);
  });

  it('adds to what is set aside when the total rises', () => {
    const chain = project([[10, 10]]).add(
      5,
      ['modify'],
      [[1, 1]],
      [
        vendor({ lovelace: 60 }, [
          [10, 10],
          [20, 50],
        ]),
      ],
    );
    expect(chain.did(2)).toEqual(['changed', 'funded 50 lovelace']);
    expect(chain.states()).toEqual(['1 scheduled', '2 scheduled']);
  });

  it('keeps one project, and its positions, when the change splits it', () => {
    const chain = project()
      .add(
        5,
        ['modify'],
        [[1, 1]],
        [
          vendor({ lovelace: 30 }, [[30, 30]]),
          vendor({ lovelace: 30 }, [
            [10, 10],
            [20, 20],
          ]),
        ],
      )
      .add(
        15,
        ['withdraw'],
        [[2, 1]],
        [vendor({ lovelace: 20 }, [[20, 20]]), wallet({ lovelace: 10 })],
      );
    expect(chain.ledger().projects).toHaveLength(1);
    expect(chain.states()).toEqual(['1 paid', '2 scheduled', '3 scheduled']);
  });
});

it('cancels what a sweep takes back, and keeps a matured milestone', () => {
  const chain = project([
    [10, 10],
    [20, 20, 'paused'],
    [30, 30, 'paused'],
  ]).add(
    40,
    ['sweep_vendor'],
    [[1, 1]],
    [vendor({ lovelace: 10 }, [[10, 10]]), treasury({ lovelace: 50 })],
  );
  expect(chain.did(2)).toEqual(['cancelled 50 lovelace']);
  expect(chain.states()).toEqual(['1 scheduled', '2 cancelled', '3 cancelled']);
});

it('pauses and resumes milestones without moving money', () => {
  const chain = project()
    .add(
      3,
      ['adjudicate'],
      [[1, 1]],
      [
        vendor({ lovelace: 60 }, [
          [10, 10],
          [20, 20, 'paused'],
          [30, 30],
        ]),
      ],
    )
    .add(
      4,
      ['adjudicate'],
      [[2, 0]],
      [
        vendor({ lovelace: 60 }, [
          [10, 10],
          [20, 20],
          [30, 30],
        ]),
      ],
    );
  // The amount is that of the milestone, and no other row says that money moved.
  expect([chain.did(2), chain.did(3)]).toEqual([
    ['paused 20 lovelace'],
    ['resumed 20 lovelace'],
  ]);
  expect(chain.states()).toEqual(['1 scheduled', '2 scheduled', '3 scheduled']);
});

it('starts no project from an output planted beside a final payout', () => {
  const chain = project([[10, 60]])
    .add(
      15,
      ['withdraw'],
      [[1, 1]],
      [vendor({ lovelace: 60 }, [[16, 60]])], // The vendor pays themselves here.
    )
    .add(17, ['withdraw'], [[2, 0]], [wallet({ lovelace: 60 })]);
  expect(chain.did(2)).toEqual(['other_in 60 lovelace', 'paid 60 lovelace']);
  expect(chain.did(3)).toEqual(['deposit_out 60 lovelace']);
  expect(chain.states()).toEqual(['1 paid']);
});

it('keeps two assets of one milestone apart', () => {
  const chain = new Chain()
    .add(1, [], [], [treasury({ [usd]: 50 }), wallet({ lovelace: 5 })])
    .add(2, ['fund'], [[0, 0]], [vendor({ [usd]: 50 }, [[10, 50, 'usd']])])
    .add(11, ['withdraw'], [[1, 0]], [wallet({ [usd]: 50 })]);
  expect([chain.did(0), chain.did(1), chain.did(2)]).toEqual([
    [`other_in 50 ${usd}`],
    [`funded 50 ${usd}`],
    [`paid 50 ${usd}`],
  ]);
});

it('names who received money, and gives the network fee to the largest share', () => {
  const chain = new Chain()
    .add(1, [], [], [treasury({ lovelace: 100 })], { withdrawn: '100' })
    .add(
      2,
      ['disburse'],
      [[0, 0]],
      [
        treasury({ lovelace: 10 }),
        wallet({ lovelace: 28 }, 'small'),
        wallet({ lovelace: 60 }, 'large'),
      ],
    );
  expect(
    chain
      .ledger()
      .movements.filter(({ kind }) => kind === 'sent_out')
      .map(({ counterparty, amount }) => [counterparty, amount]),
  ).toEqual([
    ['large', '62'],
    ['small', '28'],
  ]);
});

it('takes only the collateral of a transaction whose scripts failed', async () => {
  const gateway = new RecordedGateway(recording());
  const own = gateway.data.instances.find(({ instanceId }) =>
    instanceId.startsWith('d161c89f'),
  );
  const paid = Object.values(gateway.data.transactions).find(
    ({ inputs, redeemers }) =>
      redeemers.some(({ purpose }) => purpose === 'spend') &&
      inputs.some(
        (input) =>
          !input.reference &&
          gateway.paysTo(input.address, own.vendorScriptHash),
      ),
  );
  paid.tx.valid_contract = false;
  paid.tx.treasury_donation = '5';
  const { added } = await new TransactionReader().readInstance(
    gateway.source().chain,
    1,
    { ...own, readBlock: null, unbalanced: false, version: '0' },
    [],
  );
  const failed = added.find(({ txHash }) => txHash === paid.tx.hash);
  expect(failed).toMatchObject({ actions: [], withdrawn: '0', donation: '0' });
  expect(failed.inputs.some(({ script }) => script)).toBe(false);
  expect(failed.outputs.some(({ script }) => script)).toBe(false);
});

describe('a vendor datum', () => {
  it('is read with its dates, amounts and statuses', () => {
    expect(
      readVendorDatum(
        datum([
          [1, 5],
          [2, 7, 'paused'],
        ]),
      ),
    ).toEqual([
      {
        claimFrom: Date.UTC(2027, 0, 1),
        amounts: new Map([['lovelace', 5n]]),
        paused: false,
      },
      {
        claimFrom: Date.UTC(2027, 0, 2),
        amounts: new Map([['lovelace', 7n]]),
        paused: true,
      },
    ]);
  });

  it.each([
    ['nothing', undefined],
    ['not CBOR', 'zz'],
    ['another shape', 'd87980'],
    ['a list of numbers', record(0, whole(0), whole(1)).to_hex()],
    ['a negative amount', datum([[1, -5]])],
    [
      'a date no calendar holds',
      datum([[1, 5]]).replace(
        whole(Date.UTC(2027, 0, 1)).to_hex(),
        whole(9e15).to_hex(),
      ),
    ],
  ])('is not one when it is %s', (_, hex) => {
    expect(readVendorDatum(hex)).toBeNull();
  });
});
