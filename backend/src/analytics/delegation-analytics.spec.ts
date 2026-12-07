import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ConfigService } from '@nestjs/config';
import type { DRepAnalyticsService } from './drep-analytics.service';
import {
  DELEGATION_EVENTS_STATEMENT_TIMEOUT_MS,
  DelegationAnalyticsService,
} from './delegation-analytics.service';
import { sizePoint } from './delegation-analytics';
import {
  DELEGATION_EVENTS_SQL,
  STAKED_HISTORY_SQL,
} from './delegation-analytics.sql';
import { DELEGATION_SIZE_BANDS } from './delegation-analytics.types';
import { resetProfileMetricsCache } from '../governance/profile-metrics';

const tip = (epoch: number, network = 'preview') =>
  Promise.resolve({
    source: 'dbsync',
    epoch,
    block_height: 1,
    slot: 1,
    updated_at: '2026-12-01T00:00:00Z',
    data: { network },
    next_cursor: null,
  });

beforeEach(() => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  resetProfileMetricsCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetProfileMetricsCache();
});

describe('delegation analytics', () => {
  it('returns five ordered bands with exact amounts and null shares for an empty total', () => {
    const empty = sizePoint(
      100,
      DELEGATION_SIZE_BANDS.map((b) => ({
        id: b.id,
        addresses: 0,
        lovelace: '0',
      })),
    );
    expect(empty.bands).toHaveLength(5);
    expect(
      empty.bands.every(
        (b) => b.delegatorShare === null && b.lovelaceShare === null,
      ),
    ).toBe(true);
    const populated = sizePoint(
      100,
      DELEGATION_SIZE_BANDS.map((b, i) => ({
        id: b.id,
        addresses: 1,
        lovelace: String(i + 1),
      })),
    );
    expect(populated.bands[0].delegatorShare).toBe(20);
    expect(populated.bands.reduce((n, b) => n + Number(b.lovelace), 0)).toBe(
      15,
    );
  });
  it('marks a missing staked series unavailable and reuses the exact #478 series', async () => {
    const delegators = {
      source: 'same',
      status: 'complete',
      points: [{ epoch: 100, count: 2 }],
      onRecordFromEpoch: 100,
      latestEpoch: 100,
      updatedAt: null,
    };
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    const query = vi.fn().mockResolvedValue([]);
    const transaction = (
      work: (manager: { query: typeof query }) => Promise<unknown>,
    ) => work({ query });
    const dreps = {
      getDReps: vi.fn().mockResolvedValue({ delegatingAddresses: delegators }),
    };
    const service = new DelegationAnalyticsService(
      { query, transaction } as unknown as DataSource,
      {
        readGatewayGovernance: () => tip(100, 'preview'),
      } as unknown as BlockfrostService,
      new ConfigService({}),
      dreps as unknown as DRepAnalyticsService,
    );
    const result = await service.getDelegation(99, 100);
    expect(result.stakedAda.status).toBe('unavailable');
    expect(result.delegators).toBe(delegators);
    expect(result.changes.status).not.toBe('unavailable');
    expect(result.latestSize).toBeNull();
    await expect(service.getDelegation(101, 100)).rejects.toThrow();
  });
});

