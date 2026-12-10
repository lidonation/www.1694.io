import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { ActivityService } from './activity.service';
import { activityQuerySchema } from './activity.schemas';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance/gateway-actions';
import type { GatewayVote, GatewayVotes } from '../governance/gateway-votes';
import { VOTE_FRESHNESS_SQL } from '../governance/vote-freshness';
import { resetProfileMetricsCache } from '../governance/profile-metrics';

describe('activity chain epoch', () => {
  beforeEach(() => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    resetProfileMetricsCache();
  });
  afterEach(() => {
    resetProfileMetricsCache();
    vi.unstubAllEnvs();
  });

  it.each([
    650,
    0,
    null,
    '650',
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    'offline',
  ])(
    'returns the validated chain tip, never an event-time or vote-sync estimate: %s',
    async (epoch) => {
      const builder = {
        select: vi.fn().mockReturnThis(),
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        getQuery: () => 'SELECT 1',
      };
      const query = vi.fn((sql: string, parameters?: unknown[]) => {
        if (sql === VOTE_FRESHNESS_SQL)
          return Promise.resolve([{ updated_at: '2026-11-25', epoch: '999' }]);
        if (sql.startsWith('/* activity figures */'))
          return Promise.resolve([
            {
              figures: {
                epoch: parameters?.[2],
                sourceUpdatedAt: null,
                votes: { total: 0, yes: 0, no: 0, abstain: 0 },
                delegations: { count: 0, dreps: 0, lovelace: '0' },
                notes: { count: 0, dreps: 0 },
              },
            },
          ]);
        return Promise.resolve([
          {
            items: [],
            updated_groups: [],
            count: '0',
            relocated: false,
            has_older: false,
            has_newer: false,
            head: null,
          },
        ]);
      });
      const source = {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
        getRepository: () => ({ createQueryBuilder: () => builder }),
        query,
      } as unknown as DataSource;
      const chain = {
        readGatewayGovernance:
          epoch === 'offline'
            ? vi.fn().mockRejectedValue(new Error('offline'))
            : vi.fn().mockResolvedValue({
                source: 'dbsync',
                epoch,
                block_height: 2000,
                slot: 100,
                updated_at: '2026-11-25T00:00:00Z',
                data: { network: 'preview' },
                next_cursor: null,
              }),
      } as unknown as BlockfrostService;
      const service = new ActivityService(
        source,
        new ConfigService(),
        chain,
        { drepVotes: () => Promise.resolve([]) } as unknown as GatewayVotes,
        {} as GatewayActions,
      );
      const page = await service.getActivity(activityQuerySchema.parse({}));
      const expected = epoch === 650 || epoch === 0 ? epoch : null;
      expect(page.chainEpoch).toBe(expected);
      // The same validated epoch, or null, drives the shared action status SQL.
      const feedCall = query.mock.calls.find(
        ([sql]) =>
          sql !== VOTE_FRESHNESS_SQL &&
          !sql.startsWith('/* activity figures */'),
      );
      expect(feedCall?.[1]?.[7]).toBe(expected);
      expect(page.items).toEqual([]);
    },
  );
});

describe('activity vote filters', () => {
  const hash = (n: number) => n.toString(16).padStart(64, '0');
  const vote = (voter: string, action: number) =>
    ({
      tx_hash: hash(100 + action),
      cert_index: 0,
      voter,
      voter_role: 'drep',
      proposal_id: `gov_action${action}`,
      proposal_tx_hash: hash(action),
      proposal_cert_index: 0,
      vote: 'yes',
      voted_at: '2026-12-01T00:00:00Z',
      epoch: 600,
      anchor_url: null,
      anchor_hash: null,
    }) as unknown as GatewayVote;

  it('reads the types of only the actions the DRep filter leaves, in one batch', async () => {
    const byIds = vi.fn((refs: readonly string[]) =>
      Promise.resolve(
        new Map(
          refs.map((ref) => [
            ref,
            {
              governance_type:
                ref === `${hash(1)}#0` ? 'info_action' : 'treasury_withdrawals',
            },
          ]),
        ),
      ),
    );
    const service = new ActivityService(
      {} as DataSource,
      new ConfigService(),
      {} as BlockfrostService,
      {
        drepVotes: () =>
          Promise.resolve([
            vote('drep_a', 1),
            vote('drep_a', 2),
            vote('drep_b', 3),
          ]),
      } as unknown as GatewayVotes,
      { byIds } as unknown as GatewayActions,
    );
    const votes = await service['feedVotes'](
      activityQuerySchema.parse({ drep: 'drep_a', type: 'info_action' }),
    );
    expect(votes.map((v) => v.proposal_id)).toEqual(['gov_action1']);
    expect(byIds).toHaveBeenCalledExactlyOnceWith([
      `${hash(1)}#0`,
      `${hash(2)}#0`,
    ]);
  });
});
