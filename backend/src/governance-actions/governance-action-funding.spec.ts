import { describe, expect, it } from 'vitest';
import { MAINNET_NET_CHANGE_LIMIT } from 'src/analytics/net-change-limit';
import { emptyTreasuryRecord } from '../../test/treasury-ledger';
import type { IndexedAction } from './governance-action-record.sql';
import {
  actionTreasury,
  netChangeLimitShare,
} from './governance-action-funding';

const ADA = 1_000_000n;
const enacted = (ada: bigint, epoch: number | null = 650) => ({
  enacted_epoch: epoch,
  withdrawal_total_lovelace: String(ada * ADA),
});

describe('netChangeLimitShare', () => {
  it('states a Mainnet award as a share of the limit in force at enactment', () => {
    expect(netChangeLimitShare(enacted(120_000_000n), 'mainnet')).toEqual({
      amountLovelace: MAINNET_NET_CHANGE_LIMIT.amount,
      firstEpoch: 613,
      lastEpoch: 713,
      url: MAINNET_NET_CHANGE_LIMIT.url,
      sharePercent: 24,
    });
  });

  it('rounds to one decimal place without losing lovelace precision', () => {
    // 1,234,567.890123 ada is 0.2469…% of 500M ada.
    expect(
      netChangeLimitShare(
        { enacted_epoch: 613, withdrawal_total_lovelace: '1234567890123' },
        'mainnet',
      )?.sharePercent,
    ).toBe(0.2);
    expect(
      netChangeLimitShare(enacted(2_317_500n, 713), 'mainnet')?.sharePercent,
    ).toBe(0.5);
  });

  it('keeps a share over the limit visible instead of capping it', () => {
    expect(
      netChangeLimitShare(enacted(600_000_000n), 'mainnet')?.sharePercent,
    ).toBe(120);
  });

  it.each([
    ['Preview', enacted(1n), 'preview'],
    ['an unknown network', enacted(1n), undefined],
    ['an action enacted before the period', enacted(1n, 612), 'mainnet'],
    ['an action enacted after the period', enacted(1n, 714), 'mainnet'],
    ['a missing enactment epoch', enacted(1n, null), 'mainnet'],
    [
      'an unindexed total',
      { enacted_epoch: 650, withdrawal_total_lovelace: null },
      'mainnet',
    ],
    [
      'a malformed total',
      { enacted_epoch: 650, withdrawal_total_lovelace: '1e6' },
      'mainnet',
    ],
  ])('returns no share for %s', (_label, action, network) => {
    expect(netChangeLimitShare(action, network)).toBeNull();
  });
});

it('a newly enacted withdrawal with no match is unmatched, not zero paid (#866)', () => {
  const action = {
    ...enacted(5_000n),
    type: 'treasury-withdrawal',
    status: 'enacted',
    withdrawals: [],
    facts_version: 1,
  } as unknown as IndexedAction;
  const tracking = { state: 'unmatched' as const, matches: [] };
  const treasury = actionTreasury(
    action,
    { ...emptyTreasuryRecord(), tracked: true },
    'mainnet',
    tracking,
  );
  expect(treasury.tracking).toEqual(tracking);
  expect(treasury.distributed).toEqual({
    availability: 'not published',
    reason: 'This action has not been matched to a project.',
  });
});
