import 'reflect-metadata';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ActionList,
  GatewayAction,
  GatewayActions,
} from '../governance/gateway-actions';
import { AnalyticsService } from './analytics.service';
import { GatewayTreasuryDonations } from './gateway-treasury-donations';
import { GatewayTreasuryFlow } from './gateway-treasury-flow';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { TREASURY_GROUPS_SQL, TREASURY_RECIPIENTS_SQL } from './analytics.sql';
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
const flowRow = (epoch: number) => ({
  epoch,
  from_fees: '2',
  from_reserves: '40',
  donations: '10',
  pot_transfers: '-3',
  paid: '9007199254740993',
  unpaid: '17',
  legacy_treasury_rewards: '19',
  complete: true,
});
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
  let list: ActionList;
  const treasury = { tip: vi.fn(), pots: vi.fn() };
  const actions = {
    listActions: vi.fn(() => Promise.resolve(list)),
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
  const chain = { readGatewayGovernance: vi.fn() };
  const donationChain = { readGatewayGovernance: vi.fn() };
  const cache = { get: vi.fn(), set: vi.fn() };
  const donationCache = { get: vi.fn(), set: vi.fn() };
  let service: AnalyticsService;
  // One contract that collected 9 ada in epoch 613 and still holds it.
  const distributionRecord = {
    contracts: [
      {
        instanceId: '1'.repeat(56),
        scriptHash: '2'.repeat(56),
        label: 'Budget',
        readAt: '2026-12-02T10:06:00+00:00',
        readBlock: 1,
        readEpoch: 615,
        unbalancedSince: null,
        uncollected: '0',
      },
    ],
    movements: [
      { epoch: 613, kind: 'withdrawal', asset: 'lovelace', amount: '9' },
    ],
  };
  const flowEnvelope = (data: unknown[]) => ({
    data,
    epoch: 615,
    updated_at: '2026-12-02T10:06:00Z',
    freshness: 'current',
  });
  const a = action('a', 612, { enacted_epoch: 613, ratified_epoch: 612 });
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    vi.clearAllMocks();
    cache.get.mockResolvedValue(null);
    cache.set.mockResolvedValue(undefined);
    donationCache.get.mockResolvedValue(null);
    donationCache.set.mockResolvedValue(undefined);
    chain.readGatewayGovernance.mockRejectedValue(
      new GatewayGovernanceUnavailable('treasury/flow', 503, 'route_disabled'),
    );
    donationChain.readGatewayGovernance.mockRejectedValue(
      new GatewayGovernanceUnavailable(
        'treasury/donations',
        503,
        'route_disabled',
      ),
    );
    service = new AnalyticsService(
      db as unknown as DataSource,
      config,
      treasury as unknown as GatewayTreasury,
      actions as unknown as GatewayActions,
      new GatewayTreasuryFlow(chain as unknown as BlockfrostService, cache),
      new GatewayTreasuryDonations(
        donationChain as unknown as BlockfrostService,
        donationCache,
      ),
    );
    config.set('CARDANO_NETWORK', 'mainnet');
    treasury.tip.mockResolvedValue(615);
    treasury.pots.mockImplementation((from: number, to: number) =>
      Promise.resolve(
        Array.from({ length: to - from + 1 }, (_, n) => pot(from + n)),
      ),
    );
    list = {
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
    const groups = [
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
    ];
    // Intersect administers `a`; Input Output receives it. `b` is received jointly.
    const recipients = [
      { action: `${hash('a')}#0`, slug: 'input-output', name: 'Input Output' },
      {
        action: `${hash('b')}#0`,
        slug: 'cardano-foundation',
        name: 'Cardano Foundation',
      },
      { action: `${hash('b')}#0`, slug: 'input-output', name: 'Input Output' },
    ];
    db.query.mockImplementation((sql: string) => {
      if (sql.includes('treasury_contract'))
        return Promise.resolve([{ record: distributionRecord }]);
      return Promise.resolve(
        sql === TREASURY_RECIPIENTS_SQL ? recipients : groups,
      );
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const read = (from = 612, to = 614) => service.treasury({ from, to });

  it('serves the treasury contracts beside every other part, on Mainnet only', async () => {
    const { distribution } = await read();
    expect(distribution?.flows).toMatchObject({
      status: 'complete',
      onRecordFrom: 613,
      data: {
        assets: [
          { ticker: 'ADA', series: [{ held: '9' }, { received: '0' }] },
          { ticker: 'USDM' },
          { ticker: 'USDCx' },
        ],
      },
    });
    expect(distribution?.coverage.status).toBe('complete');

    config.set('CARDANO_NETWORK', 'preview');
    db.query.mockClear();
    expect((await read()).distribution).toBeNull();
    expect(
      db.query.mock.calls.some(([sql]) =>
        String(sql).includes('treasury_contract'),
      ),
    ).toBe(false);
  });

  it('gives no coverage while an enacted amount is missing, and keeps the contract figures', async () => {
    amounts.set('a', new Error('amount unavailable'));
    const { distribution } = await read();
    expect(distribution?.coverage).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: ['withdrawals_unavailable'],
    });
    expect(distribution?.flows.status).toBe('complete');
  });

  it('covers withdrawals only as far as the list of proposals goes', async () => {
    list = { ...list, epoch: 613 };
    const { distribution } = await read();
    // The 20 lovelace enacted in epoch 614 are not in it.
    expect(distribution?.coverage).toMatchObject({
      status: 'partial',
      reasons: ['proposals_behind'],
      data: { throughEpoch: 613, enacted: '9007199254741010' },
    });
    expect(distribution?.flows.status).toBe('complete');
  });

  it('keeps the other parts when the contract tables cannot be read', async () => {
    db.query.mockImplementation((sql: string) =>
      sql.includes('treasury_contract')
        ? Promise.reject(new Error('relation is missing'))
        : Promise.resolve([]),
    );
    const { distribution, pots } = await read();
    expect(distribution?.flows).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: ['source_read_failed'],
    });
    expect(pots.status).toBe('complete');
  });

  it('returns both confirmed Preview donations without claiming full period coverage', async () => {
    config.set('CARDANO_NETWORK', 'preview');
    treasury.tip.mockResolvedValue(1510);
    const first =
      'b0fcf1c459e8324fcbb63bf7d074740a8bc92b5c277551279f88a540e0f917f2';
    const second =
      'e1a64327f8df870e2a2091497c1fd37c7e6986a251a963fcd0f0a6623d6492c9';
    donationChain.readGatewayGovernance.mockImplementation(
      (route: string, params: Record<string, string | number>) => {
        if (route !== 'treasury/donations')
          return Promise.reject(new Error('disabled'));
        return Promise.resolve({
          ...flowEnvelope([
            {
              tx_hash: params.after ? second : first,
              epoch: params.after ? 1509 : 1510,
              at: params.after
                ? '2026-12-12T10:21:32Z'
                : '2026-12-13T10:21:28Z',
              amount: '1000000000',
            },
          ]),
          epoch: 1510,
          // The reader rejects rows newer than the gateway snapshot.
          updated_at: '2026-12-13T10:30:00Z',
          history: 'unverified',
          next_cursor: params.after ? null : 'next',
        });
      },
    );
    const { donations } = await read(1508, 1510);
    expect(donations.status).toBe('partial');
    expect(donations.data?.series).toEqual([
      { epoch: 1509, amount: '1000000000' },
      { epoch: 1510, amount: '1000000000' },
    ]);
    expect(
      donations.data?.rows.map((r) => [
        r.transaction,
        r.kind,
        r.payingAddresses,
        r.wallets,
      ]),
    ).toEqual([
      [first, 'donation', null, []],
      [second, 'donation', null, []],
    ]);
  });

  it('keeps an empty unverified Preview feed unavailable, never zero', async () => {
    config.set('CARDANO_NETWORK', 'preview');
    donationChain.readGatewayGovernance.mockResolvedValue({
      ...flowEnvelope([]),
      history: 'unverified',
      next_cursor: null,
    });
    expect((await read()).donations).toMatchObject({
      status: 'unavailable',
      data: null,
    });
  });

  it('serves Mainnet donations in the requested period with exact epoch subtotals', async () => {
    donationChain.readGatewayGovernance.mockResolvedValue({
      ...flowEnvelope([
        {
          tx_hash: hash('a'),
          epoch: 614,
          at: '2026-12-02T10:06:00Z',
          amount: '9007199254740993',
        },
        {
          tx_hash: hash('b'),
          epoch: 614,
          at: '2026-12-02T10:05:00Z',
          amount: '17',
        },
        {
          tx_hash: hash('c'),
          epoch: 611,
          at: '2026-12-02T10:04:00Z',
          amount: '10',
        },
      ]),
      history: 'unverified',
      next_cursor: null,
    });
    const result = await read();
    expect(result.network).toBe('mainnet');
    expect(result.donations).toMatchObject({
      status: 'partial',
      data: {
        series: [{ epoch: 614, amount: '9007199254741010' }],
        rows: [{ transaction: hash('a') }, { transaction: hash('b') }],
      },
    });
  });

  it('leaves other analytics intact if a donation continuation repeats a transaction', async () => {
    donationChain.readGatewayGovernance.mockResolvedValue({
      ...flowEnvelope([
        {
          tx_hash: hash('a'),
          epoch: 614,
          at: '2026-12-02T10:06:00Z',
          amount: '10',
        },
      ]),
      history: 'unverified',
      next_cursor: 'same',
    });
    const result = await read();
    expect(result.donations).toMatchObject({
      status: 'unavailable',
      data: null,
    });
    expect(result.pots.status).toBe('complete');
  });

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
      {
        epoch: 614,
        amount: '20',
        count: 1,
        runningTotal: '9007199254741030',
      },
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
    expect(db.query).toHaveBeenCalledWith(TREASURY_GROUPS_SQL);
    expect(r.byRecipient.data?.recipients).toEqual([
      {
        slug: 'input-output',
        name: 'Input Output',
        amount: '9007199254741000',
        count: 1,
      },
    ]);
    expect(r.byRecipient.data?.sharedBetweenEntities).toEqual({
      amount: '20',
      count: 1,
    });
    expect(r.byRecipient.data?.noRecipientLinked).toEqual({
      amount: '10',
      count: 1,
    });
    expect(db.query).toHaveBeenCalledWith(TREASURY_RECIPIENTS_SQL, ['mainnet']);
    // One read each for groups, recipients and contracts, never one per action.
    expect(db.query).toHaveBeenCalledTimes(3);
  });

  it('reports parts the gateway cannot supply as unavailable, never zero', async () => {
    const r = await read();
    expect(r.income).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: ['source_unavailable'],
    });
    expect(r.donations).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: ['source_unavailable'],
    });
    expect(r.out).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: ['source_unavailable'],
    });
  });

  it('serves exact closing-epoch cash flows from the gateway', async () => {
    chain.readGatewayGovernance.mockResolvedValue(flowEnvelope([flowRow(613)]));
    const r = await read(613, 613);
    expect(chain.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith(
      'treasury/flow',
      { from: 610, to: 619 },
    );
    expect(r.income).toMatchObject({
      status: 'complete',
      source: {
        name: 'Cardano gateway / treasury flow',
        latestEpoch: 613,
        readAt: '2026-12-02T10:06:00.000Z',
      },
      data: [
        {
          epoch: 613,
          fromFees: '2',
          fromReserves: '40',
          donations: '10',
          potTransfers: '-3',
          complete: true,
        },
      ],
    });
    expect(r.out).toMatchObject({
      status: 'complete',
      data: [
        {
          epoch: 613,
          paid: '9007199254740993',
          unpaid: '17',
          legacyTreasuryRewards: '19',
          enacted: null,
        },
      ],
    });
  });

  it('keeps closed payouts when income is unreconciled and the current epoch is still open', async () => {
    chain.readGatewayGovernance.mockResolvedValue(
      flowEnvelope([
        {
          ...flowRow(614),
          from_fees: null,
          from_reserves: null,
          complete: false,
        },
      ]),
    );
    const r = await read(612, 615);
    expect(r.income).toMatchObject({
      status: 'partial',
      reasons: [
        'current_epoch_not_closed',
        'history_gap',
        'income_unreconciled',
      ],
      data: [
        { epoch: 614, fromFees: null, fromReserves: null, donations: '10' },
      ],
    });
    expect(r.out).toMatchObject({
      status: 'partial',
      reasons: ['current_epoch_not_closed', 'history_gap'],
      data: [{ epoch: 614, paid: '9007199254740993' }],
    });
  });

  it('does not request or zero an open-only epoch', async () => {
    const r = await read(615, 615);
    expect(chain.readGatewayGovernance).not.toHaveBeenCalled();
    expect(r.out).toMatchObject({
      status: 'unavailable',
      data: null,
      reasons: ['current_epoch_not_closed'],
    });
  });

  it('does not fan out historical requests when the route is disabled', async () => {
    await read(507, 614);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
  });

  it('stops historical fan-out after a transport failure and keeps other cards', async () => {
    chain.readGatewayGovernance.mockRejectedValue(
      new GatewayGovernanceUnavailable('treasury/flow', null),
    );
    const r = await read(0, 614);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(r.out).toMatchObject({ status: 'unavailable', data: null });
    expect(r.pots.status).toBe('complete');
    expect(r.withdrawals.status).toBe('complete');
  });

  it('retains verified points but stops after a failed historical batch', async () => {
    chain.readGatewayGovernance
      .mockResolvedValueOnce(flowEnvelope([flowRow(614)]))
      .mockRejectedValue(
        new GatewayGovernanceUnavailable('treasury/flow', 503),
      );
    const r = await read(0, 614);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(3);
    expect(r.out).toMatchObject({
      status: 'partial',
      reasons: ['history_gap'],
      data: [{ epoch: 614, paid: '9007199254740993' }],
    });
  });

  it('jumps past unindexed windows and keeps stale but verified closed flows', async () => {
    const stale = (epochs: number[]) => ({
      ...flowEnvelope(epochs.map(flowRow)),
      epoch: 599,
      freshness: 'stale',
    });
    chain.readGatewayGovernance
      .mockResolvedValueOnce(stale([]))
      .mockResolvedValueOnce(stale([597, 598]))
      .mockResolvedValueOnce(stale([589]));
    const result = await read(587, 615);
    expect(chain.readGatewayGovernance.mock.calls).toEqual([
      ['treasury/flow', { from: 610, to: 619 }],
      ['treasury/flow', { from: 590, to: 599 }],
      ['treasury/flow', { from: 580, to: 589 }],
    ]);
    expect(result.income).toMatchObject({
      status: 'partial',
      source: { latestEpoch: 598, readAt: '2026-12-02T10:06:00.000Z' },
      reasons: ['current_epoch_not_closed', 'history_gap'],
    });
    expect(result.out.data?.map(({ epoch }) => epoch)).toEqual([589, 597, 598]);
  });

  it('does not fetch older windows for a period entirely beyond the indexed history', async () => {
    chain.readGatewayGovernance.mockResolvedValue({
      ...flowEnvelope([]),
      epoch: 599,
      freshness: 'stale',
    });
    const result = await read(599, 615);
    expect(chain.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith(
      'treasury/flow',
      { from: 610, to: 619 },
    );
    expect(result.out).toMatchObject({ status: 'unavailable', data: null });
  });

  it('continues past a valid empty window and reuses cached failures', async () => {
    chain.readGatewayGovernance
      .mockResolvedValueOnce(flowEnvelope([]))
      .mockResolvedValueOnce(flowEnvelope([flowRow(609)]));
    expect((await read(609, 614)).out.data).toHaveLength(1);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);

    chain.readGatewayGovernance.mockReset();
    chain.readGatewayGovernance.mockRejectedValue(
      new GatewayGovernanceUnavailable('treasury/flow', null),
    );
    await read(0, 614);
    const failedWindow = cache.set.mock.calls.at(-1)?.[1];
    cache.get.mockResolvedValue(failedWindow);
    chain.readGatewayGovernance.mockClear();
    expect((await read(0, 614)).out.data).toBeNull();
    expect(chain.readGatewayGovernance).not.toHaveBeenCalled();
  });

  it('does not treat duplicate or open-epoch rows as a complete record', async () => {
    chain.readGatewayGovernance.mockResolvedValueOnce(
      flowEnvelope([flowRow(614), flowRow(614)]),
    );
    expect((await read(614, 614)).out.data).toBeNull();
    chain.readGatewayGovernance.mockResolvedValueOnce(
      flowEnvelope([flowRow(615)]),
    );
    expect((await read(614, 614)).out.data).toBeNull();
  });

  it('still returns verified flows if pots and proposals are unavailable', async () => {
    treasury.pots.mockResolvedValueOnce([]);
    actions.listActions.mockRejectedValueOnce(new Error('gateway unavailable'));
    chain.readGatewayGovernance.mockResolvedValue(flowEnvelope([flowRow(614)]));
    expect((await read(614, 614)).out.status).toBe('complete');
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
    actions.listActions.mockRejectedValueOnce(new Error('down'));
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
    actions.listActions.mockRejectedValueOnce(new Error('down'));
    await expect(read()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('marks proposals behind the requested end and has no preview limit', async () => {
    list = { ...list, epoch: 613 };
    config.set('CARDANO_NETWORK', 'preview');
    const r = await read();
    expect(r.withdrawals.reasons).toEqual(['proposals_behind']);
    expect(r.withdrawals.data?.series.at(-1)?.epoch).toBe(613);
    expect(r.netChangeLimit.reasons).toEqual(['no_curated_limit_for_network']);
  });
});
