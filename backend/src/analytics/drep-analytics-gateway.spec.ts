import 'reflect-metadata';
import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { ChainCache } from '../governance/gateway-actions';
import { DRepAnalyticsService } from './drep-analytics.service';
import {
  concentrationOf,
  DREP_DISTRIBUTION_CURRENT_TTL,
  GatewayDRepDistribution,
} from './gateway-drep-distribution';
import type { GatewayTreasury } from './gateway-treasury';

const updated_at = '2026-12-03T10:00:00Z';
const envelope = (data: unknown, next_cursor: string | null = null) => ({
  source: 'dbsync',
  epoch: 515,
  block_height: 1,
  slot: 1,
  updated_at,
  data,
  next_cursor,
});
const summary = (epoch: number) => ({
  epoch,
  dreps: 3,
  active_dreps: 2,
  active_lovelace: '9007199254740993',
  inactive_lovelace: '5',
  always_abstain_lovelace: '10',
  always_no_confidence_lovelace: '20',
});

function gateway(fail = new Set<number>()) {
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
  const read = vi.fn((route: string, query?: { after?: string }) => {
    const epoch = Number(route.split('/')[1]);
    if (fail.has(epoch)) return Promise.reject(new Error('down'));
    if (!route.endsWith('/dreps'))
      return Promise.resolve(envelope(summary(epoch)));
    return Promise.resolve(
      query?.after
        ? envelope([
            { drep_id: 'drep1b', amount: '3', active: true },
            { drep_id: 'drep1old', amount: '5', active: false },
          ])
        : envelope(
            [
              { drep_id: 'drep1a', amount: '9007199254740990', active: true },
              { drep_id: 'drep_always_abstain', amount: '10', active: null },
            ],
            'c1',
          ),
    );
  });
  const chain = { readGatewayGovernance: read } as unknown as BlockfrostService;
  return {
    distribution: new GatewayDRepDistribution(chain, cache),
    read,
    cache,
  };
}

describe('DRep analytics from the gateway without a database', () => {
  it('maps the distribution summary with exact lovelace and pages concentration', async () => {
    const { distribution } = gateway();
    const [point] = await distribution.read(510, 510);
    expect(point).toMatchObject({
      epoch: 510,
      registered: 3,
      active: 2,
      votingPower: {
        delegatedToDReps: '9007199254740993',
        alwaysAbstain: '10',
        alwaysNoConfidence: '20',
        total: '9007199254741023',
      },
    });
    expect(point.concentration?.top10).toBe(100);
  });

  it('caches finished epochs permanently, near-tip epochs briefly, and coalesces reads', async () => {
    const { distribution, read, cache } = gateway();
    await Promise.all([
      distribution.read(510, 514),
      distribution.read(510, 514),
    ]);
    const calls = read.mock.calls.length;
    expect(calls).toBe(15);
    expect(cache.ttl.get('analytics:drep-distribution:v1:514')).toBe(
      DREP_DISTRIBUTION_CURRENT_TTL,
    );
    expect(cache.ttl.get('analytics:drep-distribution:v1:513')).toBeUndefined();
    await distribution.read(510, 514);
    expect(read.mock.calls.length).toBe(calls);
  });

  it('reports gaps rather than zeroes and marks unsourced series unavailable', async () => {
    const { distribution } = gateway(new Set([511]));
    const treasury = { tip: () => Promise.resolve(515) };
    const service = new DRepAnalyticsService(
      distribution,
      treasury as unknown as GatewayTreasury,
    );
    const r = await service.getDReps('510', '512');
    expect(r.activeDReps).toMatchObject({
      status: 'partial',
      reason: 'gateway_epoch_gap',
    });
    expect(r.activeDReps.points.map((p) => p.epoch)).toEqual([510, 512]);
    expect(r.delegatingAddresses).toMatchObject({
      status: 'unavailable',
      reason: 'no_gateway_source',
      points: [],
    });
    expect(r.turnout).toMatchObject({
      status: 'unavailable',
      reason: 'not_migrated',
    });
  });

  it('returns 503 when no epoch or no tip is available', async () => {
    const { distribution } = gateway(new Set([510, 511]));
    const ok = new DRepAnalyticsService(distribution, {
      tip: () => Promise.resolve(515),
    } as unknown as GatewayTreasury);
    await expect(ok.getDReps('510', '511')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    const noTip = new DRepAnalyticsService(distribution, {
      tip: () => Promise.resolve(null),
    } as unknown as GatewayTreasury);
    await expect(noTip.getDReps('510', '511')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('ranks concentration like the directory', () => {
    expect(concentrationOf([1n, 3n])).toEqual({
      top10: 100,
      top25: 100,
      top50: 100,
      top100: 100,
    });
    expect(concentrationOf([])).toEqual({
      top10: 0,
      top25: 0,
      top50: 0,
      top100: 0,
    });
  });
});
