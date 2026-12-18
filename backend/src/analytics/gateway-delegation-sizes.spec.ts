import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayDelegationSizes } from './gateway-delegation-sizes';

const IDS = ['under500', '500to10k', '10kto100k', '100kto1m', '1mandmore'];
const bands = (addresses: number[], lovelace: string[]) =>
  IDS.map((band, i) => ({
    band,
    addresses: addresses[i],
    lovelace: lovelace[i],
  }));
const row = (
  epoch: number,
  addresses = [2, 0, 0, 0, 1],
  lovelace = ['5077', '0', '0', '0', '9007199254741000'],
) => ({
  epoch,
  boundary_hash: 'ab'.repeat(32),
  bands: bands(addresses, lovelace),
  observed_at: '2026-12-10T00:00:00Z',
});
const envelope = (data: unknown) => ({
  data,
  freshness: 'current',
  epoch: 1509,
});

function setup(network = 'mainnet', enabled: string | undefined = 'true') {
  const readGatewayGovernance = vi.fn();
  const storage = new Map<string, unknown>();
  const config = new ConfigService({
    CARDANO_NETWORK: network,
    DELEGATION_SIZES_ENABLED: enabled,
  });
  const runtime = runtimeFixture(config);
  const reader = new GatewayDelegationSizes(
    runtime,
    config,
    { readGatewayGovernance } as unknown as BlockfrostService,
    {
      get: <T>(key: string) =>
        Promise.resolve((storage.get(key) as T | undefined) ?? null),
      set: (key: string, value: unknown) => {
        storage.set(key, value);
        return Promise.resolve();
      },
    },
  );
  return { reader, readGatewayGovernance, runtime, storage };
}

beforeEach(() =>
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}),
);
afterEach(() => vi.restoreAllMocks());

describe('gateway delegation size bands', () => {
  it.each([
    ['mainnet', 'false'],
    ['mainnet', ''],
    ['preprod', 'true'],
  ])('stays off on %s with the switch %s', async (network, enabled) => {
    const { reader, readGatewayGovernance } = setup(network, enabled);
    expect(await reader.read({ from: 1500, to: 1501 }, 1509)).toBeNull();
    expect(readGatewayGovernance).not.toHaveBeenCalled();
  });

  it('serves each opening with its band shares from one cached window', async () => {
    const { reader, readGatewayGovernance, storage } = setup();
    readGatewayGovernance.mockResolvedValue(
      envelope([
        row(1500),
        row(1501, [0, 0, 0, 0, 0], ['0', '0', '0', '0', '0']),
      ]),
    );
    const series = await reader.read({ from: 1500, to: 1501 }, 1509);
    expect(readGatewayGovernance).toHaveBeenCalledWith('delegation-sizes', {
      from: 1500,
      to: 1599,
    });
    expect(series).toMatchObject({
      source: 'Cardano gateway / delegation-sizes',
      status: 'complete',
      latestEpoch: 1501,
      updatedAt: '2026-12-10T00:00:00Z',
      reason: null,
    });
    expect(series?.points[0]).toEqual({
      epoch: 1500,
      bands: [
        {
          id: 'under500',
          addresses: 2,
          lovelace: '5077',
          delegatorShare: (2 / 3) * 100,
          lovelaceShare: 0,
        },
        {
          id: '500to10k',
          addresses: 0,
          lovelace: '0',
          delegatorShare: 0,
          lovelaceShare: 0,
        },
        {
          id: '10kto100k',
          addresses: 0,
          lovelace: '0',
          delegatorShare: 0,
          lovelaceShare: 0,
        },
        {
          id: '100kto1m',
          addresses: 0,
          lovelace: '0',
          delegatorShare: 0,
          lovelaceShare: 0,
        },
        {
          id: '1mandmore',
          addresses: 1,
          lovelace: '9007199254741000',
          delegatorShare: (1 / 3) * 100,
          lovelaceShare: 99.9999,
        },
      ],
    });
    // No banded address: shares are unknown, not zero.
    expect(
      series?.points[1].bands.every(
        (b) => b.delegatorShare === null && b.lovelaceShare === null,
      ),
    ).toBe(true);
    expect(storage.has('analytics:delegation-sizes:v2:1500')).toBe(true);
    await reader.read({ from: 1500, to: 1501 }, 1509);
    expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
  });

  it('marks the open epoch unsettled and a missing settled opening as a gap', async () => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance.mockResolvedValue(envelope([row(1507), row(1508)]));
    expect(await reader.read({ from: 1507, to: 1509 }, 1509)).toMatchObject({
      status: 'partial',
      reason: 'latest_epoch_not_settled',
    });
    const gapped = setup();
    gapped.readGatewayGovernance.mockResolvedValue(
      envelope([row(1502), row(1504)]),
    );
    expect(
      await gapped.reader.read({ from: 1502, to: 1504 }, 1509),
    ).toMatchObject({
      status: 'partial',
      reason: 'gateway_delegation_sizes_gap',
    });
  });

  it.each([
    ['four bands', { ...row(1500), bands: row(1500).bands.slice(1) }],
    [
      'bands out of order',
      { ...row(1500), bands: [...row(1500).bands].reverse() },
    ],
    ['an unsettled opening', row(1509)],
    ['a fractional amount', row(1500, undefined, ['1.5', '0', '0', '0', '0'])],
  ])('drops a window holding %s as a gap', async (_case, bad) => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance.mockResolvedValue(envelope([bad]));
    expect(await reader.read({ from: 1500, to: 1500 }, 1509)).toMatchObject({
      status: 'unavailable',
      points: [],
      reason: 'gateway_delegation_sizes_gap',
    });
  });

  it('rechecks the switch before serving a cached window', async () => {
    const { reader, readGatewayGovernance, runtime } = setup();
    const decision = vi.spyOn(runtime, 'isEnabled');
    readGatewayGovernance.mockResolvedValue(envelope([row(1500)]));
    expect(await reader.read({ from: 1500, to: 1500 }, 1509)).not.toBeNull();
    decision.mockReturnValue(false);
    expect(await reader.read({ from: 1500, to: 1500 }, 1509)).toBeNull();
    expect(decision).toHaveBeenCalledWith('delegation-sizes');
  });
});
