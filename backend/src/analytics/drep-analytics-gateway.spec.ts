import type { GatewayDelegationCounts } from './gateway-delegation-counts';
import type { GatewayActions } from '../governance/gateway-actions';
import type { GatewayVotes } from '../governance/gateway-votes';
import 'reflect-metadata';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { ChainCache } from '../governance/gateway-actions';
import { DRepAnalyticsService } from './drep-analytics.service';
import {
  DREP_DISTRIBUTION_CURRENT_TTL,
  GatewayDRepDistribution,
} from './gateway-drep-distribution';
import type { GatewayTreasury } from './gateway-treasury';

const readDelegatorCounts = vi.fn().mockResolvedValue({
  status: 'complete',
  points: [{ epoch: 510, count: 7 }],
});
const counts = {
  read: readDelegatorCounts,
} as unknown as GatewayDelegationCounts;

const updated_at = '2026-12-03T10:00:00Z';
const envelope = (data: unknown) => ({
  source: 'dbsync',
  epoch: 515,
  block_height: 1,
  slot: 1,
  updated_at,
  data,
});
const concentration = {
  top10: 41.123456,
  top25: 62.5,
  top50: 80,
  top100: 100,
};
const summary = (epoch: number, extra: object = { concentration }) => ({
  epoch,
  dreps: 3,
  active_dreps: 2,
  active_lovelace: '9007199254740993',
  inactive_lovelace: '5',
  always_abstain_lovelace: '10',
  always_no_confidence_lovelace: '20',
  ...extra,
});

function gateway(fail = new Set<number>(), extra?: object) {
  const store = new Map<string, unknown>();
  const cache: ChainCache & { ttl: Map<string, number | undefined> } = {
    ttl: new Map(),
    get: <T>(key: string) => Promise.resolve((store.get(key) as T) ?? null),
    set: (key, value, ttl) => {
      store.set(key, value);
      cache.ttl.set(key, ttl);
      return Promise.resolve();
    },
  };
  const read = vi.fn((route: string) => {
    const epoch = Number(route.split('/')[1]);
    if (fail.has(epoch)) return Promise.reject(new Error('down'));
    return Promise.resolve(envelope(summary(epoch, extra)));
  });
  const chain = { readGatewayGovernance: read } as unknown as BlockfrostService;
  return {
    distribution: new GatewayDRepDistribution(chain, cache),
    read,
    cache,
  };
}

