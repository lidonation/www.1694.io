import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { ActivityService } from './activity.service';
import { activityQuerySchema } from './activity.schemas';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { VOTE_FRESHNESS_SQL } from '../governance/vote-freshness';

describe('activity chain epoch', () => {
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
        getLatestBlock:
          epoch === 'offline'
            ? vi.fn().mockRejectedValue(new Error('offline'))
            : vi.fn().mockResolvedValue({ epoch }),
      } as unknown as BlockfrostService;
      const service = new ActivityService(source, new ConfigService(), chain);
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
