import { expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  loadBallotEntries,
  loadDRepTimeline,
  TIMELINE_SITE_MAX,
} from './drep-timeline';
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

it('filters and pages only responses the gateway matched to the historical DRep', async () => {
  const verified = 'drep1matched';
  const first = {
    kind: 'poll_response',
    tx_hash: 'b'.repeat(64),
    index: 0,
    survey_tx_hash: 'a'.repeat(64),
    survey_index: 1,
    title: 'Polling',
    at: 1_800_000_000,
    epoch: 609,
    evidence: 'private proof',
  };
  const read = vi.fn(
    (route: string, query?: { drep?: string; after?: string }) =>
      Promise.resolve({
        source: 'dbsync',
        epoch: 609,
        slot: 1,
        block_height: 1,
        updated_at: '2026-12-01T00:00:00Z',
        data:
          route === 'surveys/activity' && query?.drep === verified
            ? query.after
              ? [{ ...first, index: 1, at: first.at - 1, epoch: 608 }]
              : [first]
            : [],
        next_cursor:
          route === 'surveys/activity' &&
          query?.drep === verified &&
          !query.after
            ? 'next'
            : null,
      }),
  );
  const chain = { readGatewayGovernance: read } as unknown as BlockfrostService;
  const db = { query: vi.fn().mockResolvedValue([]) } as unknown as DataSource;
  const sources = {
    chain,
    timeline: new GatewayDRepTimeline(chain),
    pollActivity: true,
  };
  const load = (id: string, cursor?: string, filter = 'poll_response') =>
    loadDRepTimeline(db, sources, id, 609, [0, 432_000_000], {
      cursor,
      sources: 'chain',
      minItems: 1,
      filterValues: [filter],
    });
  const newest = await load(verified);
  expect(newest.epochs.flatMap((e) => e.items)).toEqual([
    expect.objectContaining({
      type: 'poll_response',
      epochNo: 609,
      poll: { txHash: first.survey_tx_hash, index: 1, title: 'Polling' },
    }),
  ]);
  expect(JSON.stringify(newest)).not.toContain('private proof');
  expect(newest.nextCursor).toBe('608');
  expect(
    (await load(verified, newest.nextCursor)).epochs.flatMap((e) => e.items)[0],
  ).toHaveProperty('epochNo', 608);
  for (const id of ['drep1unmatched', 'drep1unverifiable'])
    expect((await load(id)).matchingEventCount).toBe(0);
  read.mockClear();
  expect(
    (await load(verified, undefined, 'voting_activity')).matchingEventCount,
  ).toBe(0);
  expect(read.mock.calls.some(([route]) => route === 'surveys/activity')).toBe(
    false,
  );
});

