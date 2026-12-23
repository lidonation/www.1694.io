import { expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { delegationAvailability, loadDRepTimeline } from './drep-timeline';
import { GatewayDRepDelegations } from './gateway-drep-delegations';
import { GatewayDRepTimeline } from './gateway-drep-timeline';

const hex = (n: number) => n.toString(16).padStart(64, '0');
const EPOCH_MS = 432_000_000;
const calendar: [number, number] = [0, EPOCH_MS];
// Slot n is n seconds after genesis, so epoch e starts at slot e * 432000.
const at = (epoch: number, offset = 0) => epoch * 432_000 + offset;
const movement = (
  n: number,
  epoch: number,
  direction: 'arrived' | 'left',
  lovelace: string | null,
  extra: Record<string, unknown> = {},
) => ({
  direction,
  cause: 'delegation',
  stake_address: `stake1u${'q'.repeat(n)}`,
  previous_target: null,
  new_target: direction === 'arrived' ? 'drep1any' : 'drep1xyz',
  lovelace,
  tx_hash: hex(n),
  cert_index: 0,
  slot: at(epoch, n * 3600),
  epoch,
  at: new Date(at(epoch, n * 3600) * 1000).toISOString(),
  ...extra,
});
const base = (data: unknown, extra: Record<string, unknown> = {}) => ({
  source: 'dbsync',
  epoch: 609,
  slot: at(609, 10),
  block_height: 1,
  updated_at: '2026-12-01T00:00:00Z',
  data,
  next_cursor: null,
  coverage: {
    through_slot: at(609, 10),
    through_epoch: 609,
    through_block_hash: hex(1),
    from_epoch: 600,
    to_epoch: 609,
    covered_to_epoch: 609,
    complete: false,
  },
  epochs: null,
  ...extra,
});

function setup(
  delegations: () => Promise<unknown>,
  names?: { names(ids: string[]): Promise<Map<string, string | null>> },
) {
  const read = vi.fn((route: string, _query?: Record<string, unknown>) => {
    if (route.endsWith('/delegations')) return delegations();
    // Registered in 600 so the record spans the delegation epochs.
    return Promise.resolve(
      base([
        {
          kind: 'registration',
          tx_hash: hex(999),
          epoch: 600,
          slot: at(600),
          at: new Date(at(600) * 1000).toISOString(),
          anchor_url: null,
          anchor_hash: null,
          proposal_id: null,
          vote: null,
        },
      ]),
    );
  });
  const chain = { readGatewayGovernance: read } as unknown as BlockfrostService;
  const db = { query: vi.fn().mockResolvedValue([]) } as unknown as DataSource;
  const sources = {
    chain,
    timeline: new GatewayDRepTimeline(chain),
    delegations: new GatewayDRepDelegations(chain),
    names,
  };
  return {
    read,
    load: (options: Parameters<typeof loadDRepTimeline>[5] = {}) =>
      loadDRepTimeline(db, sources, 'drep1any', 609, calendar, {
        sources: 'chain',
        ...options,
      }),
  };
}
// Profile events (registration, updates) show under every filter; these
// specs are about the movements around them.
const PROFILE = new Set(['registration', 'retirement', 'metadata_update']);
const items = (page: Awaited<ReturnType<ReturnType<typeof setup>['load']>>) =>
  page.epochs
    .flatMap((epoch) => epoch.items)
    .filter((item) => !PROFILE.has(item.type));

it('shows arrivals and departures under the Delegations filter, newest first, with historical or unknown amounts', async () => {
  const { load } = setup(() =>
    Promise.resolve(
      base(
        [
          movement(2, 608, 'left', '900000000', {
            new_target: 'drep_always_abstain',
          }),
          movement(1, 607, 'arrived', null, { previous_target: 'drep1qqq' }),
        ],
        { delegation_through_slot: at(609, 10) },
      ),
    ),
  );
  const page = await load({ filterValues: ['delegation'], minItems: 20 });
  expect(page.completeness.delegations).toEqual({ state: 'available' });
  expect(items(page).map((entry) => [entry.type, entry.total_stake])).toEqual([
    ['undelegation', '900000000'],
    ['delegation', null],
  ]);
  expect(items(page)[0]).toMatchObject({
    origin: 'chain',
    to: { kind: 'always_abstain', id: 'drep_always_abstain' },
  });
  expect(items(page)[1]).toMatchObject({
    from: { kind: 'drep', id: 'drep1qqq', name: null },
  });
  // Votes alone do not read or show delegations.
  const votes = await load({ filterValues: ['voting_activity'] });
  expect(items(votes).some((entry) => entry.type === 'delegation')).toBe(false);
});

it('pages delegations with the existing epoch cursors', async () => {
  const { load } = setup(() =>
    Promise.resolve(
      base(
        [
          movement(3, 608, 'arrived', '600000000'),
          movement(2, 605, 'arrived', '700000000'),
          movement(1, 602, 'left', '800000000'),
        ],
        { delegation_through_slot: at(609, 10) },
      ),
    ),
  );
  const first = await load({ filterValues: ['delegation'], minItems: 1 });
  expect(items(first).map((e) => e.epochNo)).toEqual([608]);
  const second = await load({
    filterValues: ['delegation'],
    minItems: 1,
    cursor: first.nextCursor ?? undefined,
  });
  expect(items(second).map((e) => e.epochNo)).toEqual([605]);
  // The second window starts at the cursor (607) and runs down to 605.
  expect(second.prevCursor).toBe('608');
});

it('keeps the rest of the timeline when the gateway cannot answer, and states the gap', async () => {
  const { load } = setup(() =>
    Promise.reject(
      new GatewayGovernanceUnavailable(
        'dreps/x/delegations',
        503,
        'index_incomplete',
      ),
    ),
  );
  const page = await load({ minItems: 20 });
  expect(page.completeness.delegations).toEqual({ state: 'unavailable' });
  expect(
    page.epochs.flatMap((e) => e.items).map((entry) => entry.type),
  ).toEqual(['registration']);
  const only = await load({ filterValues: ['delegation'] });
  expect(only.completeness.delegations).toEqual({ state: 'unavailable' });
  // Only the registration, which shows under every filter.
  expect(only.matchingEventCount).toBe(1);
});

it('never shows the partly read oldest epoch of a walk cut at the read bound', async () => {
  const pages = Array.from({ length: 51 }, (_, page) =>
    base(
      Array.from({ length: 100 }, (_, i) =>
        movement(1, 609 - Math.floor((page * 100 + i) / 1000), 'arrived', '1', {
          tx_hash: hex(page * 100 + i + 1),
          slot: at(609) - page * 100 - i,
        }),
      ),
      { next_cursor: `c${page + 1}`, delegation_through_slot: at(609, 10) },
    ),
  );
  let page = 0;
  const { load } = setup(() => Promise.resolve(pages[page++]));
  const result = await load({ filterValues: ['delegation'], minItems: 100 });
  // 5,000 read, down to epoch 605; that epoch cannot be proved whole, so 606 onwards is shown.
  expect(result.completeness.delegations).toEqual({
    state: 'partial',
    fromEpoch: 606,
  });
  // 4,000 movements plus the registration, which shows under every filter.
  expect(result.matchingEventCount).toBe(4_001);
});

it('notes only the epochs after a checkpoint behind the tip', () => {
  const read = {
    events: [],
    slot: at(609, 10),
    epoch: 609,
    throughEpoch: 609,
    truncated: false,
  };
  expect(
    delegationAvailability({ ...read, throughSlot: at(609, 10) }, calendar),
  ).toEqual({ state: 'available' });
  // Two epochs and a bit behind rounds down to three epochs: coverage is never overstated.
  expect(
    delegationAvailability({ ...read, throughSlot: at(607, 5) }, calendar),
  ).toEqual({ state: 'behind', throughEpoch: 606 });
  expect(
    delegationAvailability(
      {
        ...read,
        throughSlot: at(609, 10),
        truncated: true,
        events: [{ epoch: 590 }, { epoch: 580 }] as never,
      },
      calendar,
    ),
  ).toEqual({ state: 'partial', fromEpoch: 581 });
  // Behind the tip and cut at the read bound: both edges are reported.
  expect(
    delegationAvailability(
      {
        ...read,
        throughSlot: at(607, 5),
        truncated: true,
        events: [{ epoch: 590 }, { epoch: 580 }] as never,
      },
      calendar,
    ),
  ).toEqual({ state: 'behind', throughEpoch: 606, fromEpoch: 581 });
});

it('reads delegation history from the first registration to the current epoch', async () => {
  const { load, read } = setup(() =>
    Promise.resolve(base([], { delegation_through_slot: at(609, 10) })),
  );
  await load({ filterValues: ['delegation'] });
  expect(
    read.mock.calls.filter(([route]) => route.endsWith('/delegations')),
  ).toEqual([
    [
      'dreps/drep1any/delegations',
      { from_epoch: 600, to_epoch: 609, limit: 100 },
    ],
  ]);
});

it('keeps an unknown amount unknown, including in day bundles, and shows a deregistration as leaving for none', async () => {
  const { load } = setup(() =>
    Promise.resolve(
      base(
        [
          movement(3, 608, 'left', null, {
            cause: 'deregistration',
            new_target: null,
          }),
          movement(2, 608, 'arrived', '5000000'),
        ],
        { delegation_through_slot: at(609, 10) },
      ),
    ),
  );
  const page = await load({ filterValues: ['delegation'], minItems: 20 });
  const [bundle] = items(page);
  expect(bundle).toMatchObject({
    type: 'bundled_delegations',
    joinedCount: 1,
    leftCount: 1,
    joinedLovelace: '5000000',
    leftLovelace: null,
    netLovelace: null,
  });
  expect(bundle.items?.[0]).toMatchObject({
    type: 'undelegation',
    total_stake: null,
    to: { kind: 'none' },
  });
});

it('never shows events past the delegation checkpoint', async () => {
  const { load } = setup(() =>
    Promise.resolve(
      base(
        [
          movement(2, 609, 'arrived', '5000000'),
          movement(1, 607, 'arrived', '5000000'),
        ],
        { delegation_through_slot: at(608) },
      ),
    ),
  );
  const page = await load({ filterValues: ['delegation'], minItems: 20 });
  expect(items(page).map((e) => e.epochNo)).toEqual([607]);
});

const moves = () =>
  Promise.resolve(
    base(
      [
        movement(3, 608, 'left', '5', { new_target: 'drep1named' }),
        movement(2, 607, 'left', '5', { new_target: 'drep_always_abstain' }),
        movement(1, 606, 'arrived', '5', { previous_target: 'drep1unnamed' }),
      ],
      { delegation_through_slot: at(609, 10) },
    ),
  );

it('names the DReps delegators moved to and from', async () => {
  const names = vi.fn(() =>
    Promise.resolve(
      new Map<string, string | null>([
        ['drep1named', 'Ada'],
        ['drep1unnamed', null],
      ]),
    ),
  );
  const page = await setup(moves, { names }).load({
    filterValues: ['delegation'],
    minItems: 20,
  });
  expect(items(page)[0]).toMatchObject({ to: { name: 'Ada' } });
  expect(items(page)[2]).toMatchObject({ from: { name: null } });
  expect(names).toHaveBeenCalledExactlyOnceWith(['drep1named', 'drep1unnamed']);
});

it('serves the Timeline without names when they cannot be read', async () => {
  const names = () => Promise.reject(new Error('gateway down'));
  const page = await setup(moves, { names }).load({
    filterValues: ['delegation'],
    minItems: 20,
  });
  expect(items(page)[0]).toMatchObject({
    to: { kind: 'drep', id: 'drep1named', name: null },
  });
});
