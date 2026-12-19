import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import {
  DREP_DELEGATIONS_FAILURE_HOLD_MS,
  DREP_DELEGATIONS_MAX_PAGES,
  GatewayDRepDelegations,
  type GatewayDelegationEvent,
} from './gateway-drep-delegations';

const hex = (n: number) => n.toString(16).padStart(64, '0');
export const movement = (
  n: number,
  overrides: Partial<GatewayDelegationEvent> = {},
): GatewayDelegationEvent => ({
  direction: n % 2 ? 'out' : 'in',
  stake_address: 'stake1uxa',
  previous_drep: null,
  next_drep: null,
  tx_hash: hex(n),
  slot: 10_000 - n,
  epoch: 609 - Math.floor(n / 10),
  block_time: new Date((10_000 - n) * 1000).toISOString(),
  amount: n % 3 ? String(n * 1_000_000) : null,
  ...overrides,
});
const envelope = (
  data: unknown,
  next: string | null,
  through: unknown = 20_000,
  slot = 20_000,
) => ({
  source: 'dbsync',
  epoch: 609,
  slot,
  block_height: 1,
  updated_at: '2026-12-01T00:00:00Z',
  data,
  next_cursor: next,
  delegation_through_slot: through,
});

function reader(pages: (() => unknown)[]) {
  const read = vi.fn((_route: string, query: { after?: string } = {}) => {
    const index = query.after ? Number(query.after.slice(1)) : 0;
    try {
      return Promise.resolve(pages[index]());
    } catch (error) {
      return Promise.reject(error as Error);
    }
  });
  return {
    read,
    delegations: new GatewayDRepDelegations({
      readGatewayGovernance: read,
    } as unknown as BlockfrostService),
  };
}
const full = (from: number) =>
  Array.from({ length: 100 }, (_, i) => movement(from + i));

afterEach(() => vi.useRealTimers());

describe('GatewayDRepDelegations', () => {
  it('walks every page newest first and keeps historical amounts as given', async () => {
    const { delegations, read } = reader([
      () => envelope(full(0), 'c1'),
      () => envelope([movement(100), movement(102)], null),
    ]);
    const result = await delegations.read('drep1a');
    expect(read).toHaveBeenCalledWith('dreps/drep1a/delegations', {
      limit: 100,
    });
    expect(read).toHaveBeenLastCalledWith('dreps/drep1a/delegations', {
      limit: 100,
      after: 'c1',
    });
    expect(result.events).toHaveLength(102);
    expect(result.events[1]).toMatchObject({ amount: '1000000' });
    expect(result.events[0]).toMatchObject({ amount: null });
    expect(result).toMatchObject({ throughSlot: 20_000, truncated: false });
  });

  it('attributes nothing past the checkpoint and keeps the lowest one any page proved', async () => {
    const { delegations } = reader([
      () => envelope(full(0), 'c1', 9_950),
      () => envelope([movement(100)], null, 9_960),
    ]);
    const result = await delegations.read('drep1a');
    expect(result.throughSlot).toBe(9_950);
    expect(result.events.every((event) => event.slot <= 9_950)).toBe(true);
    expect(result.events).toHaveLength(51);
  });

  it('keys repeated movements in one transaction apart', async () => {
    const twice = movement(2);
    const { delegations } = reader([() => envelope([twice, twice], null)]);
    const keys = (await delegations.read('drep1a')).events.map((e) => e.key);
    expect(new Set(keys).size).toBe(2);
  });

  it('stops at the read bound and says so instead of failing', async () => {
    const { delegations } = reader(
      Array.from(
        { length: DREP_DELEGATIONS_MAX_PAGES + 1 },
        (_, i) => () => envelope(full(i * 100), `c${i + 1}`),
      ),
    );
    const result = await delegations.read('drep1a');
    expect(result.truncated).toBe(true);
    expect(result.events).toHaveLength(DREP_DELEGATIONS_MAX_PAGES * 100);
  });

  it.each([
    ['a missing checkpoint', () => envelope([], null, null)],
    [
      'a current-stake shaped amount',
      () => envelope([movement(1, { amount: '12.5' })], null),
    ],
    [
      'an unknown direction',
      () => envelope([{ ...movement(1), direction: 'moved' }], null),
    ],
    [
      'the checkpoint gate',
      () => {
        throw new GatewayGovernanceUnavailable(
          'dreps/x/delegations',
          503,
          'index_incomplete',
        );
      },
    ],
  ])(
    'fails on %s rather than serving an unverified history',
    async (_, page) => {
      const { delegations } = reader([page]);
      await expect(delegations.read('drep1a')).rejects.toThrow(
        'DRep delegation history is unavailable',
      );
    },
  );

  it('fails when a cursor repeats', async () => {
    const { delegations } = reader([
      () => envelope(full(0), 'c1'),
      () => envelope(full(100), 'c1'),
    ]);
    await expect(delegations.read('drep1a')).rejects.toThrow('unavailable');
  });

  it('restarts once from the first page when the cursor anchor rolls back', async () => {
    let calls = 0;
    const { delegations, read } = reader([
      () => envelope(full(0), 'c1'),
      () => {
        calls++;
        if (calls === 1)
          throw new GatewayGovernanceUnavailable('dreps/x/delegations', 409);
        return envelope([movement(100)], null);
      },
    ]);
    expect((await delegations.read('drep1a')).events).toHaveLength(101);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it('holds a failure briefly, then retries', async () => {
    vi.useFakeTimers();
    let fail = true;
    const { delegations, read } = reader([
      () => {
        if (fail) throw new Error('down');
        return envelope([], null);
      },
    ]);
    await expect(delegations.read('drep1a')).rejects.toThrow();
    await expect(delegations.read('drep1a')).rejects.toThrow();
    expect(read).toHaveBeenCalledTimes(1);
    fail = false;
    vi.advanceTimersByTime(DREP_DELEGATIONS_FAILURE_HOLD_MS + 1);
    await expect(delegations.read('drep1a')).resolves.toMatchObject({
      events: [],
    });
  });
});
