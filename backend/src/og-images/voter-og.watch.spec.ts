import { describe, expect, it, vi } from 'vitest';
import type { OgRenderEnqueuer } from './og-render.enqueuer';
import { OG_TYPE_NAMES, VOTER_OG_THROTTLE_MS } from './queue';
import {
  VOTER_OG,
  VOTER_OG_SEEN_LIMIT,
  VoterOgWatch,
  voterOgFingerprint,
  type ServedVoter,
} from './voter-og.watch';

const ADDRESS = `stake1${'u'.repeat(53)}`;
const DREP = `drep1${'q'.repeat(51)}`;
const voter = (
  overrides: Partial<NonNullable<ServedVoter['current_delegation']>> = {},
  address = ADDRESS,
): ServedVoter => ({
  stake_address: address,
  current_delegation: {
    kind: 'drep',
    drep_id: DREP,
    source: 'blockfrost',
    ...overrides,
  },
});

function setup() {
  const enqueuer = { changed: vi.fn(async () => true) };
  return {
    enqueuer,
    watch: new VoterOgWatch(enqueuer as unknown as OgRenderEnqueuer),
  };
}

describe('voter OG watch', () => {
  it('is a registered OG type', () => {
    expect(OG_TYPE_NAMES).toContain(VOTER_OG);
  });

  it('queues a voter on first serve and again only when the delegation moves, held a minute', () => {
    const { enqueuer, watch } = setup();
    expect(watch.served(voter())).toBe(true);
    expect(watch.served(voter())).toBe(false);
    expect(watch.served(voter({ kind: 'always_abstain', drep_id: null }))).toBe(
      true,
    );
    expect(enqueuer.changed).toHaveBeenCalledTimes(2);
    expect(enqueuer.changed).toHaveBeenCalledWith(
      VOTER_OG,
      ADDRESS,
      VOTER_OG_THROTTLE_MS,
    );
  });

  it('forgets a voter whose render could not be queued, so the next serve retries', async () => {
    const { enqueuer, watch } = setup();
    enqueuer.changed.mockResolvedValueOnce(false);
    expect(watch.served(voter())).toBe(true);
    await vi.waitFor(() => expect(watch.served(voter())).toBe(true));
    expect(enqueuer.changed).toHaveBeenCalledTimes(2);
  });

  it('never queues a DRep, a payment address or a delegation it could not read', () => {
    const { enqueuer, watch } = setup();
    expect(
      watch.served({ stake_address: null, current_delegation: null }),
    ).toBe(false);
    expect(watch.served(voter({}, `addr1${'q'.repeat(53)}`))).toBe(false);
    expect(watch.served(voter({ source: 'unavailable' }))).toBe(false);
    expect(watch.served(voter({ source: 'not_applicable' }))).toBe(false);
    expect(
      voterOgFingerprint(voter({ source: 'local_snapshot' })),
    ).not.toBeNull();
    expect(enqueuer.changed).not.toHaveBeenCalled();
  });

  it('remembers a bounded number of voters, forgetting the oldest first', () => {
    const { enqueuer, watch } = setup();
    watch.served(voter());
    // Valid bech32 characters only, so every filler is a real stake address shape.
    const chars = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
    for (let i = 0; i < VOTER_OG_SEEN_LIMIT; i++) {
      const tail = [0, 1, 2]
        .map((d) => chars[Math.floor(i / 32 ** d) % 32])
        .join('');
      watch.served(voter({}, `stake1${'q'.repeat(50)}${tail}`));
    }
    enqueuer.changed.mockClear();
    // The first voter was pushed out, so serving it queues once more.
    expect(watch.served(voter())).toBe(true);
  });
});