describe('DRep analytics from the gateway without a database', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps the distribution summary, including its concentration, from one read per epoch', async () => {
    const { distribution, read } = gateway();
    const [point] = await distribution.read(510, 510);
    expect(read.mock.calls).toEqual([['drep-distribution/510']]);
    expect(point).toMatchObject({
      epoch: 510,
      registered: 3,
      registeredLovelace: '9007199254740998',
      active: 2,
      votingPower: {
        delegatedToDReps: '9007199254740993',
        alwaysAbstain: '10',
        alwaysNoConfidence: '20',
        total: '9007199254741023',
      },
      concentration,
    });
  });

  it.each([
    ['missing', {}, 'has no'],
    ['null', { concentration: null }, 'has no'],
    [
      'out of range',
      { concentration: { ...concentration, top100: 100.5 } },
      'is invalid',
    ],
    [
      'out of order',
      { concentration: { ...concentration, top10: 70 } },
      'is invalid',
    ],
    [
      'incomplete',
      { concentration: { top10: 1, top25: 2, top50: 3 } },
      'is invalid',
    ],
    [
      'not numeric',
      { concentration: { ...concentration, top25: '62.5' } },
      'is invalid',
    ],
  ])(
    'keeps the epoch with a null concentration, retried soon, when the summary concentration is %s',
    async (_, extra, problem) => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => {});
      const { distribution, read, cache } = gateway(new Set(), extra);
      const [point] = await distribution.read(510, 510);
      expect(read).toHaveBeenCalledTimes(1);
      expect(point).toMatchObject({
        epoch: 510,
        active: 2,
        concentration: null,
      });
      expect(cache.ttl.get('analytics:drep-distribution:v2:510')).toBe(
        DREP_DISTRIBUTION_CURRENT_TTL,
      );
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(
          problem === 'has no'
            ? 'summary has no concentration'
            : 'summary concentration is invalid',
        ),
      );
    },
  );

  it('caches finished epochs permanently, near-tip epochs briefly, and coalesces reads', async () => {
    const { distribution, read, cache } = gateway();
    await Promise.all([
      distribution.read(510, 514),
      distribution.read(510, 514),
    ]);
    const calls = read.mock.calls.length;
    expect(calls).toBe(5);
    expect(cache.ttl.get('analytics:drep-distribution:v2:514')).toBe(
      DREP_DISTRIBUTION_CURRENT_TTL,
    );
    expect(cache.ttl.get('analytics:drep-distribution:v2:513')).toBeUndefined();
    await distribution.read(510, 514);
    expect(read.mock.calls.length).toBe(calls);
  });

  it('reports gaps rather than zeroes and marks unsourced series unavailable', async () => {
    const { distribution } = gateway(new Set([511]));
    const actions = {
      listActions: vi.fn().mockRejectedValue(new Error('down')),
    } as unknown as GatewayActions;
    const votes = { tally: vi.fn() } as unknown as GatewayVotes;
    const treasury = { tip: () => Promise.resolve(515) };
    const service = new DRepAnalyticsService(
      distribution,
      treasury as unknown as GatewayTreasury,
      actions,
      votes,
      counts,
    );
    const r = await service.getDReps('510', '512');
    expect(r.activeDReps).toMatchObject({
      status: 'partial',
      reason: 'gateway_epoch_gap',
    });
    expect(r.activeDReps.points.map((p) => p.epoch)).toEqual([510, 512]);
    expect(r.concentration).toMatchObject({
      source: 'Cardano gateway / drep-distribution',
      status: 'partial',
      points: [
        { epoch: 510, ...concentration },
        { epoch: 512, ...concentration },
      ],
    });
    expect(r.delegatingAddresses).toMatchObject({
      status: 'complete',
      points: [{ epoch: 510, count: 7 }],
    });
    expect(readDelegatorCounts).toHaveBeenCalledWith(
      { from: 510, to: 512 },
      515,
    );
    expect(r.turnout).toMatchObject({
      status: 'unavailable',
      reason: 'proposal_list_unavailable',
    });
  });

  it('starts delegator counts without waiting for distribution', async () => {
    const { distribution } = gateway();
    const epochs = await distribution.read(510, 510);
    let release!: () => void;
    const waiting = new Promise<typeof epochs>((resolve) => {
      release = () => resolve(epochs);
    });
    vi.spyOn(distribution, 'read').mockReturnValue(waiting);
    const readCounts = vi
      .fn()
      .mockResolvedValue({ status: 'complete', points: [] });
    const service = new DRepAnalyticsService(
      distribution,
      { tip: () => Promise.resolve(515) } as unknown as GatewayTreasury,
      {
        listActions: vi.fn().mockResolvedValue({ actions: [], epoch: 515 }),
      } as unknown as GatewayActions,
      { tally: vi.fn() } as unknown as GatewayVotes,
      { read: readCounts } as unknown as GatewayDelegationCounts,
    );
    const response = service.getDReps(510, 510);
    await Promise.resolve();
    const started = readCounts.mock.calls.length;
    release();
    await response;
    expect(started).toBe(1);
  });

  it('returns 503 when no epoch or no tip is available', async () => {
    const { distribution } = gateway(new Set([510, 511]));
    const actions = {
      listActions: vi.fn().mockResolvedValue({ actions: [], epoch: 515 }),
    } as unknown as GatewayActions;
    const votes = { tally: vi.fn() } as unknown as GatewayVotes;
    const ok = new DRepAnalyticsService(
      distribution,
      {
        tip: () => Promise.resolve(515),
      } as unknown as GatewayTreasury,
      actions,
      votes,
      counts,
    );
    await expect(ok.getDReps('510', '511')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    const noTip = new DRepAnalyticsService(
      distribution,
      {
        tip: () => Promise.resolve(null),
      } as unknown as GatewayTreasury,
      actions,
      votes,
      counts,
    );
    await expect(noTip.getDReps('510', '511')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
