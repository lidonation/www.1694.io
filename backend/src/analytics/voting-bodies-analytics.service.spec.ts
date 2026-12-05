import { afterEach, describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { DRepAnalyticsService } from './drep-analytics.service';
import {
  BODY_ACTIONS_SQL,
  BODY_COMMITTEE_SQL,
} from './voting-bodies-analytics.sql';
import { VotingBodiesAnalyticsService } from './voting-bodies-analytics.service';

const key = (prefix: string, header: number, fill: number) =>
  bech32.encode(
    prefix,
    bech32.toWords(Buffer.from([header, ...Array<number>(28).fill(fill)])),
    128,
  );
const envelope = (data: unknown) => ({
  source: 'dbsync',
  epoch: 30,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-05T00:00:00Z',
  data,
});

afterEach(() => vi.unstubAllEnvs());

describe('voting bodies committee series', () => {
  it('reads committee epochs from the gateway, not the synced tables, when COMMITTEE_GATEWAY is on', async () => {
    vi.stubEnv('COMMITTEE_SNAPSHOT_NETWORK', 'preview');
    const query = vi.fn((sql: string) =>
      Promise.resolve(
        sql === BODY_ACTIONS_SQL
          ? [
              {
                first_epoch: 10,
                latest_epoch: 12,
                updated_at: null,
                actions: [],
              },
            ]
          : [],
      ),
    );
    const read = vi.fn((route: string, q?: { epoch: number }) =>
      Promise.resolve(
        route === 'tip'
          ? envelope({ network: 'preview' })
          : envelope({
              epoch: q?.epoch,
              no_confidence: false,
              quorum: { numerator: '2', denominator: '3' },
              proposal_id: null,
              members: [
                {
                  cold_id: key('cc_cold', 0x12, 1),
                  cold_has_script: false,
                  status: 'authorized',
                  expiration_epoch: 99,
                  hot_id: key('cc_hot', 0x02, 1),
                  hot_has_script: false,
                },
              ],
            }),
      ),
    );
    const chain = {
      gatewayCommitteeEnabled: true,
      readGatewayGovernance: read,
      getLatestEpoch: vi.fn().mockResolvedValue({ epoch: 12 }),
      getEpochParameters: vi
        .fn()
        .mockResolvedValue({ committee_min_size: '1' }),
    };
    const service = new VotingBodiesAnalyticsService(
      { query } as unknown as DataSource,
      chain as unknown as BlockfrostService,
      { get: () => 'preview' } as unknown as ConfigService,
      {
        getDReps: vi.fn().mockRejectedValue(new Error('not under test')),
      } as unknown as DRepAnalyticsService,
    );
    const result = await service.getVotingBodies(10, 12);
    expect(query.mock.calls.map(([sql]) => sql)).not.toContain(
      BODY_COMMITTEE_SQL,
    );
    expect(result.committee).toMatchObject({
      onRecordFromEpoch: 10,
      latestEpoch: 12,
    });
    expect(result.committee.points.map((p) => p.epoch)).toEqual([10, 11, 12]);
    expect(
      read.mock.calls.filter(([route]) => route === 'committee'),
    ).toHaveLength(3);
  });
});
