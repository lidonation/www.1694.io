import { ServiceUnavailableException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  gatewayEnvelope,
  GatewayGovernanceUnavailable,
} from '../blockfrost/gateway-governance';
import { canonicalActionId } from './action-id';
import {
  ACTIVITY_DELEGATIONS_PAGE,
  activityDelegationParameters,
  activityVoteParameters,
  GatewayActivity,
} from './gateway-activity';

const TX = 'ab'.repeat(32);
const ACTION = 'cd'.repeat(32);
const CREDENTIAL = 'ef'.repeat(28);
const cip105 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(CREDENTIAL, 'hex')),
);
const envelope = (data: unknown, next_cursor: string | null = null) => ({
  source: 'dbsync',
  network: 'preview',
  history: 'unverified',
  freshness: 'current',
  epoch: 1500,
  block_height: 10,
  slot: 99,
  updated_at: '2026-12-10T06:00:00Z',
  data,
  next_cursor,
});
const event = {
  kind: 'vote',
  tx_hash: TX,
  tx_index: 0,
  index: 2,
  slot: 99,
  epoch: 1500,
  at: '2026-12-10T05:59:00Z',
  drep_id: 'drep1abc',
  cursor: 'preview.c1',
  vote: 'no',
  action_id: canonicalActionId(`${ACTION}#1`),
  governance_type: 'treasury_withdrawals',
  anchor_url: 'https://example.org/r.jsonld',
  anchor_hash: 'aa'.repeat(32),
};
const page = (items: unknown[]) => ({
  network: 'preview',
  tip_hash: 'bb'.repeat(32),
  epoch_seconds: 86400,
  epoch_start_time: 0,
  epoch_end_time: 86400,
  items,
});

