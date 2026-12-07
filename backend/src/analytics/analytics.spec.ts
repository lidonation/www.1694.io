import 'reflect-metadata';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ActionSnapshot,
  GatewayAction,
  GatewayActions,
} from '../governance/gateway-actions';
import {
  AnalyticsService,
  INCOME_UNAVAILABLE,
  MOVEMENTS_UNAVAILABLE,
  PAYOUTS_UNAVAILABLE,
} from './analytics.service';
import { TREASURY_GROUPS_SQL } from './analytics.sql';
import type { GatewayPot, GatewayTreasury } from './gateway-treasury';

const hash = (c: string) => c.repeat(64);
function action(
  id: string,
  submitted: number,
  lifecycle: Partial<GatewayAction> = {},
): GatewayAction {
  return {
    id,
    tx_hash: hash(id),
    cert_index: 0,
    governance_type: 'treasury_withdrawals',
    status: null,
    deposit: '100000000000',
    return_address: null,
    submitted_epoch: submitted,
    submitted_at: null,
    expiration: 620,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    anchor_url: null,
    anchor_hash: null,
    ...lifecycle,
  };
}
const pot = (epoch: number): GatewayPot => ({
  epoch,
  treasury: (9007199254740993n + BigInt(epoch)).toString(),
  reserves: '2000',
  fees: '3',
  depositsStake: '4',
  depositsDrep: '5',
  depositsProposal: '6',
  updatedAt: '2026-12-02T10:06:00Z',
  tipEpoch: 615,
});

