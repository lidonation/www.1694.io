import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GovernanceService } from './governance.service';
import { resetProfileMetricsCache } from './profile-metrics';

const drep = 'drep_always_abstain';
const tip = {
  source: 'dbsync',
  epoch: 1502,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-05T00:00:00Z',
  data: { network: 'preview', stake_snapshot_epoch: 1503 },
  next_cursor: null,
};

function setup() {
  const chain = {
    readGatewayGovernance: vi.fn().mockResolvedValue(tip),
  };
  const query = vi.fn((_sql: string): Promise<unknown> => Promise.resolve([]));
  const db = { query } as unknown as DataSource;
  const service = new GovernanceService(
    runtimeFixture(new ConfigService()),
    db,
    new ConfigService(),
    chain as unknown as BlockfrostService,
  );
  return { service, chain, query };
}

beforeEach(() => {
  resetProfileMetricsCache();
  vi.stubEnv('CARDANO_NETWORK', 'preview');
});
afterEach(() => {
  resetProfileMetricsCache();
  vi.unstubAllEnvs();
});

describe('DRep Timeline chain tip', () => {
  it('uses one Preview gateway tip for cursor bounds, provenance and public figures', async () => {
    const { service, chain, query } = setup();
    const [list, figures] = await Promise.all([
      service.getDRepTimeline(drep),
      service.getDRepTimelineFigures(drep),
    ]);
    expect(list).toMatchObject({
      chainEpoch: 1502,
      firstEpoch: 1502,
      coverage: { state: 'unknown', updatedAt: null },
    });
    expect(list.epochs[0]).toMatchObject({
      epochNo: 1502,
      startTime: '2026-12-05T00:00:00.000Z',
      endTime: '2026-12-06T00:00:00.000Z',
    });
    expect(figures).toMatchObject({
      network: 'preview',
      epoch: 1502,
      coverage: 'unknown',
    });
    await expect(
      service.getDRepTimeline(drep, { cursor: '1503' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(chain.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith('tip');
    expect(query.mock.calls.some(([sql]) => sql.includes('sync_state'))).toBe(
      false,
    );
  });

  it('never claims complete coverage: the gateway route is not a history attestation', async () => {
    const { service, query } = setup();
    expect(await service.getDRepTimeline(drep)).toMatchObject({
      coverage: { state: 'unknown', throughEpoch: null, stale: null },
    });
    expect(query).not.toHaveBeenCalled();
  });

  it.each(['wrong network', 'unavailable'])(
    'answers 503 without inventing pagination when the gateway tip is %s',
    async (failure) => {
      const { service, chain, query } = setup();
      if (failure === 'unavailable')
        chain.readGatewayGovernance.mockRejectedValueOnce(
          new Error('gateway offline'),
        );
      else
        chain.readGatewayGovernance.mockResolvedValueOnce({
          ...tip,
          data: { network: 'mainnet' },
        });
      const list = service.getDRepTimeline(drep);
      const figures = service.getDRepTimelineFigures(drep);
      await Promise.all([
        expect(list).rejects.toMatchObject({ status: 503 }),
        expect(figures).rejects.toMatchObject({ status: 503 }),
      ]);
      expect(query).not.toHaveBeenCalled();
    },
  );

  it('serves site-only windows without asking the gateway tip', async () => {
    const { service, chain } = setup();
    const now = vi
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-12-05T05:00:00Z'));
    try {
      chain.readGatewayGovernance.mockRejectedValue(
        new Error('gateway offline'),
      );
      expect(
        await service.getDRepTimeline(drep, { sources: 'site' }),
      ).toMatchObject({
        source: 'site',
        firstEpoch: 1502,
        chainEpoch: null,
        windowEpoch: 1502,
        updatedAt: null,
      });
      expect(chain.readGatewayGovernance).not.toHaveBeenCalled();
    } finally {
      now.mockRestore();
    }
  });

  it('reads the gateway tip on mainnet too', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    const { service, chain } = setup();
    chain.readGatewayGovernance.mockResolvedValue({
      ...tip,
      data: { network: 'mainnet' },
    });
    expect(await service.getDRepTimeline(drep)).toMatchObject({
      chainEpoch: 1502,
      firstEpoch: 1502,
    });
    expect(await service.getDRepTimelineFigures(drep)).toMatchObject({
      network: 'mainnet',
      epoch: 1502,
    });
    expect(chain.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith('tip');
  });
});
