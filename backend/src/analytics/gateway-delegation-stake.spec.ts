import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayDelegationStake } from './gateway-delegation-stake';

const row = (epoch: number) => ({
  epoch,
  observed_at: '2026-12-10T00:00:00Z',
  delegated_to_dreps: '9007199254740993',
  automatic_options: '2',
  no_governance_delegation: '10',
  total: '9007199254741005',
});
const envelope = (data: unknown, freshness = 'current') => ({
  data,
  freshness,
  epoch: 1509,
});

function setup(
  network = 'preview',
  enabled = 'true',
  shared: string | undefined = undefined,
) {
  const readGatewayGovernance = vi.fn();
  const storage = new Map<string, unknown>();
  const set = vi.fn((key: string, value: unknown) => {
    storage.set(key, value);
    return Promise.resolve();
  });
  const config = new ConfigService({
    CARDANO_NETWORK: network,
    PREVIEW_DELEGATION_STAKE_ENABLED: enabled,
    DELEGATION_STAKE_ENABLED: shared,
  });
  const runtime = runtimeFixture(config);
  const reader = new GatewayDelegationStake(
    runtime,
    config,
    { readGatewayGovernance } as unknown as BlockfrostService,
    {
      get: <T>(key: string) =>
        Promise.resolve((storage.get(key) as T | undefined) ?? null),
      set,
    },
  );
  return { reader, readGatewayGovernance, set, storage, runtime };
}

beforeEach(() =>
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}),
);
afterEach(() => vi.restoreAllMocks());

