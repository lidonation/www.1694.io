import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayDelegationCounts } from './gateway-delegation-counts';

// `addresses` is the broader count (automatic options included); the app
// publishes only `dreps`, the addresses delegated to a DRep.
const row = (epoch: number, dreps: number | null = 5, addresses = 7) => ({
  epoch,
  addresses,
  dreps,
  observed_at: '2026-12-13T00:00:00Z',
});
const legacyRow = Object.fromEntries(
  Object.entries(row(1500)).filter(([key]) => key !== 'dreps'),
);
function setup(network = 'preview', enabled = 'true') {
  const readGatewayGovernance = vi.fn();
  const storage = new Map<string, unknown>();
  const reader = new GatewayDelegationCounts(
    runtimeFixture(
      new ConfigService({
        CARDANO_NETWORK: network,
        DELEGATION_COUNT_ENABLED: enabled,
      }),
    ),
    new ConfigService({
      CARDANO_NETWORK: network,
      DELEGATION_COUNT_ENABLED: enabled,
    }),
    { readGatewayGovernance } as unknown as BlockfrostService,
    {
      get: <T>(key: string) => Promise.resolve((storage.get(key) as T) ?? null),
      set: (key: string, value: unknown) => {
        storage.set(key, value);
        return Promise.resolve();
      },
    },
  );
  return { reader, readGatewayGovernance, storage };
}
const envelope = (data: unknown) => ({
  epoch: 1502,
  freshness: 'current',
  data,
});

describe('shared gateway delegator history', () => {
  it.each(['preview', 'mainnet'])(
    'reads DRep-only counts including verified zero on %s',
    async (network) => {
      const { reader, readGatewayGovernance } = setup(network);
      readGatewayGovernance.mockResolvedValue(
        envelope([row(1500), row(1501, 0, 2)]),
      );
      expect(await reader.read({ from: 1500, to: 1501 }, 1502)).toMatchObject({
        status: 'complete',
        source: 'Cardano gateway / delegation-count (DRep only)',
        points: [
          { epoch: 1500, count: 5 },
          { epoch: 1501, count: 0 },
        ],
      });
      expect(readGatewayGovernance).toHaveBeenCalledWith('delegation-count', {
        from: 1500,
        to: 1599,
      });
    },
  );
  it('coalesces reads for both analytics consumers', async () => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance.mockResolvedValue(envelope([row(1500)]));
    await Promise.all([
      reader.read({ from: 1500, to: 1500 }, 1502),
      reader.read({ from: 1500, to: 1500 }, 1502),
    ]);
    expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
  });
  it.each([
    envelope([row(1500, -1)]),
    envelope([row(1500, 0.5)]),
    envelope([row(1500, Number.MAX_SAFE_INTEGER + 1)]),
    envelope([row(1500, 8, 7)]),
    envelope([row(1500, 5, -1)]),
    envelope([row(1500), row(1500)]),
    envelope([row(1499)]),
    envelope([row(1502)]),
  ])('does not publish invalid observations', async (response) => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance.mockResolvedValue(response);
    expect(await reader.read({ from: 1500, to: 1501 }, 1502)).toMatchObject({
      status: 'unavailable',
      points: [],
    });
  });
  it('shows settled counts from a stale tip without filling the unindexed epochs', async () => {
    const { reader, readGatewayGovernance } = setup('mainnet');
    readGatewayGovernance.mockResolvedValue({
      ...envelope([row(1500)]),
      epoch: 1501,
      freshness: 'stale',
    });
    expect(await reader.read({ from: 1500, to: 1502 }, 1503)).toMatchObject({
      status: 'partial',
      latestEpoch: 1500,
      updatedAt: row(1500).observed_at,
      reason: 'gateway_delegation_count_gap',
      points: [{ epoch: 1500, count: 5 }],
    });
  });

  it.each([
    ['null', row(1500, null)],
    ['absent', legacyRow],
  ])(
    'keeps an opening without a DRep-only figure missing, not zero (%s)',
    async (_case, opening) => {
      const { reader, readGatewayGovernance } = setup();
      readGatewayGovernance.mockResolvedValue(envelope([opening, row(1501)]));
      expect(await reader.read({ from: 1500, to: 1501 }, 1502)).toMatchObject({
        status: 'partial',
        reason: 'gateway_delegation_count_gap',
        points: [{ epoch: 1501, count: 5 }],
      });
    },
  );

  it('never serves broader counts cached before the DRep-only split', async () => {
    const { reader, readGatewayGovernance, storage } = setup();
    storage.set('analytics:delegation-count:v1:preview:1500', [
      { epoch: 1500, count: 7, observedAt: row(1500).observed_at },
    ]);
    readGatewayGovernance.mockResolvedValue(envelope([row(1500)]));
    expect(await reader.read({ from: 1500, to: 1500 }, 1502)).toMatchObject({
      points: [{ epoch: 1500, count: 5 }],
    });
    expect(readGatewayGovernance).toHaveBeenCalledTimes(1);
  });

  it('distinguishes open epochs from a closed historical gap', async () => {
    const { reader, readGatewayGovernance } = setup();
    readGatewayGovernance.mockResolvedValue(envelope([row(1500), row(1501)]));
    expect(await reader.read({ from: 1500, to: 1502 }, 1502)).toMatchObject({
      status: 'partial',
      reason: 'latest_epoch_not_settled',
    });
    expect(await reader.read({ from: 1499, to: 1502 }, 1502)).toMatchObject({
      status: 'partial',
      reason: 'gateway_delegation_count_gap',
    });
  });
  it.each([
    ['preview', 'false'],
    ['mainnet', 'false'],
    ['preprod', 'true'],
  ])('makes no request when disabled (%s)', async (network, enabled) => {
    const { reader, readGatewayGovernance } = setup(network, enabled);
    expect(await reader.read({ from: 1500, to: 1501 }, 1502)).toMatchObject({
      status: 'unavailable',
      points: [],
    });
    expect(readGatewayGovernance).not.toHaveBeenCalled();
  });
});
