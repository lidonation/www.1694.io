import { bech32 } from 'bech32';
import { describe, expect, it, vi } from 'vitest';
import type { GatewayAction } from '../governance/gateway-actions';
import type { GatewayVote } from '../governance/gateway-votes';
import {
  chainOrder,
  periodVote,
  readPeriodVote,
  type DelegationPeriod,
} from './delegator-record.service';

const drep = (byte: string, cip129 = false) =>
  bech32.encode(
    'drep',
    bech32.toWords(
      Buffer.from(`${cip129 ? '22' : ''}${byte.repeat(28)}`, 'hex'),
    ),
  );
const tx = (n: number) => n.toString(16).padStart(64, '0');
const OLD = drep('11');
const NEW = drep('22');

const vote = (
  slot: number,
  hash: number,
  voter: string,
  choice: GatewayVote['vote'],
  anchor: string | null = null,
): GatewayVote => ({
  tx_hash: tx(hash),
  cert_index: 0,
  proposal_id: 'gov_action1x',
  proposal_tx_hash: 'aa'.repeat(32),
  proposal_cert_index: 0,
  voter_role: 'drep',
  voter,
  voter_has_script: false,
  vote: choice,
  counted: true,
  epoch: 5,
  slot,
  voted_at: '2026-12-01T00:00:00Z',
  anchor_url: anchor,
  anchor_hash: null,
  voting_power: null,
  power_epoch: null,
});

// The redelegation (tx 30) and a vote (tx 31) share slot 30; tx 30 comes first.
const periods: DelegationPeriod[] = [
  {
    id: 'second',
    drep: NEW,
    start: { slot: '30', tx_hash: tx(30) },
    end: null,
    fromEpoch: 5,
    toEpoch: null,
  },
  {
    id: 'first',
    drep: OLD,
    start: { slot: '10', tx_hash: tx(10) },
    end: { slot: '30', tx_hash: tx(30) },
    fromEpoch: 5,
    toEpoch: 5,
  },
];
const positions: Record<string, number> = { [tx(30)]: 1, [tx(31)]: 2 };

function gateway() {
  return {
    getTransaction: vi.fn(async (hash: string) => ({
      hash,
      index: positions[hash],
    })),
  };
}

describe('periodVote', () => {
  it('uses the newest vote inside a delegation period, including an intra-epoch redelegation', async () => {
    const chain = gateway();
    const order = chainOrder(chain);
    const votes = [
      vote(30, 31, OLD, 'no'),
      vote(20, 21, NEW, 'yes'),
      vote(20, 20, OLD, 'abstain', 'ipfs://fixture'),
    ];
    await expect(periodVote(order, periods, votes, '40')).resolves.toEqual({
      period: 'first',
      vote: 'abstain',
      rationale: 'ipfs://fixture',
    });
    expect(chain.getTransaction).toHaveBeenCalledTimes(2);
  });

  it('matches a vote cast under the CIP-129 spelling of the period DRep', async () => {
    const votes = [vote(30, 31, drep('22', true), 'yes')];
    await expect(
      periodVote(chainOrder(gateway()), periods, votes, '40'),
    ).resolves.toEqual({ period: 'second', vote: 'yes', rationale: null });
  });

  it('ignores votes after the verified tip and returns null when no period voted', async () => {
    const votes = [vote(41, 41, NEW, 'yes'), vote(5, 5, OLD, 'no')];
    await expect(
      periodVote(chainOrder(gateway()), periods, votes, '40'),
    ).resolves.toBeNull();
  });
});

