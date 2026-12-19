import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import {
  DREP_DELEGATIONS_FAILURE_HOLD_MS,
  DREP_DELEGATIONS_MAX_PAGES,
  delegationWindows,
  GatewayDRepDelegations,
  type GatewayDelegationEvent,
} from './gateway-drep-delegations';

const hex = (n: number) => n.toString(16).padStart(64, '0');
/** A row as `GET /api/v2/governance/dreps/{id}/delegations` serves it. */
export const movement = (
  n: number,
  overrides: Partial<GatewayDelegationEvent> = {},
): GatewayDelegationEvent => ({
  direction: n % 2 ? 'left' : 'arrived',
  cause: 'delegation',
  stake_address: 'stake1uxa',
  previous_target: null,
  new_target: n % 2 ? 'drep_always_abstain' : 'drep1a',
  lovelace: n % 3 ? String(n * 1_000_000) : null,
  tx_hash: hex(n),
  cert_index: 0,
  epoch: 609 - Math.floor(n / 10),
  slot: 10_000 - n,
  at: new Date((10_000 - n) * 1000).toISOString(),
  ...overrides,
});
export const envelope = (
  data: unknown,
  next: string | null,
  through: unknown = 20_000,
  slot = 20_000,
  window: { from: number; to: number } = { from: 510, to: 609 },
) => ({
  source: 'dbsync',
  epoch: 609,
  slot,
  block_height: 1,
  updated_at: '2026-12-01T00:00:00Z',
  data,
  next_cursor: next,
  delegation_through_slot: through,
  coverage: {
    through_slot: typeof through === 'number' ? through : 0,
    through_epoch: 609,
    through_block_hash: hex(1),
    from_epoch: window.from,
    to_epoch: window.to,
    covered_to_epoch: window.to,
    complete: false,
  },
  epochs: null,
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

describe('delegationWindows', () => {
  it('splits a long range into newest-first windows of at most 100 epochs', () => {
    expect(delegationWindows(400, 609)).toEqual([
      { from: 510, to: 609 },
      { from: 410, to: 509 },
      { from: 400, to: 409 },
    ]);
    expect(delegationWindows(609, 609)).toEqual([{ from: 609, to: 609 }]);
  });
});

describe('GatewayDRepDelegations', () => {
  it('walks every page of the window in order and keeps historical amounts as given', async () => {
    const { delegations, read } = reader([
      () => envelope(full(0), 'c1'),
      () => envelope([movement(100), movement(102)], null),
    ]);
    const result = await delegations.read('drep1a', 510, 609);
    expect(read).toHaveBeenCalledWith('dreps/drep1a/delegations', {
      from_epoch: 510,
      to_epoch: 609,
      limit: 100,
    });
    expect(read).toHaveBeenLastCalledWith('dreps/drep1a/delegations', {
      from_epoch: 510,
      to_epoch: 609,
      limit: 100,
      after: 'c1',
    });
    expect(result.events).toHaveLength(102);
    expect(result.events[1]).toMatchObject({ lovelace: '1000000' });
    expect(result.events[0]).toMatchObject({ lovelace: null });
    expect(result).toMatchObject({
      throughSlot: 20_000,
      throughEpoch: 609,
      truncated: false,
    });
  });

  it('reads a range longer than the route allows as consecutive windows', async () => {
    const read = vi.fn((_route: string, query: { from_epoch: number }) =>
      Promise.resolve(
        envelope(
          query.from_epoch === 510 ? [movement(0)] : [movement(500)],
          null,
        ),
      ),
    );
    const delegations = new GatewayDRepDelegations({
      readGatewayGovernance: read,
    } as unknown as BlockfrostService);
    const result = await delegations.read('drep1a', 450, 609);
    expect(read.mock.calls.map(([, q]) => q)).toEqual([
      { from_epoch: 510, to_epoch: 609, limit: 100 },
      { from_epoch: 450, to_epoch: 509, limit: 100 },
    ]);
    expect(result.events.map((e) => e.tx_hash)).toEqual([hex(0), hex(500)]);
  });

  it('attributes nothing past the checkpoint and keeps the lowest one any page proved', async () => {
    const { delegations } = reader([
      () => envelope(full(0), 'c1', 9_950),
      () => envelope([movement(100)], null, 9_960),
    ]);
    const result = await delegations.read('drep1a', 510, 609);
    expect(result.throughSlot).toBe(9_950);
    expect(result.events.every((event) => event.slot <= 9_950)).toBe(true);
    expect(result.events).toHaveLength(51);
  });

  it('keys movements by certificate', async () => {
    const { delegations } = reader([
      () =>
        envelope(
          [
            movement(2),
            movement(2, { cert_index: 1, stake_address: 'stake1uxc' }),
          ],
          null,
        ),
    ]);
    const keys = (await delegations.read('drep1a', 510, 609)).events.map(
      (e) => e.key,
    );
    expect(new Set(keys).size).toBe(2);
  });

  it('stops at the read bound and says so instead of failing', async () => {
    const { delegations } = reader(
      Array.from(
        { length: DREP_DELEGATIONS_MAX_PAGES + 1 },
        (_, i) => () => envelope(full(i * 100), `c${i + 1}`),
      ),
    );
    const result = await delegations.read('drep1a', 510, 609);
    expect(result.truncated).toBe(true);
    expect(result.events).toHaveLength(DREP_DELEGATIONS_MAX_PAGES * 100);
  });

  it.each([
    ['a missing checkpoint', () => envelope([], null, null)],
    [
      'missing coverage',
      () => ({ ...envelope([], null), coverage: undefined }),
    ],
    [
      'a non-integer amount',
      () => envelope([movement(1, { lovelace: '12.5' })], null),
    ],
    [
      'the old in/out shape',
      () => envelope([{ ...movement(1), direction: 'in' }], null),
    ],
    [
      'a deregistration with a new target',
      () =>
        envelope(
          [movement(1, { cause: 'deregistration', new_target: 'drep1b' })],
          null,
        ),
    ],
    [
      'the checkpoint gate (503 index_incomplete)',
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
      await expect(delegations.read('drep1a', 510, 609)).rejects.toThrow(
        'DRep delegation history is unavailable',
      );
    },
  );

  it('fails when a cursor repeats', async () => {
    const { delegations } = reader([
      () => envelope(full(0), 'c1'),
      () => envelope(full(100), 'c1'),
    ]);
    await expect(delegations.read('drep1a', 510, 609)).rejects.toThrow(
      'unavailable',
    );
  });

  it('restarts once from the first page when the pinned block is no longer canonical', async () => {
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
    expect((await delegations.read('drep1a', 510, 609)).events).toHaveLength(
      101,
    );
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
    await expect(delegations.read('drep1a', 510, 609)).rejects.toThrow();
    await expect(delegations.read('drep1a', 510, 609)).rejects.toThrow();
    expect(read).toHaveBeenCalledTimes(1);
    fail = false;
    vi.advanceTimersByTime(DREP_DELEGATIONS_FAILURE_HOLD_MS + 1);
    await expect(delegations.read('drep1a', 510, 609)).resolves.toMatchObject({
      events: [],
    });
  });

  it('reads fresh for producers without holding the answer', async () => {
    const { delegations, read } = reader([() => envelope([], null)]);
    await delegations.fresh('drep1a', 609, 609);
    await delegations.fresh('drep1a', 609, 609);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