describe('Preview gateway delegation stake', () => {
  it.each([
    ['preview', 'false'],
    ['mainnet', 'true'],
  ])('is off for %s with switch %s', async (network, flag) => {
    const { reader, readGatewayGovernance } = setup(network, flag);
    expect(await reader.read({ from: 1499, to: 1500 }, 1509)).toBeNull();
    expect(readGatewayGovernance).not.toHaveBeenCalled();
  });

  it.each(['preview', 'mainnet'])(
    'supports independently enabled %s',
    async (network) => {
      const { reader, readGatewayGovernance } = setup(network, 'false', 'true');
      readGatewayGovernance.mockResolvedValue(envelope([row(1499)]));
      expect(await reader.read({ from: 1499, to: 1499 }, 1509)).toMatchObject({
        status: 'complete',
        points: [expect.objectContaining({ epoch: 1499 })],
      });
    },
  );

  it('lets an explicit disable override the legacy Preview switch', async () => {
    const { reader, readGatewayGovernance } = setup('preview', 'true', 'false');
    expect(await reader.read({ from: 1499, to: 1499 }, 1509)).toBeNull();
    expect(readGatewayGovernance).not.toHaveBeenCalled();
  });

  it('does not enable unknown networks', async () => {
    const { reader, readGatewayGovernance } = setup('preprod', 'true', 'true');
    expect(await reader.read({ from: 1499, to: 1499 }, 1509)).toBeNull();
    expect(readGatewayGovernance).not.toHaveBeenCalled();
  });

  it('maps exact lovelace across bounded windows and omits unrecorded epochs', async () => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance
      .mockResolvedValueOnce(envelope([row(1499), row(1498)]))
      .mockResolvedValueOnce(envelope([row(1501)]));
    const result = await reader.read({ from: 1499, to: 1501 }, 1509);
    expect(readGatewayGovernance.mock.calls).toEqual([
      ['delegation-stake', { from: 1400, to: 1499 }],
      ['delegation-stake', { from: 1500, to: 1599 }],
    ]);
    expect(result).toMatchObject({
      status: 'partial',
      latestEpoch: 1501,
      updatedAt: row(1501).observed_at,
      onRecordFromEpoch: null,
      reason: 'gateway_delegation_stake_gap',
    });
    expect(result?.points).toEqual(
      [1499, 1501].map((epoch) => ({
        epoch,
        delegatedToDReps: '9007199254740993',
        automaticOptions: '2',
        noGovernanceDelegation: '10',
        total: '9007199254741005',
      })),
    );
  });

  it('coalesces overlapping reads and caches verified windows with a TTL', async () => {
    const { reader, readGatewayGovernance, set } = setup();
    readGatewayGovernance.mockResolvedValue(envelope([row(1499)]));
    const period = { from: 1499, to: 1499 };
    await expect(
      Promise.all([reader.read(period, 1509), reader.read(period, 1509)]),
    ).resolves.toEqual([
      expect.objectContaining({ status: 'complete', reason: null }),
      expect.objectContaining({ status: 'complete', reason: null }),
    ]);
    expect((await reader.read(period, 1509))?.status).toBe('complete');
    expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith(
      'analytics:delegation-stake:v2:1400',
      expect.any(Array),
      60,
    );
  });

  it('shows settled stake from a stale tip without filling the unindexed epochs', async () => {
    const { reader, readGatewayGovernance } = setup('mainnet', 'false', 'true');
    readGatewayGovernance.mockResolvedValue({
      ...envelope([row(1500)], 'stale'),
      epoch: 1501,
    });
    expect(await reader.read({ from: 1500, to: 1502 }, 1503)).toMatchObject({
      status: 'partial',
      latestEpoch: 1500,
      updatedAt: row(1500).observed_at,
      reason: 'gateway_delegation_stake_gap',
      points: [{ epoch: 1500, total: '9007199254741005' }],
    });
  });

  it.each([
    envelope([row(1499), row(1499)]),
    envelope([{ ...row(1499), total: '0' }]),
    envelope([row(1500)]),
    envelope([{ ...row(1499), observed_at: 'invalid' }]),
    { ...envelope([row(1499)]), epoch: 1499 },
  ])('does not publish inconsistent gateway observations', async (answer) => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance.mockResolvedValue(answer);
    expect(await reader.read({ from: 1499, to: 1499 }, 1509)).toMatchObject({
      status: 'unavailable',
      points: [],
      latestEpoch: null,
    });
  });

  it('reports the open epoch apart from a gap in closed epochs', async () => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance.mockResolvedValue({
      ...envelope([row(1498), row(1499)]),
      epoch: 1500,
    });
    expect(await reader.read({ from: 1498, to: 1500 }, 1500)).toMatchObject({
      status: 'partial',
      latestEpoch: 1499,
      reason: 'latest_epoch_not_settled',
    });
    expect(await reader.read({ from: 1500, to: 1500 }, 1500)).toMatchObject({
      status: 'unavailable',
      points: [],
      reason: 'latest_epoch_not_settled',
    });
  });

  it('preserves good windows during a partial outage and retries after eviction', async () => {
    const { reader, readGatewayGovernance, storage } = setup();
    readGatewayGovernance
      .mockResolvedValueOnce(envelope([row(1499)]))
      .mockRejectedValueOnce(new Error('down'));
    const period = { from: 1499, to: 1500 };
    expect(await reader.read(period, 1509)).toMatchObject({
      status: 'partial',
      latestEpoch: 1499,
    });
    await reader.read(period, 1509);
    expect(readGatewayGovernance).toHaveBeenCalledTimes(2);
    storage.delete('analytics:delegation-stake:v2:1500');
    readGatewayGovernance.mockResolvedValueOnce(envelope([row(1500)]));
    expect(await reader.read(period, 1509)).toMatchObject({
      status: 'complete',
      latestEpoch: 1500,
    });
    expect(readGatewayGovernance).toHaveBeenCalledTimes(3);
  });
});

it('rechecks the runtime switch before using a cached Preview gateway series', async () => {
  const { reader, readGatewayGovernance, runtime } = setup('preview', 'false');
  const decision = vi.spyOn(runtime, 'isEnabled');
  const period = { from: 1499, to: 1499 };
  expect(await reader.read(period, 1509)).toBeNull();
  expect(readGatewayGovernance).not.toHaveBeenCalled();
  decision.mockReturnValue(true);
  readGatewayGovernance.mockResolvedValue(envelope([row(1499)]));
  expect(await reader.read(period, 1509)).toMatchObject({ status: 'complete' });
  decision.mockReturnValue(false);
  expect(await reader.read(period, 1509)).toBeNull();
  expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
  expect(decision).toHaveBeenCalledWith('delegation-stake');
});