describe('Treasury analytics from the Cardano gateway', () => {
  const config = new ConfigService({ CARDANO_NETWORK: 'mainnet' });
  const amounts = new Map<string, string[] | Error>();
  let snapshot: ActionSnapshot;
  const treasury = { tip: vi.fn(), pots: vi.fn() };
  const actions = {
    snapshot: vi.fn(() => Promise.resolve(snapshot)),
    withdrawals: vi.fn((a: GatewayAction) => {
      const value = amounts.get(a.id) ?? [];
      if (value instanceof Error) return Promise.reject(value);
      return Promise.resolve(
        value.map((amountLovelace) => ({
          address: 'stake1',
          amountLovelace,
          isScript: false,
        })),
      );
    }),
  };
  const db = { query: vi.fn() };
  const service = new AnalyticsService(
    db as unknown as DataSource,
    config,
    treasury as unknown as GatewayTreasury,
    actions as unknown as GatewayActions,
  );
  const a = action('a', 612, { enacted_epoch: 613, ratified_epoch: 612 });
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    config.set('CARDANO_NETWORK', 'mainnet');
    treasury.tip.mockResolvedValue(615);
    treasury.pots.mockImplementation((from: number, to: number) =>
      Promise.resolve(
        Array.from({ length: to - from + 1 }, (_, n) => pot(from + n)),
      ),
    );
    snapshot = {
      actions: [
        action('c', 507, { enacted_epoch: 612 }),
        a,
        action('b', 613, { enacted_epoch: 614 }),
        action('v', 613, { expiration: 614 }),
        action('x', 612, { expiration: 613, expired_epoch: 614 }),
        action('r', 613, { ratified_epoch: 614 }),
        action('f', 616, { enacted_epoch: 617 }),
        action('i', 613, { governance_type: 'info_action' }),
      ],
      byRef: new Map(),
      updatedAt: '2026-12-02T10:06:00Z',
      epoch: 615,
    };
    amounts.clear();
    for (const [id, value] of [
      ['c', ['10']],
      ['a', ['9007199254740993', '7']],
      ['b', ['20']],
      ['v', ['30']],
      ['x', ['40']],
      ['r', ['50']],
      ['f', ['60']],
    ] as const)
      amounts.set(id, [...value]);
    db.query.mockResolvedValue([
      {
        slug: 'intersect',
        name: 'Intersect',
        links: [
          {
            action: `${hash('a')}#0`,
            url: 'https://example.org/record',
            readAt: '2026-11-21',
          },
        ],
      },
    ]);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const read = (from = 612, to = 614) => service.treasury({ from, to });

  it('serves exact gateway pots and withdrawals, with groups from Postgres', async () => {
    const r = await read();
    expect(r.period).toMatchObject({
      from: 612,
      to: 614,
      horizonSource: 'chain',
    });
    expect(r.pots.status).toBe('complete');
    expect(r.pots.data?.[0]).toEqual({
      epoch: 612,
      balance: '9007199254741605',
      reserves: '2000',
      fees: '3',
      depositsStake: '4',
      depositsDrep: '5',
      depositsProposal: '6',
    });
    const w = r.withdrawals.data;
    expect(r.withdrawals.status).toBe('complete');
    expect(w.series).toEqual([
      { epoch: 612, amount: '10', count: 1, runningTotal: '10' },
      {
        epoch: 613,
        amount: '9007199254741000',
        count: 1,
        runningTotal: '9007199254741010',
      },
      { epoch: 614, amount: '20', count: 1, runningTotal: '9007199254741030' },
    ]);
    expect(w.inVoting).toEqual({ amount: '30', count: 1 });
    expect(w.expired).toEqual({ amount: '40', count: 1 });
    expect(w.other).toEqual({ amount: '50', count: 1 });
    expect(w.requested.count).toBe(6);
    expect(r.byGroup.data?.groups[0]).toMatchObject({
      slug: 'intersect',
      amount: '9007199254741000',
      count: 1,
    });
    expect(r.byGroup.data?.noGroupLinked).toEqual({ amount: '30', count: 2 });
    expect(db.query).toHaveBeenCalledExactlyOnceWith(TREASURY_GROUPS_SQL);
  });

  it('reports parts the gateway cannot supply as unavailable, never zero', async () => {
    const r = await read();
    expect(r.income).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: [INCOME_UNAVAILABLE],
    });
    expect(r.donations).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: [MOVEMENTS_UNAVAILABLE],
    });
    expect(r.out).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: [PAYOUTS_UNAVAILABLE],
    });
  });

  it('classifies an action as in voting through its final eligible epoch', async () => {
    const r = await read(612, 613);
    expect(r.withdrawals.data?.inVoting).toEqual({ amount: '140', count: 4 });
  });

  it('omits missing pot epochs with a gap reason instead of zeroing them', async () => {
    treasury.pots.mockResolvedValue([pot(612), pot(614)]);
    const r = await read();
    expect(r.pots.status).toBe('partial');
    expect(r.pots.reasons).toEqual(['history_gap']);
    expect(r.pots.data?.map((p) => p.epoch)).toEqual([612, 614]);
  });

  it('counts a failed withdrawal amount as a gap and withholds the limit sum', async () => {
    amounts.set('b', new Error('gateway unavailable'));
    const r = await read();
    expect(r.withdrawals.status).toBe('partial');
    expect(r.withdrawals.reasons).toEqual(['withdrawal_amount_gap:1']);
    expect(r.netChangeLimit.data?.withdrawn).toBeNull();
  });

  it('keeps withdrawals when pots fail, and pots when proposals fail', async () => {
    treasury.pots.mockResolvedValue([]);
    let r = await read();
    expect(r.pots.status).toBe('unavailable');
    expect(r.withdrawals.status).toBe('complete');
    treasury.pots.mockImplementation((from: number) =>
      Promise.resolve([pot(from)]),
    );
    actions.snapshot.mockRejectedValueOnce(new Error('down'));
    r = await read(612, 612);
    expect(r.pots.data).toHaveLength(1);
    expect(r.withdrawals).toMatchObject({
      data: null,
      reasons: ['source_read_failed'],
    });
    expect(r.byGroup.reasons).toEqual(['withdrawals_unavailable']);
  });

  it('fails only the curated groups when their table cannot be read', async () => {
    db.query.mockRejectedValueOnce(new Error('relation missing'));
    const r = await read();
    expect(r.byGroup).toMatchObject({
      data: null,
      reasons: ['source_read_failed'],
    });
    expect(r.withdrawals.status).toBe('complete');
  });

  it('returns 503 when the tip, or both pots and proposals, are unavailable', async () => {
    treasury.tip.mockResolvedValueOnce(null);
    await expect(read()).rejects.toBeInstanceOf(ServiceUnavailableException);
    treasury.pots.mockResolvedValue([]);
    actions.snapshot.mockRejectedValueOnce(new Error('down'));
    await expect(read()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('marks proposals behind the requested end and has no preview limit', async () => {
    snapshot = { ...snapshot, epoch: 613 };
    config.set('CARDANO_NETWORK', 'preview');
    const r = await read();
    expect(r.withdrawals.reasons).toEqual(['proposals_behind']);
    expect(r.withdrawals.data?.series.at(-1)?.epoch).toBe(613);
    expect(r.netChangeLimit.reasons).toEqual(['no_curated_limit_for_network']);
  });
});
