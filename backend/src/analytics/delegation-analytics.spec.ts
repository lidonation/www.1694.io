import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayDelegationStake } from './gateway-delegation-stake';
import type { GatewayDelegationSizes } from './gateway-delegation-sizes';
import type { GatewayDelegationMovements } from './gateway-delegation-movements';
import {
  DELEGATOR_COUNT_SOURCE,
  type GatewayDelegationCounts,
} from './gateway-delegation-counts';
import {
  DELEGATION_UNAVAILABLE,
  DelegationAnalyticsService,
} from './delegation-analytics.service';
import { DELEGATION_SIZE_BANDS } from './delegation-analytics.types';
import { resetProfileMetricsCache } from '../governance/profile-metrics';

const tip = (epoch: number) =>
  Promise.resolve({
    source: 'dbsync',
    epoch,
    block_height: 1,
    slot: 1,
    updated_at: '2026-12-01T00:00:00Z',
    data: { network: 'preview' },
    next_cursor: null,
  });
const delegators = {
  source: 'same',
  status: 'complete',
  points: [{ epoch: 100, count: 2 }],
  onRecordFromEpoch: 100,
  latestEpoch: 100,
  updatedAt: null,
};
const setup = (readCounts = vi.fn().mockResolvedValue(delegators)) => {
  const readGatewayGovernance = vi.fn(() => tip(100));
  const read = vi.fn().mockResolvedValue(null);
  const readSizes = vi.fn().mockResolvedValue(null);
  const readMovements = vi.fn().mockResolvedValue(null);
  const service = new DelegationAnalyticsService(
    { readGatewayGovernance } as unknown as BlockfrostService,
    { read: readCounts } as unknown as GatewayDelegationCounts,
    { read } as unknown as GatewayDelegationStake,
    { read: readSizes } as unknown as GatewayDelegationSizes,
    { read: readMovements } as unknown as GatewayDelegationMovements,
  );
  return {
    service,
    readCounts,
    readGatewayGovernance,
    read,
    readSizes,
    readMovements,
  };
};

beforeEach(() => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  resetProfileMetricsCache();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetProfileMetricsCache();
});

describe('delegation analytics without synced tables', () => {
  it('reports non-reproducible series unavailable with a reason and never approximates', async () => {
    const { service, readCounts } = setup();
    const result = await service.getDelegation(99, 100);
    for (const part of ['stakedAda', 'changes', 'sizes'] as const) {
      expect(result[part]).toEqual({
        ...DELEGATION_UNAVAILABLE[part],
        status: 'unavailable',
        onRecordFromEpoch: null,
        latestEpoch: null,
        updatedAt: null,
        points: [],
      });
      expect(result[part].reason).toMatch(/^gateway_/);
    }
    expect(result.latestSize).toBeNull();
    expect(result.changedInPeriod).toEqual({ addresses: null, lovelace: null });
    expect(result.sizeBands).toBe(DELEGATION_SIZE_BANDS);
    expect(result.delegators).toBe(delegators);
    expect(result.period).toEqual({ from: 99, to: 100 });
    expect(readCounts).toHaveBeenCalledWith({ from: 99, to: 100 }, 100);
  });

  it('returns the gateway stake series without replacing any other chart', async () => {
    const { service, read } = setup();
    const stakedAda = { status: 'partial', points: [{ epoch: 99 }] };
    read.mockResolvedValue(stakedAda);
    const result = await service.getDelegation(99, 100);
    expect(read).toHaveBeenCalledWith({ from: 99, to: 100 }, 100);
    expect(result.stakedAda).toBe(stakedAda);
    expect(result.delegators).toBe(delegators);
    expect(result.sizes.status).toBe('unavailable');
    expect(result.changes.status).toBe('unavailable');
  });

  it('serves the gateway size bands and movements when their switches are on', async () => {
    const { service, readSizes, readMovements } = setup();
    const point = (epoch: number) => ({ epoch, bands: [] });
    const sizes = { status: 'complete', points: [point(99), point(100)] };
    const changes = { status: 'partial', points: [{ epoch: 99 }] };
    readSizes.mockResolvedValue(sizes);
    readMovements.mockResolvedValue(changes);
    const result = await service.getDelegation(99, 100);
    expect(readSizes).toHaveBeenCalledWith({ from: 99, to: 100 }, 100);
    expect(readMovements).toHaveBeenCalledWith({ from: 99, to: 100 }, 100);
    expect(result.sizes).toBe(sizes);
    expect(result.changes).toBe(changes);
    // The period's final epoch only; per-epoch aggregates never give distinct period totals.
    expect(result.latestSize).toEqual(point(100));
    expect(result.changedInPeriod).toEqual({ addresses: null, lovelace: null });
    readSizes.mockResolvedValue({ status: 'partial', points: [point(99)] });
    expect((await service.getDelegation(99, 100)).latestSize).toBeNull();
  });

  it('keeps the response when a size or movement reader rejects', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    const { service, readSizes, readMovements } = setup();
    readSizes.mockRejectedValue(new Error('detail'));
    readMovements.mockRejectedValue(new Error('detail'));
    const result = await service.getDelegation(99, 100);
    expect(result.sizes.reason).toBe(DELEGATION_UNAVAILABLE.sizes.reason);
    expect(result.changes.reason).toBe(DELEGATION_UNAVAILABLE.changes.reason);
    expect(JSON.stringify(result)).not.toContain('detail');
  });

  it('keeps the response when the delegator counts fail, without leaking the cause', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const { service } = setup(vi.fn().mockRejectedValue(new Error('detail')));
    const result = await service.getDelegation(99, 100);
    expect(result.delegators.status).toBe('unavailable');
    expect(result.delegators.source).toBe(DELEGATOR_COUNT_SOURCE);
    expect(result.delegators.points).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('detail');
    expect(warn).toHaveBeenCalled();
  });

  it('keeps the response when the stake reader rejects, without leaking the cause', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const { service, read } = setup();
    read.mockRejectedValue(new Error('detail'));
    const result = await service.getDelegation(99, 100);
    expect(result.stakedAda).toMatchObject({
      status: 'unavailable',
      reason: DELEGATION_UNAVAILABLE.stakedAda.reason,
    });
    expect(result.delegators).toBe(delegators);
    expect(JSON.stringify(result)).not.toContain('detail');
    expect(warn).toHaveBeenCalled();
  });

  it('rejects an invalid period and answers 503 without a chain epoch', async () => {
    const { service } = setup();
    await expect(service.getDelegation(101, 100)).rejects.toThrow();
    resetProfileMetricsCache();
    const down = new DelegationAnalyticsService(
      {
        readGatewayGovernance: () => Promise.reject(new Error('down')),
      } as unknown as BlockfrostService,
      { read: vi.fn() } as unknown as GatewayDelegationCounts,
      { read: vi.fn() } as unknown as GatewayDelegationStake,
      { read: vi.fn() } as unknown as GatewayDelegationSizes,
      { read: vi.fn() } as unknown as GatewayDelegationMovements,
    );
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    await expect(down.getDelegation(99, 100)).rejects.toThrow(
      'The current chain epoch is unavailable.',
    );
  });
});
