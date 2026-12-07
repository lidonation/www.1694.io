import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GovernanceService } from './governance.service';
import { resetProfileMetricsCache } from './profile-metrics';
import { TIMELINE_FIGURES_SQL } from './drep-timeline.sql';
import { VOTE_FRESHNESS_SQL } from './vote-freshness';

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

function setup(receiptEpoch?: number) {
  const coverage =
    receiptEpoch === undefined
      ? []
      : ['delegation', 'undelegation', 'stake_changes'].map((source) => ({
          source,
          state: 'verified',
          range_basis: 'earliest_delegation',
          from_epoch: 1480,
          through_epoch: receiptEpoch,
          through_slot: '5000',
          through_hash: 'f'.repeat(64),
          successful_at: new Date().toISOString(),
        }));
  const chain = {
    readGatewayGovernance: vi.fn().mockResolvedValue(tip),
  };
  const query = vi.fn((sql: string): Promise<unknown> => {
    if (sql === TIMELINE_FIGURES_SQL) return Promise.resolve([{ summary: {} }]);
    if (sql.includes('FROM timeline_figures_revision r WHERE r.id=1')) {
      return Promise.resolve([
        { revision: 'test:1', aliases: [drep], updated_at: null },
      ]);
    }
    if (sql.includes('AS counts')) {
      return Promise.resolve([
        {
          first_epoch: 1480,
          first_join_epoch: 1480,
          counts: [],
          unplaced_vote_count: '0',
          matching_count: '0',
        },
      ]);
    }
    if (sql.includes('AS coverage_rows'))
      return Promise.resolve([
        {
          entries: [],
          coverage_rows: coverage,
          coverage_first_join_epoch: 1480,
        },
      ]);
    return Promise.resolve([]);
  });
  const db = {
    query,
    transaction: (
      _level: string,
      callback: (manager: { query: typeof query }) => Promise<unknown>,
    ) => callback({ query }),
  } as unknown as DataSource;
  const service = new GovernanceService(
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
    expect(query.mock.calls.some(([sql]) => sql === VOTE_FRESHNESS_SQL)).toBe(
      false,
    );
  });

  it.each([
    {
      epoch: 1501,
      coverage: { state: 'complete', throughEpoch: 1501, stale: false },
    },
    {
      epoch: 1503,
      coverage: { state: 'unknown', throughEpoch: null, stale: null },
    },
  ])(
    'checks receipt epoch $epoch against the tip rather than the stake snapshot',
    async ({ epoch, coverage }) => {
      const { service } = setup(epoch);
      expect(await service.getDRepTimeline(drep)).toMatchObject({ coverage });
    },
  );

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
