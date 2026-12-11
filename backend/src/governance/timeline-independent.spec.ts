import { expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { loadDRepTimeline } from './drep-timeline';
import { GatewayDRepTimeline } from './gateway-drep-timeline';

it('list resolves without reading the figures source, even when that source stalls', async () => {
  const read = vi.fn((route: string) =>
    route.startsWith('drep-voting-record')
      ? new Promise(() => {})
      : Promise.resolve({
          source: 'dbsync',
          epoch: 609,
          slot: 1,
          block_height: 1,
          updated_at: '2026-12-01T00:00:00Z',
          data: [],
          next_cursor: null,
        }),
  );
  const chain = { readGatewayGovernance: read } as unknown as BlockfrostService;
  const db = {
    query: vi.fn().mockResolvedValue([]),
  } as unknown as DataSource;
  const result = await Promise.race([
    loadDRepTimeline(
      db,
      { chain, timeline: new GatewayDRepTimeline(chain) },
      'drep1x',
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
    figuresRevision: '1',
  });
  expect(
    read.mock.calls.some(([route]) => route.startsWith('drep-voting-record')),
  ).toBe(false);
  expect(result).not.toHaveProperty('summary');
});
