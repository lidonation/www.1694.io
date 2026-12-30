import { beforeAll, describe, expect, it } from 'vitest';
import {
  RecordedGateway,
  recording,
} from '../../test/treasury-tracking/recorded-gateway';
import { balanceProblem } from './balance-check';
import { deriveLedgers } from './movements';
import { TransactionReader, type InstanceReading } from './transaction-reader';
import type { InstanceLedger } from './treasury-ledger.types';

// Intersect 2 pays in ada and in two stablecoins, and has cancelled milestones.
describe('the balance of a contract on Mainnet', () => {
  let ledger: InstanceLedger;
  let reading: InstanceReading;
  const problem = (movements = ledger.movements, held = reading.held) =>
    balanceProblem({ ...ledger, movements }, reading.added, held);

  beforeAll(async () => {
    const gateway = new RecordedGateway(recording());
    const { chain } = gateway.source();
    const instances = gateway.data.instances.map((instance) => ({
      ...instance,
      readBlock: null,
      unbalanced: false,
      version: '0',
    }));
    const intersect2 = instances.find(({ instanceId }) =>
      instanceId.startsWith('51486a2f'),
    );
    reading = await new TransactionReader().readInstance(
      chain,
      1,
      intersect2,
      [],
    );
    ledger = deriveLedgers(
      instances,
      new Map([[intersect2.instanceId, reading.added]]),
    ).get(intersect2.instanceId);
  }, 60_000);

  it('fails without any one of its movements, in ada or a stablecoin', () => {
    expect(problem()).toBeNull();
    // A pause or resume has an amount, but moves nothing.
    const money = ledger.movements.filter(
      ({ asset, kind }) => asset && kind !== 'paused' && kind !== 'resumed',
    );
    expect(new Set(money.map(({ asset }) => asset)).size).toBe(3);
    expect(new Set(money.map(({ kind }) => kind))).toContain('funded');
    for (const lost of money)
      expect(
        problem(ledger.movements.filter((movement) => movement !== lost)),
        `${lost.kind} ${lost.asset} in ${lost.tx_hash}`,
      ).not.toBeNull();
  });

  it('fails in each asset whose live amount is off by one unit', () => {
    expect(reading.held.size).toBeGreaterThan(1);
    for (const [asset, amount] of reading.held)
      expect(
        problem(undefined, new Map(reading.held).set(asset, amount + 1n)),
      ).toBe(
        `our records leave ${amount} ${asset}, but the chain holds ${amount + 1n}`,
      );
  });

  it('keeps a long list of problems short', () => {
    const text = problem([]);
    expect(text).toMatch(/; and \d+ more$/);
    expect(text.length).toBeLessThan(2000);
  });
});
