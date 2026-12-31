import { describe, expect, it } from 'vitest';
import record from './data/mir-withdrawals-2026-12-31.json';
import { withdrawalDifferences } from './withdrawal-check';

const row = (epoch: number, lovelace: string) => ({
  epoch,
  legacyTreasuryRewards: lovelace,
});
const stored = [
  { pot: 'treasury', epoch: 278, paid: '100' },
  { pot: 'treasury', epoch: 278, paid: '5' },
  { pot: 'reserves', epoch: 285, paid: '40' },
];

describe('comparison of the stored withdrawals with the gateway', () => {
  it('adds up both withdrawals of an epoch and leaves the reserves out', () => {
    expect(
      withdrawalDifferences(stored, [row(278, '105'), row(285, '0')]),
    ).toEqual([]);
  });

  it('names an epoch with another amount, one that is missing and one that is new', () => {
    expect(withdrawalDifferences(stored, [row(278, '104')])).toEqual([
      { epoch: 278, stored: '105', gateway: '104' },
    ]);
    expect(withdrawalDifferences(stored, [row(300, '7')])).toEqual([
      { epoch: 278, stored: '105', gateway: null },
      { epoch: 300, stored: '0', gateway: '7' },
    ]);
  });

  it('has the epochs that the gateway reports', () => {
    // Read from the public API on 31 December 2026.
    const gateway = Object.entries({
      241: '2000000000000',
      242: '109978061527',
      247: '1531956174',
      278: '5475136854211',
      298: '106251709648',
      300: '262046560344',
      320: '7619047000000',
      322: '1139606940782',
      341: '32917606862434',
      374: '39432064006444',
      409: '8931404863383',
      441: '50000000000000',
      471: '52140000000000',
      495: '102140000000000',
    }).map(([epoch, lovelace]) => row(Number(epoch), lovelace));
    expect(withdrawalDifferences(record.entries, gateway)).toEqual([]);
  });
});
