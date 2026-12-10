import { describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import { ServiceUnavailableException } from '@nestjs/common';
import type { GatewayAction } from 'src/governance/gateway-actions';
import type { CurrentDelegation } from 'src/common/profile-api.types';
import { ImpactAggregateStore } from './impact-aggregate-store';
import type { ChainCertificate } from './chain-history.types';
import type { DrepVote } from './drep-gateway-reads';

const hash = (c: string) => c.repeat(64).slice(0, 64);
const credential = (c: string) => c.repeat(56).slice(0, 56);
const drep = (c: string) =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`22${credential(c)}`, 'hex')),
    128,
  );
const certificate = (c: string, epoch: number): ChainCertificate => ({
  tx_hash: hash(String(epoch)),
  cert_index: 0,
  slot: String(epoch * 100),
  epoch,
  timestamp: '2026-01-01T00:00:00.000Z',
  event_type: 'delegation',
  drep_id: drep(c),
  chain_id: credential(c),
});
const vote = (target: string, epoch: number, choice: DrepVote['vote']) => ({
  action: `${hash(target)}#0`,
  drep_id: drep('b'),
  chain_id: credential('b'),
  tx_hash: hash(String(epoch)),
  index: 0,
  slot: String(epoch * 100),
  epoch,
  timestamp: '2026-01-01T00:00:00.000Z',
  vote: choice,
});
const action = (
  c: string,
  overrides: Partial<GatewayAction> = {},
): GatewayAction => ({
  id: `gov_action1${c}`,
  tx_hash: hash(c),
  cert_index: 0,
  governance_type: 'treasury_withdrawals',
  status: 'enacted',
  deposit: '1',
  return_address: null,
  submitted_epoch: 1,
  submitted_at: null,
  expiration: 8,
  ratified_epoch: 6,
  enacted_epoch: 7,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: null,
  anchor_hash: null,
  ...overrides,
});
const current: CurrentDelegation = {
  kind: 'drep',
  drep_id: drep('b'),
  source: 'blockfrost',
};

function store(withdrawals = vi.fn()) {
  const actions = [
    action('a'),
    action('c', { governance_type: 'info_action', enacted_epoch: null }),
  ];
  const list = vi.fn(() =>
    Promise.resolve({
      actions,
      updatedAt: '2026-02-06T00:00:20.000Z',
      epoch: 10,
    }),
  );
  return {
    withdrawals,
    list,
    store: new ImpactAggregateStore({ withdrawals } as never),
  };
}

describe('impact aggregates from gateway reads', () => {
  it('counts the last vote before each boundary and sums enacted withdrawals', async () => {
    const {
      store: aggregates,
      list,
      withdrawals,
    } = store(
      vi.fn().mockResolvedValue([
        {
          address: 'stake1',
          amountLovelace: '900719925474099300000',
          isScript: false,
        },
        { address: 'stake2', amountLovelace: '1', isScript: false },
      ]),
    );
    const result = await aggregates.load({
      current,
      certificates: [certificate('a', 1), certificate('b', 4)],
      votes: [
        vote('a', 4, 'yes'),
        vote('a', 5, 'no'),
        vote('a', 6, 'yes'),
        vote('c', 5, 'abstain'),
      ],
      actions: list,
      coverage: 'complete',
    });
    expect(
      result.byType?.find((r) => r.type === 'treasury_withdrawals'),
    ).toEqual({
      type: 'treasury_withdrawals',
      yes: 0,
      no: 1,
      abstain: 0,
      noVote: 0,
      total: 1,
    });
    expect(result.byType?.find((r) => r.type === 'info_action')).toMatchObject({
      abstain: 1,
      total: 1,
    });
    expect(result.treasury?.no).toEqual({
      lovelace: '900719925474099300001',
      count: 1,
    });
    expect(result.reason).toBeNull();
    expect(withdrawals).toHaveBeenCalledTimes(1);
  });

  it('keeps the per-type card when withdrawal amounts cannot be read', async () => {
    const { store: aggregates, list } = store(
      vi.fn().mockRejectedValue(new ServiceUnavailableException()),
    );
    const result = await aggregates.load({
      current,
      certificates: [certificate('b', 1)],
      votes: [vote('a', 5, 'yes')],
      actions: list,
      coverage: 'complete',
    });
    expect(result.byType).not.toBeNull();
    expect(result.treasury).toBeNull();
    expect(result.treasuryReason).toBe('treasury_amounts_unavailable');
    expect(result.byTypeReason).toBeNull();
  });

  it('refuses totals when the certificates disagree with the live delegation', async () => {
    const { store: aggregates, list, withdrawals } = store();
    const result = await aggregates.load({
      current: { ...current, drep_id: drep('e') },
      certificates: [certificate('b', 1)],
      votes: [],
      actions: list,
      coverage: 'complete',
    });
    expect(result).toMatchObject({
      byType: null,
      treasury: null,
      reason: 'historical_votes_unavailable',
    });
    expect(withdrawals).not.toHaveBeenCalled();
  });

  it('withholds boundary totals even with complete certificates if only latest votes are available', async () => {
    const { store: aggregates, list, withdrawals } = store();
    const result = await aggregates.load({
      current,
      certificates: [certificate('b', 1)],
      votes: null,
      actions: list,
      coverage: 'complete',
    });
    expect(result.reason).toBe('historical_votes_unavailable');
    expect(withdrawals).not.toHaveBeenCalled();
    expect(list).not.toHaveBeenCalled();
  });

  it('refuses totals without a live delegation from the provider', async () => {
    const { store: aggregates, list } = store();
    const result = await aggregates.load({
      current: { kind: 'none', drep_id: null, source: 'unavailable' },
      certificates: [],
      votes: [],
      actions: list,
      coverage: 'complete',
    });
    expect(result.reason).toBe('historical_votes_unavailable');
  });
});

it('withholds authoritative totals when deregistrations are missing', async () => {
  const { store: aggregates, list, withdrawals } = store();
  // Matching the current target cannot prove the address stayed delegated
  // before ratification: deregistration followed by re-registration is absent.
  const result = await aggregates.load({
    current,
    certificates: [certificate('b', 1)],
    votes: [vote('a', 5, 'yes')],
    actions: list,
    coverage: 'observed',
  });
  expect(result).toMatchObject({
    byType: null,
    treasury: null,
    reason: 'delegation_history_unavailable',
  });
  expect(withdrawals).not.toHaveBeenCalled();
});
