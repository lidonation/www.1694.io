import { expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { loadDRepTimeline } from './drep-timeline';
import { TIMELINE_FIGURES_SQL } from './drep-timeline.sql';

it('list resolves without touching a deliberately stalled figures aggregate', async () => {
  const query = vi.fn((sql: string) => {
    if (sql === TIMELINE_FIGURES_SQL) return new Promise(() => {});
    if (sql.includes('AS matching_count'))
      return Promise.resolve([
        {
          registration_epoch: null,
          first_epoch: null,
          first_join_epoch: null,
          has_activity: false,
          unplaced_vote_count: '0',
          matching_count: '0',
          counts: [],
          figures_revision: '7',
        },
      ]);
    if (sql.includes('AS stake_complete'))
      return Promise.resolve([{ entries: [], stake_complete: false }]);
    return Promise.resolve([]);
  });
  const chain = {
    getLatestBlock: vi.fn().mockResolvedValue({ epoch: 609 }),
  } as unknown as BlockfrostService;
  const result = await Promise.race([
    loadDRepTimeline(
      { query } as unknown as DataSource,
      chain,
      'drep_always_abstain',
      609,
      [0, 432_000_000],
    ),
    new Promise((_, reject) =>
      setTimeout(() => reject(Error('list waited for figures')), 100),
    ),
  ]);
  expect(result).toMatchObject({
    hasActivity: false,
    matchingEventCount: 0,
    figuresRevision: '7',
  });
  expect(query.mock.calls.some(([sql]) => sql === TIMELINE_FIGURES_SQL)).toBe(
    false,
  );
  expect(result).not.toHaveProperty('summary');
});