describe('readPeriodVote', () => {
  const action = {
    id: 'gov_action1x',
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
  } as GatewayAction;

  it('stops at a matching first-page vote, even if the gateway has more pages', async () => {
    const actionVotesPage = vi.fn().mockResolvedValueOnce({
      rows: [
        vote(45, 45, NEW, 'no'),
        { ...vote(32, 32, NEW, 'yes'), counted: false },
      ],
      nextCursor: 'older',
      indexedSlot: 40,
    });
    await expect(
      readPeriodVote(
        { actionVotesPage },
        action,
        chainOrder(gateway()),
        periods,
        '40',
      ),
    ).resolves.toEqual({ period: 'second', vote: 'yes', rationale: null });
    expect(actionVotesPage).toHaveBeenCalledExactlyOnceWith(action, 'drep', {
      after: undefined,
    });
  });

  it('continues past ineligible votes but stops once the delegation history is exhausted', async () => {
    const actionVotesPage = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [vote(40, 40, OLD, 'yes')],
        nextCursor: 'older',
        indexedSlot: 40,
      })
      .mockResolvedValueOnce({
        rows: [vote(9, 9, OLD, 'yes')],
        nextCursor: 'too-old',
        indexedSlot: 40,
      });
    await expect(
      readPeriodVote(
        { actionVotesPage },
        action,
        chainOrder(gateway()),
        periods,
        '40',
      ),
    ).resolves.toBeNull();
    expect(actionVotesPage).toHaveBeenCalledTimes(2);
    expect(actionVotesPage).toHaveBeenLastCalledWith(action, 'drep', {
      after: 'older',
    });
  });

  it('does not report no vote when the gateway is behind the record snapshot', async () => {
    const actionVotesPage = vi.fn().mockResolvedValueOnce({
      indexedSlot: 39,
      rows: [],
      nextCursor: null,
    });
    await expect(
      readPeriodVote(
        { actionVotesPage },
        action,
        chainOrder(gateway()),
        periods,
        '40',
      ),
    ).rejects.toThrow('Action votes are behind the record snapshot');
  });

  it('restarts from the newest page when the indexed point moves mid-walk', async () => {
    const actionVotesPage = vi
      .fn()
      .mockResolvedValueOnce({ indexedSlot: 40, rows: [], nextCursor: 'older' })
      .mockResolvedValueOnce({ indexedSlot: 41, rows: [], nextCursor: null })
      .mockResolvedValueOnce({
        indexedSlot: 41,
        rows: [vote(35, 35, NEW, 'yes')],
        nextCursor: null,
      });
    await expect(
      readPeriodVote(
        { actionVotesPage },
        action,
        chainOrder(gateway()),
        periods,
        '40',
      ),
    ).resolves.toEqual({ period: 'second', vote: 'yes', rationale: null });
    expect(actionVotesPage).toHaveBeenCalledTimes(3);
    expect(actionVotesPage).toHaveBeenLastCalledWith(action, 'drep', {
      after: undefined,
    });
  });

  it('rejects an indexed point that keeps moving instead of reporting no vote', async () => {
    let slot = 40;
    const actionVotesPage = vi.fn(async () => ({
      indexedSlot: slot++,
      rows: [],
      nextCursor: 'older',
    }));
    await expect(
      readPeriodVote(
        { actionVotesPage },
        action,
        chainOrder(gateway()),
        periods,
        '40',
      ),
    ).rejects.toThrow('Action vote snapshot changed');
    expect(actionVotesPage).toHaveBeenCalledTimes(6);
  });

  it('reads a closed action newest first and stops at the first page that answers', async () => {
    const actionVotesPage = vi.fn().mockResolvedValueOnce({
      rows: [vote(35, 35, NEW, 'yes'), vote(32, 32, NEW, 'no')],
      nextCursor: 'older',
      indexedSlot: 41,
    });
    const closed = { ...action, expired_epoch: 7 };
    await expect(
      readPeriodVote(
        { actionVotesPage },
        closed,
        chainOrder(gateway()),
        periods,
        '40',
      ),
    ).resolves.toEqual({ period: 'second', vote: 'yes', rationale: null });
    expect(actionVotesPage).toHaveBeenCalledExactlyOnceWith(closed, 'drep', {
      after: undefined,
    });
  });

  it('keeps walking a closed action while the indexed point moves, since its votes are final', async () => {
    const actionVotesPage = vi
      .fn()
      .mockResolvedValueOnce({ indexedSlot: 40, rows: [], nextCursor: 'older' })
      .mockResolvedValueOnce({
        indexedSlot: 41,
        rows: [vote(35, 35, NEW, 'yes')],
        nextCursor: null,
      });
    const closed = { ...action, ratified_epoch: 7 };
    await expect(
      readPeriodVote(
        { actionVotesPage },
        closed,
        chainOrder(gateway()),
        periods,
        '40',
      ),
    ).resolves.toEqual({ period: 'second', vote: 'yes', rationale: null });
    expect(actionVotesPage).toHaveBeenCalledTimes(2);
    expect(actionVotesPage).toHaveBeenLastCalledWith(closed, 'drep', {
      after: 'older',
    });
  });

  it('rejects a repeated continuation instead of reporting no vote', async () => {
    const actionVotesPage = vi
      .fn()
      .mockResolvedValue({ rows: [], nextCursor: 'repeat', indexedSlot: 40 });
    await expect(
      readPeriodVote(
        { actionVotesPage },
        action,
        chainOrder(gateway()),
        periods,
        '40',
      ),
    ).rejects.toThrow('Repeated action vote cursor');
    expect(actionVotesPage).toHaveBeenCalledTimes(2);
  });
});

describe('chainOrder', () => {
  it('orders by slot without asking the gateway, and reads a position once', async () => {
    const chain = gateway();
    const order = chainOrder(chain);
    expect(
      await order({ slot: '9', tx_hash: tx(30) }, { slot: '10', tx_index: 0 }),
    ).toBeLessThan(0);
    expect(chain.getTransaction).not.toHaveBeenCalled();
    expect(
      await order({ slot: '30', tx_index: 1 }, { slot: '30', tx_hash: tx(30) }),
    ).toBe(0);
    expect(
      await order(
        { slot: '30', tx_hash: tx(31) },
        { slot: '30', tx_hash: tx(30) },
      ),
    ).toBeGreaterThan(0);
    expect(chain.getTransaction).toHaveBeenCalledTimes(2);
  });
});