it('keeps the timeline when the gateway cannot read the DRep’s poll responses', async () => {
  const read = vi.fn((route: string) =>
    route === 'surveys/activity'
      ? Promise.reject(new Error('index_incomplete'))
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
  const db = { query: vi.fn().mockResolvedValue([]) } as unknown as DataSource;
  const sources = {
    chain,
    timeline: new GatewayDRepTimeline(chain),
    pollActivity: true,
  };
  const load = (filterValues: string[]) =>
    loadDRepTimeline(db, sources, 'drep1any', 609, [0, 432_000_000], {
      sources: 'chain',
      minItems: 1,
      filterValues,
    });
  for (const filters of [[], ['voting_activity', 'poll_response']]) {
    const page = await load(filters);
    expect(page.completeness).toMatchObject({ pollResponses: 'unavailable' });
  }
  // Asking for poll responses alone cannot be answered with an empty list.
  await expect(load(['poll_response'])).rejects.toThrow(
    'Poll activity is unavailable',
  );
  read.mockClear();
  expect((await load(['voting_activity'])).completeness).not.toHaveProperty(
    'pollResponses',
  );
});

it('keeps profile events when a Show chip is turned off', async () => {
  const claim = {
    id: 'claim:1',
    type: 'claim',
    origin: 'site',
    timestamp: '2026-12-01T00:00:00.000Z',
    epochNo: 609,
  };
  const db = {
    query: vi.fn().mockResolvedValue([{ entry: claim, filter: 'profile' }]),
  } as unknown as DataSource;
  const chain = {} as unknown as BlockfrostService;
  const sources = { chain, timeline: new GatewayDRepTimeline(chain) };
  const page = await loadDRepTimeline(
    db,
    sources,
    'drep1any',
    609,
    [0, 432_000_000],
    { sources: 'site', minItems: 1, filterValues: ['note', 'poll_response'] },
  );
  expect(page.epochs.flatMap((e) => e.items)).toEqual([
    expect.objectContaining({ id: 'claim:1' }),
  ]);
});

it('places frozen Ekklesia ballot entries in their closing epoch under the budget_ballot filter', async () => {
  const chain = {
    readGatewayGovernance: vi.fn().mockResolvedValue({
      source: 'dbsync',
      epoch: 609,
      slot: 1,
      block_height: 1,
      updated_at: '2026-12-01T00:00:00Z',
      data: [],
      next_cursor: null,
    }),
  } as unknown as BlockfrostService;
  const db = { query: vi.fn().mockResolvedValue([]) } as unknown as DataSource;
  const epochMs = 432_000_000;
  const entry = (ballotId: string, epoch: number) => ({
    id: `${ballotId}:hex:${'ab'.repeat(28)}`,
    drepId: 'drep1x',
    ballotId,
    title: `Ballot ${epoch}`,
    closesAt: new Date(epoch * epochMs + 1000).toISOString(),
    voted: 142,
    total: 194,
    cycleHref: '/cardano-governance-proposals?group=intersect&cycle=c',
  });
  const read = vi.fn((_drep: string | undefined, _limit: number) =>
    Promise.resolve([
      entry('newer', 609),
      entry('older', 600),
      entry('future', 700),
    ]),
  );
  const sources = {
    chain,
    timeline: new GatewayDRepTimeline(chain),
    ballots: { read },
  };
  const load = (filter?: string, cursor?: string) =>
    loadDRepTimeline(db, sources, 'drep1x', 609, [0, epochMs], {
      cursor,
      sources: 'site',
      minItems: 1,
      filterValues: filter ? [filter] : undefined,
    });
  const newest = await load('budget_ballot');
  expect(newest.epochs.flatMap((e) => e.items)).toEqual([
    expect.objectContaining({
      id: `budget_ballot_vote:newer:hex:${'ab'.repeat(28)}`,
      type: 'budget_ballot_vote',
      epochNo: 609,
      ballot: expect.objectContaining({ id: 'newer', voted: 142, total: 194 }),
    }),
  ]);
  expect(read).toHaveBeenCalledWith('drep1x', 10_001);
  // A ballot closing after the current epoch is not placed; the cursor reaches the older one.
  expect(newest.matchingEventCount).toBe(2);
  const older = await load('budget_ballot', newest.nextCursor ?? undefined);
  expect(older.epochs.flatMap((e) => e.items)[0]).toMatchObject({
    epochNo: 600,
    ballot: { id: 'older' },
  });
  read.mockClear();
  expect((await load('poll_response')).matchingEventCount).toBe(0);
  expect(read).not.toHaveBeenCalled();
});

it('serves the rest of the timeline when ballots are unavailable, and fails a ballots-only view', async () => {
  const chain = {
    readGatewayGovernance: vi.fn(),
  } as unknown as BlockfrostService;
  const db = { query: vi.fn().mockResolvedValue([]) } as unknown as DataSource;
  const sources = {
    chain,
    timeline: new GatewayDRepTimeline(chain),
    ballots: { read: vi.fn().mockRejectedValue(new Error('down')) },
  };
  const load = (filterValues?: string[]) =>
    loadDRepTimeline(db, sources, 'drep1x', 609, [0, 432_000_000], {
      sources: 'site',
      filterValues,
    });
  expect((await load()).completeness).toMatchObject({
    budgetBallots: 'unavailable',
  });
  await expect(load(['budget_ballot'])).rejects.toThrow('down');
});

it('caps a ballot read at the site maximum', async () => {
  const read = vi.fn((_drep: string | undefined, limit: number) =>
    Promise.resolve(
      Array.from({ length: limit }, (_, i) => ({
        id: String(i),
        drepId: 'drep1x',
        ballotId: 'b',
        title: 't',
        closesAt: '1970-01-02T00:00:00.000Z',
        voted: 1,
        total: 1,
        cycleHref: '/',
      })),
    ),
  );
  await expect(
    loadBallotEntries({ read }, 'drep1x', 609, [0, 432_000_000]),
  ).rejects.toThrow('more Ekklesia ballot entries');
  expect(read).toHaveBeenCalledWith('drep1x', TIMELINE_SITE_MAX + 1);
});
