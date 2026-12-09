import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { canonicalActionId } from './action-id';
import {
  chainEventKeys,
  DREP_TIMELINE_FAILURE_HOLD_MS,
  DREP_TIMELINE_HOLD_MS,
  DREP_TIMELINE_MAX_PAGES,
  GatewayDRepTimeline,
  type GatewayDRepEvent,
} from './gateway-drep-timeline';

const hex = (n: number) => n.toString(16).padStart(64, '0');
const vote = (n: number, proposal = n): GatewayDRepEvent => ({
  kind: 'vote',
  tx_hash: hex(n),
  epoch: 600 + (n % 5),
  slot: n,
  at: new Date(n * 1000).toISOString(),
  anchor_url: null,
  anchor_hash: null,
  proposal_id: canonicalActionId(`${hex(9000 + proposal)}#0`),
  vote: 'yes',
});
const envelope = (data: unknown, next: string | null, epoch = 609) => ({
  source: 'dbsync',
  epoch,
  slot: epoch,
  block_height: 1,
  updated_at: `2026-12-0${epoch - 600}T00:00:00Z`,
  data,
  next_cursor: next,
});

function reader(pages: (() => unknown)[]) {
  const read = vi.fn((route: string, query: { after?: string } = {}) => {
    if (route === 'tip') return Promise.resolve(envelope({}, null, 607));
    const index = query.after ? Number(query.after.slice(1)) : 0;
    try {
      return Promise.resolve(pages[index]());
    } catch (error) {
      return Promise.reject(error as Error);
    }
  });
  return {
    read,
    timeline: new GatewayDRepTimeline({
      readGatewayGovernance: read,
    } as unknown as BlockfrostService),
  };
}
const full = (from: number) =>
  Array.from({ length: 100 }, (_, i) => vote(from + i));

afterEach(() => vi.useRealTimers());

describe('GatewayDRepTimeline', () => {
  it('walks every page in chain order and keeps the oldest tip as freshness', async () => {
    const { timeline, read } = reader([
      () => envelope(full(0), 'p1', 609),
      () => envelope([vote(100)], null, 608),
    ]);
    const answer = await timeline.read('drep1x');
    expect(answer.events).toHaveLength(101);
    expect(answer).toMatchObject({ epoch: 608, slot: 608, known: true });
    expect(answer.updatedAt).toBe('2026-12-08T00:00:00Z');
    expect(read).toHaveBeenNthCalledWith(1, 'dreps/drep1x/timeline', {
      limit: 100,
    });
    expect(read).toHaveBeenNthCalledWith(2, 'dreps/drep1x/timeline', {
      limit: 100,
      after: 'p1',
    });
  });

  it('numbers repeated certificates in one transaction and keys votes by action', () => {
    const certificate = {
      ...vote(1),
      kind: 'update' as const,
      proposal_id: null,
      vote: null,
    };
    expect(
      chainEventKeys([certificate, certificate, vote(1), vote(1, 2)]).map(
        (event) => event.key,
      ),
    ).toEqual([
      `chain-update-${hex(1)}`,
      `chain-update-${hex(1)}-1`,
      `chain-vote-${hex(1)}-${canonicalActionId(`${hex(9001)}#0`)}`,
      `chain-vote-${hex(1)}-${canonicalActionId(`${hex(9002)}#0`)}`,
    ]);
  });

  it('restarts from the first page once when the cursor anchor rolls back', async () => {
    let rolled = false;
    const { timeline, read } = reader([
      () => envelope(full(0), 'p1'),
      () => {
        if (rolled) return envelope([vote(100)], null);
        rolled = true;
        throw new GatewayGovernanceUnavailable('dreps/d/timeline', 409);
      },
    ]);
    const answer = await timeline.read('d');
    expect(answer.events).toHaveLength(101);
    expect(new Set(answer.events.map((e) => e.key)).size).toBe(101);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it.each([
    [
      'a repeated cursor',
      [() => envelope(full(0), 'p1'), () => envelope(full(0), 'p1')],
    ],
    [
      'a short page with a continuation',
      [() => envelope([vote(1)], 'p1'), () => envelope([], null)],
    ],
    [
      'a malformed row',
      [() => envelope([{ ...vote(1), vote: 'maybe' }], null)],
    ],
    [
      'a vote without its action',
      [() => envelope([{ ...vote(1), proposal_id: null }], null)],
    ],
    [
      'an undecodable action ID',
      [
        () =>
          envelope([{ ...vote(1), proposal_id: 'gov_action1qqqqqqqqq' }], null),
      ],
    ],
    ['a repeated event', [() => envelope([vote(1), vote(1)], null)]],
    [
      'a wrong network',
      [
        () => {
          throw new GatewayGovernanceUnavailable('dreps/d/timeline', 200);
        },
      ],
    ],
    [
      'a second rollback',
      [
        () => envelope(full(0), 'p1'),
        () => {
          throw new GatewayGovernanceUnavailable('dreps/d/timeline', 409);
        },
      ],
    ],
  ])(
    'fails loudly on %s, never returning a shortened record',
    async (_, pages) => {
      const { timeline } = reader(pages);
      await expect(timeline.read('d')).rejects.toMatchObject({ status: 503 });
    },
  );

  it('fails rather than truncating a record beyond the read bound', async () => {
    const { timeline, read } = reader(
      Array.from(
        { length: DREP_TIMELINE_MAX_PAGES + 1 },
        (_, i) => () => envelope(full(i * 100), `p${i + 1}`),
      ),
    );
    await expect(timeline.read('d')).rejects.toMatchObject({ status: 503 });
    expect(read).toHaveBeenCalledTimes(DREP_TIMELINE_MAX_PAGES);
  });

  it('treats a ledger 404 as an empty record stamped with the tip', async () => {
    const { timeline } = reader([
      () => {
        throw new GatewayGovernanceUnavailable('dreps/d/timeline', 404);
      },
    ]);
    expect(await timeline.read('d')).toEqual({
      events: [],
      epoch: 607,
      slot: 607,
      updatedAt: '2026-12-07T00:00:00Z',
      known: false,
    });
  });

  it('shares one walk between concurrent readers and holds it for a minute', async () => {
    vi.useFakeTimers();
    const { timeline, read } = reader([() => envelope([vote(1)], null)]);
    await Promise.all([timeline.read('d'), timeline.read('d')]);
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(DREP_TIMELINE_HOLD_MS - 1);
    await timeline.read('d');
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await timeline.read('d');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('holds a failure briefly, then retries', async () => {
    vi.useFakeTimers();
    let fail = true;
    const { timeline, read } = reader([
      () => {
        if (fail) throw new Error('offline');
        return envelope([vote(1)], null);
      },
    ]);
    await expect(timeline.read('d')).rejects.toMatchObject({ status: 503 });
    fail = false;
    await expect(timeline.read('d')).rejects.toMatchObject({ status: 503 });
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(DREP_TIMELINE_FAILURE_HOLD_MS);
    expect((await timeline.read('d')).events).toHaveLength(1);
  });
});
