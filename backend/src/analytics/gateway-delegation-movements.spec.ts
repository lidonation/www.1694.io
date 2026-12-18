import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayDelegationMovements } from './gateway-delegation-movements';

const row = (epoch: number) => ({
  epoch,
  boundary_hash: 'ab'.repeat(32),
  first: { addresses: 6, lovelace: '9007199254746100' },
  changed: { addresses: 1, lovelace: '77' },
  removed: { addresses: 0, lovelace: '0' },
  observed_at: '2026-12-10T00:00:00Z',
});
const envelope = (data: unknown) => ({
  data,
  freshness: 'current',
  epoch: 1509,
});

function setup(network = 'preview', enabled: string | undefined = 'true') {
  const readGatewayGovernance = vi.fn();
  const config = new ConfigService({
    CARDANO_NETWORK: network,
    DELEGATION_MOVEMENTS_ENABLED: enabled,
  });
  const storage = new Map<string, unknown>();
  const reader = new GatewayDelegationMovements(
    runtimeFixture(config),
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
  return { reader, readGatewayGovernance };
}

beforeEach(() =>
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}),
);
afterEach(() => vi.restoreAllMocks());

describe('gateway delegation movements', () => {
  it('stays off without its switch', async () => {
    const { reader, readGatewayGovernance } = setup('preview', 'false');
    expect(await reader.read({ from: 1500, to: 1501 }, 1509)).toBeNull();
    expect(readGatewayGovernance).not.toHaveBeenCalled();
  });

  it('serves each epoch as first, changed and removed addresses with lovelace', async () => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance.mockResolvedValue(envelope([row(1500), row(1501)]));
    const series = await reader.read({ from: 1500, to: 1501 }, 1509);
    expect(readGatewayGovernance).toHaveBeenCalledWith('delegation-movements', {
      from: 1500,
      to: 1599,
    });
    expect(series).toMatchObject({
      source: 'Cardano gateway / delegation-movements',
      status: 'complete',
      latestEpoch: 1501,
      reason: null,
    });
    expect(series?.points[0]).toEqual({
      epoch: 1500,
      first: { addresses: 6, lovelace: '9007199254746100' },
      changed: { addresses: 1, lovelace: '77' },
      removed: { addresses: 0, lovelace: '0' },
    });
  });

  it('settles epoch E only once opening E+1 is settled', async () => {
    const { reader, readGatewayGovernance } = setup();
    // 1508 closes at 1509's opening, which belongs to the open epoch.
    readGatewayGovernance.mockResolvedValue(envelope([row(1507)]));
    expect(await reader.read({ from: 1507, to: 1508 }, 1509)).toMatchObject({
      status: 'partial',
      reason: 'latest_epoch_not_settled',
    });
    // A row the gateway claims for 1508 is not settled yet: dropped, never shown.
    const fresh = setup();
    fresh.readGatewayGovernance.mockResolvedValue(
      envelope([row(1500), row(1508)]),
    );
    expect(
      await fresh.reader.read({ from: 1508, to: 1508 }, 1509),
    ).toMatchObject({
      status: 'unavailable',
      points: [],
      reason: 'latest_epoch_not_settled',
    });
  });

  it('reports a missing settled epoch as a gap and drops a negative count', async () => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance.mockResolvedValue(envelope([row(1500), row(1502)]));
    expect(await reader.read({ from: 1500, to: 1502 }, 1509)).toMatchObject({
      status: 'partial',
      reason: 'gateway_delegation_movements_gap',
    });
    readGatewayGovernance.mockResolvedValue(
      envelope([{ ...row(1400), removed: { addresses: -1, lovelace: '0' } }]),
    );
    expect(await reader.read({ from: 1400, to: 1400 }, 1509)).toMatchObject({
      status: 'unavailable',
      points: [],
    });
  });
});