function setup(read = vi.fn()) {
  const chain = {
    readGatewayGovernance: read,
  } as unknown as BlockfrostService;
  return { service: new GatewayActivity(chain), read };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-10T06:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('activity vote filters', () => {
  it('maps each feed filter to the matching activity/events parameter', () => {
    expect(activityVoteParameters({})).toEqual({ category: 'vote' });
    expect(
      activityVoteParameters({
        drep: cip105,
        action: `${ACTION}#1`,
        type: 'treasury_withdrawals',
      }),
    ).toEqual({
      category: 'vote',
      drep: cip105,
      action: canonicalActionId(`${ACTION}#1`),
      type: 'treasury_withdrawals',
    });
    // A CIP-129 action ID passes through; a raw key hash becomes CIP-105.
    expect(
      activityVoteParameters({ action: canonicalActionId(`${ACTION}#1`) })
        ?.action,
    ).toBe(canonicalActionId(`${ACTION}#1`));
    expect(activityVoteParameters({ drep: CREDENTIAL })?.drep).toBe(cip105);
    expect(activityVoteParameters({ drep: 'drep_always_abstain' })?.drep).toBe(
      'drep_always_abstain',
    );
  });

  it('matches nothing, without a read, for an action or DRep no ledger ID names', () => {
    expect(activityVoteParameters({ action: 'nonsense' })).toBeNull();
    expect(activityVoteParameters({ drep: 'Alice' })).toBeNull();
    expect(
      activityVoteParameters({
        drep: bech32.encode('pool', bech32.toWords(Buffer.alloc(28))),
      }),
    ).toBeNull();
  });
});

describe('GatewayActivity.votes', () => {
  it('reads one page of activity/events, accepting unverified history, and passes after through', async () => {
    const { service, read } = setup(
      vi.fn().mockResolvedValue(envelope(page([event]), 'preview.next')),
    );
    const result = await service.votes(
      { category: 'vote', drep: cip105 },
      { order: 'asc', limit: 500, after: 'preview.prev', at: 5 },
    );
    expect(read).toHaveBeenCalledExactlyOnceWith('activity/events', {
      category: 'vote',
      drep: cip105,
      order: 'asc',
      limit: 100,
      after: 'preview.prev',
    });
    expect(result).toEqual({
      next: 'preview.next',
      votes: [
        {
          id: `${TX}:2`,
          time: Date.parse(event.at) * 1000,
          voter: 'drep1abc',
          proposal_id: event.action_id,
          ref: `${ACTION}#1`,
          vote: 'no',
          block_time: '2026-12-10T05:59:00.000Z',
          epoch: 1500,
          anchor_url: event.anchor_url,
          anchor_hash: event.anchor_hash,
          governance_type: 'treasury_withdrawals',
        },
      ],
    });
  });

  it('anchors on an inclusive Unix second when there is no cursor', async () => {
    const { service, read } = setup(
      vi.fn().mockResolvedValue(envelope(page([]))),
    );
    await service.votes(
      { category: 'vote' },
      { order: 'desc', limit: 7, at: 5 },
    );
    expect(read.mock.calls[0][1]).toEqual({
      category: 'vote',
      order: 'desc',
      limit: 7,
      at: 5,
    });
  });

  it.each([
    ['an unavailable gateway', new GatewayGovernanceUnavailable('x', 503)],
    ['a rolled-back cursor', new GatewayGovernanceUnavailable('x', 409)],
    ['an unexpected shape', null],
  ])('is a 503 for %s, never an empty page', async (_, error) => {
    const read = error
      ? vi.fn().mockRejectedValue(error)
      : vi
          .fn()
          .mockResolvedValue(envelope(page([{ ...event, vote: 'maybe' }])));
    const { service } = setup(read);
    await expect(
      service.votes({ category: 'vote' }, { order: 'desc', limit: 7 }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('GatewayActivity.epochVotes', () => {
  const epochAnswer = (epoch: number, votes: number, closed = false) =>
    envelope({
      ...page([]),
      epoch,
      closed,
      counts: { votes, delegations: 3, registrations: 1 },
    });

  it('reads one activity/epochs count with the filter and holds it for a minute', async () => {
    const { service, read } = setup(
      vi.fn().mockResolvedValue(epochAnswer(1500, 42)),
    );
    expect(await service.epochVotes(1500, { category: 'vote' })).toEqual({
      epoch: 1500,
      votes: 42,
      delegations: 3,
      closed: false,
      updatedAt: '2026-12-10T06:00:00Z',
    });
    await service.epochVotes(1500, { category: 'vote' });
    expect(read).toHaveBeenCalledExactlyOnceWith('activity/epochs/1500', {
      category: 'vote',
    });
    vi.setSystemTime(Date.now() + 60_000);
    await service.epochVotes(1500, { category: 'vote' });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('holds a closed epoch longer', async () => {
    const { service, read } = setup(
      vi.fn().mockResolvedValue(epochAnswer(1499, 9, true)),
    );
    await service.epochVotes(1499, { category: 'vote' });
    await Promise.resolve();
    vi.setSystemTime(Date.now() + 5 * 60_000);
    await service.epochVotes(1499, { category: 'vote' });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('counts no votes in an epoch the indexed chain has not reached', async () => {
    const { service } = setup(
      vi
        .fn()
        .mockRejectedValue(
          new GatewayGovernanceUnavailable(
            'activity/epochs/1501',
            404,
            'not_found',
          ),
        ),
    );
    expect(await service.epochVotes(1501, { category: 'vote' })).toEqual({
      epoch: 1501,
      votes: 0,
      delegations: 0,
      closed: false,
      updatedAt: null,
    });
  });

  it('is a 503, never zero votes, for a 404 that is not the route not_found answer', async () => {
    // An unknown or undeployed route answers 404 without the contract's code.
    const { service } = setup(
      vi
        .fn()
        .mockRejectedValue(
          new GatewayGovernanceUnavailable('activity/epochs/1500', 404),
        ),
    );
    await expect(
      service.epochVotes(1500, { category: 'vote' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('is a 503, not held, when the count cannot be read', async () => {
    const { service, read } = setup(
      vi
        .fn()
        .mockRejectedValueOnce(new GatewayGovernanceUnavailable('x', 503))
        .mockResolvedValue(epochAnswer(1500, 1)),
    );
    await expect(
      service.epochVotes(1500, { category: 'vote' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      service.epochVotes(1500, { category: 'vote' }),
    ).resolves.toMatchObject({ votes: 1 });
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe('gateway envelope history', () => {
  const answer = (history: string, freshness = 'current') => ({
    ...envelope({}),
    history,
    freshness,
  });
  it('accepts unverified history on the indexed-view routes only, including a DRep voting record by credential, and a stale tip but not an unknown one', () => {
    for (const route of ['activity/events', 'activity/epochs/1500'])
      expect(
        gatewayEnvelope(route, answer('unverified'), 'preview').data,
      ).toEqual({});
    expect(() =>
      gatewayEnvelope('votes', answer('unverified'), 'preview'),
    ).toThrow(GatewayGovernanceUnavailable);
    for (const route of [
      'drep-voting-record/drep14wfnrtvjtkfqmj80n082yd97zqjl6r4y3zh55dqaj73zxypxf7z',
      'drep-vote-anchor/drep14wfnrtvjtkfqmj80n082yd97zqjl6r4y3zh55dqaj73zxypxf7z',
    ])
      expect(
        gatewayEnvelope(route, answer('unverified'), 'preview').data,
      ).toEqual({});
    expect(() =>
      gatewayEnvelope(
        'drep-voting-record/x/extra',
        answer('unverified'),
        'preview',
      ),
    ).toThrow(GatewayGovernanceUnavailable);
    expect(
      gatewayEnvelope(
        'activity/events',
        answer('unverified', 'stale'),
        'preview',
      ).data,
    ).toEqual({});
    expect(() =>
      gatewayEnvelope(
        'activity/events',
        answer('unverified', 'unknown'),
        'preview',
      ),
    ).toThrow(GatewayGovernanceUnavailable);
  });
});

describe('gateway delegation events', () => {
  const delegation = {
    kind: 'delegation',
    tx_hash: TX,
    tx_index: 0,
    index: 1,
    slot: 98,
    epoch: 1500,
    at: '2026-12-10T05:58:00.123456Z',
    drep_id: 'drep1abc',
    cursor: 'preview.d1',
    stake_address: 'stake_test1uabc',
  };

  it('reads one page of delegations with the feed DRep filter', async () => {
    const { service, read } = setup(
      vi.fn().mockResolvedValue(envelope(page([delegation]), 'preview.d2')),
    );
    const parameters = activityDelegationParameters({ drep: cip105 });
    expect(parameters).toEqual({ category: 'delegation', drep: cip105 });
    const answer = await service.delegations(parameters, {
      order: 'desc',
      limit: 5,
      at: 100,
    });
    expect(read).toHaveBeenCalledWith('activity/events', {
      category: 'delegation',
      drep: cip105,
      order: 'desc',
      limit: 5,
      at: 100,
    });
    expect(answer).toEqual({
      delegations: [
        {
          id: `${TX}:1`,
          time: Date.parse('2026-12-10T05:58:00.123Z') * 1000 + 456,
          drep_id: 'drep1abc',
          stake_address: 'stake_test1uabc',
          timestamp: '2026-12-10T05:58:00.123Z',
          epoch: 1500,
          amount_lovelace: null,
        },
      ],
      next: 'preview.d2',
    });
  });

  it('reads delegations at most fifty to a page', async () => {
    const { service, read } = setup(
      vi.fn().mockResolvedValue(envelope(page([delegation]))),
    );
    await service.delegations(
      { category: 'delegation' },
      { order: 'asc', limit: 100, after: 'preview.d1' },
    );
    expect(read).toHaveBeenCalledWith('activity/events', {
      category: 'delegation',
      order: 'asc',
      limit: ACTIVITY_DELEGATIONS_PAGE,
      after: 'preview.d1',
    });
    expect(ACTIVITY_DELEGATIONS_PAGE).toBe(50);
  });

  it('matches no delegation under an action or type filter', () => {
    expect(activityDelegationParameters({ action: 'x' })).toBeNull();
    expect(activityDelegationParameters({ type: 'info_action' })).toBeNull();
    expect(activityDelegationParameters({})).toEqual({
      category: 'delegation',
    });
  });

  it('counts an epoch of delegations', async () => {
    const { service } = setup(
      vi.fn().mockResolvedValue(
        envelope({
          epoch: 1500,
          closed: true,
          counts: { votes: 0, delegations: 12, registrations: 1 },
        }),
      ),
    );
    await expect(
      service.epochVotes(1500, { category: 'delegation' }),
    ).resolves.toMatchObject({ delegations: 12, votes: 0 });
  });

  it('is unavailable when the delegation page cannot be read', async () => {
    const { service } = setup(vi.fn().mockRejectedValue(new Error('down')));
    await expect(
      service.delegations(
        { category: 'delegation' },
        { order: 'desc', limit: 1 },
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