describe('delegation source failure and period isolation', () => {
  const delegators = {
    source: 'held',
    status: 'partial',
    onRecordFromEpoch: 90,
    latestEpoch: 100,
    updatedAt: null,
    points: [],
  };
  const snapshotBands = DELEGATION_SIZE_BANDS.map((b) => ({
    id: b.id,
    addresses: 1,
    lovelace: '100',
  }));
  const stakePoints = [99, 100].map((epoch) => ({
    epoch,
    delegatedToDReps: '1',
    automaticOptions: '2',
    noGovernanceDelegation: '3',
    total: '6',
  }));
  const setup = (
    failure?: 'events' | 'sizes' | 'dreps' | 'stake',
    latest = 100,
  ) => {
    const db = {
      transaction: vi.fn(
        (work: (manager: { query: typeof db.query }) => Promise<unknown>) =>
          work(manager),
      ),
      query: vi.fn((sql: string, params?: unknown[]) => {
        if (sql.startsWith('SET LOCAL')) return Promise.resolve([]);
        if (sql === STAKED_HISTORY_SQL)
          return failure === 'stake'
            ? Promise.reject(new Error('secret local detail'))
            : Promise.resolve([
                {
                  first_epoch: 90,
                  latest_epoch: 100,
                  updated_at: '2026-12-01Z',
                  points: stakePoints.filter(
                    (p) =>
                      p.epoch >= (params?.[1] as number) &&
                      p.epoch <= (params?.[2] as number),
                  ),
                },
              ]);
        if (sql === DELEGATION_EVENTS_SQL)
          return failure === 'events'
            ? Promise.reject(new Error('down'))
            : Promise.resolve([
                {
                  first_epoch: 90,
                  latest_epoch: 100,
                  updated_at: null,
                  points: [],
                  changed: { addresses: 0, lovelace: '0' },
                },
              ]);
        return failure === 'sizes'
          ? Promise.reject(new Error('down'))
          : Promise.resolve([
              {
                epoch_no: latest,
                observed_at: '2026-12-01Z',
                bands: snapshotBands,
              },
            ]);
      }),
    };
    const manager = {
      query: vi.fn((sql: string) => db.query(sql)),
    };
    const service = new DelegationAnalyticsService(
      db as unknown as DataSource,
      {
        readGatewayGovernance: () => tip(100),
      } as unknown as BlockfrostService,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {
        getDReps: () =>
          failure === 'dreps'
            ? Promise.reject(new Error('down'))
            : Promise.resolve({ delegatingAddresses: delegators }),
      } as unknown as DRepAnalyticsService,
    );
    return { service, db, manager };
  };
  it.each(['events', 'sizes', 'dreps', 'stake'] as const)(
    'isolates a failed %s source',
    async (failure) => {
      const { service } = setup(failure);
      const result = await service.getDelegation(99, 100);
      expect(result.stakedAda.status === 'unavailable').toBe(
        failure === 'stake',
      );
      expect(result.changes.status === 'unavailable').toBe(
        failure === 'events',
      );
      expect(result.sizes.status === 'unavailable').toBe(failure === 'sizes');
      expect(result.delegators.status === 'unavailable').toBe(
        failure === 'dreps',
      );
      if (failure === 'events')
        expect(result.changedInPeriod).toEqual({
          addresses: null,
          lovelace: null,
        });
      expect(JSON.stringify(result)).not.toContain('secret');
    },
  );
  it('serves the staked-ada split only from stored epochs for the configured network', async () => {
    const { service, db } = setup();
    const complete = await service.getDelegation(99, 100);
    expect(db.query).toHaveBeenCalledWith(STAKED_HISTORY_SQL, [
      'preview',
      99,
      100,
    ]);
    expect(complete.stakedAda).toMatchObject({
      status: 'complete',
      reason: null,
      onRecordFromEpoch: 90,
      latestEpoch: 100,
      updatedAt: '2026-12-01T00:00:00.000Z',
      points: stakePoints,
    });
    const gap = await service.getDelegation(95, 100);
    expect(gap.stakedAda).toMatchObject({
      status: 'partial',
      reason: 'epoch_stake_missing',
    });
    db.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql === STAKED_HISTORY_SQL
          ? [
              {
                first_epoch: 90,
                latest_epoch: 99,
                updated_at: null,
                points: stakePoints.slice(0, 1),
              },
            ]
          : [],
      ),
    );
    const pending = await service.getDelegation(99, 100);
    expect(pending.stakedAda).toMatchObject({
      status: 'partial',
      reason: 'latest_epoch_not_settled',
      latestEpoch: 99,
    });
    db.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql === STAKED_HISTORY_SQL
          ? [
              {
                first_epoch: null,
                latest_epoch: null,
                updated_at: null,
                points: [],
              },
            ]
          : [],
      ),
    );
    const empty = await service.getDelegation(99, 100);
    expect(empty.stakedAda).toMatchObject({
      status: 'unavailable',
      reason: 'stake_history_not_synced',
      points: [],
    });
  });
  it('only exposes latest size at the final selected epoch and reports missing snapshots', async () => {
    const { service } = setup(undefined, 99);
    const result = await service.getDelegation(98, 100);
    expect(result.sizes.status).toBe('partial');
    expect(result.latestSize).toBeNull();
    const latest = await setup().service.getDelegation(100, 100);
    expect(latest.sizes.status).toBe('complete');
    expect(latest.latestSize?.epoch).toBe(100);
  });
  it('bounds the event aggregation with a local statement timeout', async () => {
    const { service, db, manager } = setup();
    await service.getDelegation(99, 100);
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(manager.query.mock.calls.map(([sql]) => sql)).toEqual([
      `SET LOCAL statement_timeout = ${DELEGATION_EVENTS_STATEMENT_TIMEOUT_MS}`,
      DELEGATION_EVENTS_SQL,
    ]);
  });
  it('logs the cause of a failed source and of an invalid stored snapshot', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    try {
      await setup('events').service.getDelegation(99, 100);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('drep_timeline_event (down)'),
      );
      warn.mockClear();
      const { service, db } = setup();
      db.query.mockImplementation((sql: string) =>
        Promise.resolve(
          sql === DELEGATION_EVENTS_SQL ||
            sql === STAKED_HISTORY_SQL ||
            sql.startsWith('SET LOCAL')
            ? []
            : [{ epoch_no: 100, observed_at: '2026-12-01Z', bands: [] }],
        ),
      );
      const result = await service.getDelegation(99, 100);
      expect(result.sizes.reason).toBe('invalid_snapshot');
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Invalid size snapshot'),
      );
    } finally {
      warn.mockRestore();
    }
  });
  it('returns empty history before the first snapshot without inventing zero points', async () => {
    const result = await setup().service.getDelegation(20, 30);
    expect(result.sizes.status).toBe('complete');
    expect(result.sizes.points).toEqual([]);
    expect(result.sizes.onRecordFromEpoch).toBe(100);
  });
  it('rejects invalid snapshots, including duplicate bands and negative amounts', () => {
    expect(() =>
      sizePoint(1, [...snapshotBands.slice(1), snapshotBands[1]]),
    ).toThrow();
    expect(() =>
      sizePoint(1, [
        { ...snapshotBands[0], lovelace: '-1' },
        ...snapshotBands.slice(1),
      ]),
    ).toThrow();
  });
  it('returns 503 without a chain epoch, before reading any sources', async () => {
    const db = { query: vi.fn() };
    const service = new DelegationAnalyticsService(
      db as unknown as DataSource,
      {
        readGatewayGovernance: () => Promise.reject(new Error('offline')),
      } as unknown as BlockfrostService,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {} as DRepAnalyticsService,
    );
    await expect(service.getDelegation()).rejects.toThrow(
      'current chain epoch',
    );
    expect(db.query).not.toHaveBeenCalled();
  });
  it('rejects ranges over 4096 epochs before source reads', async () => {
    const db = { query: vi.fn() };
    const service = new DelegationAnalyticsService(
      db as unknown as DataSource,
      {
        readGatewayGovernance: () => tip(5000),
      } as unknown as BlockfrostService,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {} as DRepAnalyticsService,
    );
    await expect(service.getDelegation(0, 5000)).rejects.toThrow('4096');
    expect(db.query).not.toHaveBeenCalled();
  });
});
