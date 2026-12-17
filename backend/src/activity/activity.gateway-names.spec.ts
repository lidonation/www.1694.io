import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance/gateway-actions';
import type { GatewayActivity } from '../governance/gateway-activity';
import { DrepGatewayReads } from '../voter/drep-gateway-reads';
import { ActivityService } from './activity.service';
import {
  activityQuerySchema,
  activityGroupQuerySchema,
} from './activity.schemas';

const item = (id: string, name: string | null = null) => ({
  time: '1000',
  kind: 'vote' as const,
  id,
  timestamp: '2026-12-01T00:00:00Z',
  epoch: null,
  drep: { id, name },
});

describe('activity gateway names', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('enriches feed and grouped members with cached names, keeping local names on failure', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    const builder = {
      select: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      getQuery: () => 'SELECT 1',
    };
    const query = vi.fn((sql: string) => {
      if (sql.startsWith('/* activity figures */'))
        return Promise.reject(new Error('offline'));
      if (sql.startsWith('WITH parameter_types'))
        return Promise.resolve([item('drep1alice')]);
      return Promise.resolve([
        {
          items: [item('drep1alice'), item('drep1missing', 'Local name')],
          updated_groups: [],
          count: '2',
          relocated: false,
          has_older: false,
          has_newer: false,
          head: null,
        },
      ]);
    });
    const source = {
      query,
      getMetadata: () => ({ tableName: 'drep_timeline_event' }),
      getRepository: () => ({ createQueryBuilder: () => builder }),
    } as unknown as DataSource;
    const metadata = vi.fn(async (id: string) => {
      if (id === 'drep1missing') throw new Error('offline');
      return { json_metadata: { body: { givenName: { '@value': 'Alice' } } } };
    });
    const chain = {
      getDRepMetadata: metadata,
      readGatewayGovernance: vi.fn().mockRejectedValue(new Error('offline')),
      getLatestBlock: vi.fn().mockResolvedValue({ epoch: 1 }),
    } as unknown as BlockfrostService;
    const dreps = new DrepGatewayReads(chain);
    const service = new ActivityService(
      runtimeFixture(new ConfigService()),
      source,
      new ConfigService(),
      chain,
      {
        votes: () => Promise.resolve({ votes: [], next: null }),
        delegations: () => Promise.resolve({ delegations: [], next: null }),
        epochVotes: (epoch: number) =>
          Promise.resolve({
            epoch,
            votes: 0,
            delegations: 0,
            closed: false,
            updatedAt: null,
          }),
      } as unknown as GatewayActivity,
      {} as GatewayActions,
      dreps,
    );
    const feed = await service.getActivity(activityQuerySchema.parse({}));
    expect(feed.items.map((entry) => entry.drep?.name)).toEqual([
      'Alice',
      'Local name',
    ]);
    const members = await service.getGroupMembers(
      '2026-12-01',
      activityGroupQuerySchema.parse({}),
    );
    expect(members.items[0].drep?.name).toBe('Alice');
    expect(
      metadata.mock.calls.filter(([id]) => id === 'drep1alice'),
    ).toHaveLength(1);
  });
});
