import { describe, expect, it, vi } from 'vitest';
import type { GatewayAction } from '../governance-core/governance/gateway-actions';
import type { DelegationEvent } from '../governance-core/governance/gateway-drep-delegations';
import {
  delegatorChanges,
  openDuring,
  openForDrep,
  RANK_PAGES,
  readPower,
  readRanks,
  readVoteEpochs,
  votingActivity,
} from './drep-epoch-facts';

const hash = (n: number) => n.toString(16).padStart(64, '0');
const action = (n: number, change: Partial<GatewayAction> = {}) =>
  ({
    tx_hash: hash(n),
    cert_index: 0,
    submitted_epoch: 605,
    expiration: 611,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    ...change,
  }) as GatewayAction;
const move = (
  direction: 'arrived' | 'left',
  lovelace: string | null,
  epoch = 610,
) => ({ direction, lovelace, epoch }) as DelegationEvent;
/** A vote row; `counted` is false once a newer vote replaced it or the ledger dropped it. */
const vote = (n: number, epoch: number, counted = true) => ({
  proposal_tx_hash: hash(n),
  proposal_cert_index: 0,
  epoch,
  counted,
});
const chain = (
  answer: (route: string, query: Record<string, unknown>) => object,
) => {
  const read = vi.fn((route: string, query: Record<string, unknown>) =>
    Promise.resolve(answer(route, query)),
  );
  return {
    read,
    chain: { readGatewayGovernance: read } as unknown as Parameters<
      typeof readRanks
    >[0],
  };
};

describe('delegatorChanges', () => {
  it('counts one epoch and names only movements above the threshold', () => {
    expect(
      delegatorChanges(
        {
          truncated: false,
          events: [
            move('arrived', '100000000000'),
            move('arrived', null),
            move('left', '250000000000'),
            move('left', '100000000001'),
            move('arrived', '900000000000', 609),
          ],
        },
        610,
      ),
    ).toEqual({
      joined: 2,
      left: 2,
      largestJoined: null,
      largestLeft: '250000000000',
    });
  });

  it('gives no counts for a history that was cut short', () => {
    expect(delegatorChanges({ truncated: true, events: [] }, 610)).toBeNull();
  });
});

describe('openDuring', () => {
  it.each<[string, Partial<GatewayAction>, boolean]>([
    ['open throughout', {}, true],
    ['submitted that epoch', { submitted_epoch: 610 }, true],
    ['submitted later', { submitted_epoch: 611 }, false],
    ['in its last epoch', { expiration: 610 }, true],
    ['expired before', { expiration: 609 }, false],
    ['ratified the epoch after', { ratified_epoch: 611 }, true],
    ['ratified by then', { ratified_epoch: 610 }, false],
    ['dropped by then', { dropped_epoch: 608 }, false],
  ])('%s', (_, change, open) => {
    expect(openDuring(action(1, change), 610)).toBe(open);
  });
});

describe('votes', () => {
  const votes = new Map([
    [`${hash(1)}#0`, [611, 610, 608]],
    [`${hash(2)}#0`, [607]],
    [`${hash(3)}#0`, [611]],
  ]);

  it('counts an action once and ignores votes cast after the epoch', () => {
    expect(
      votingActivity(
        votes,
        [1, 2, 3, 4].map((n) => action(n)),
        610,
      ),
    ).toEqual({ voted: 1, eligible: 4, covered: 2 });
  });

  it('puts the soonest to close first and knows a vote cast since', () => {
    const listed = (n: number, expiry: number) => ({
      id: `${hash(n)}#0`,
      title: '',
      type: '',
      expiry,
    });
    expect(
      openForDrep([listed(4, 615), listed(3, 612)], votes).map((row) => [
        row.action.expiry,
        row.voted,
      ]),
    ).toEqual([
      [612, true],
      [615, false],
    ]);
  });

  it('reads back page by page and stops at the first older vote', async () => {
    const { chain: gateway, read } = chain((_, query) =>
      query.after
        ? { data: [vote(1, 608, false), vote(9, 604)], next_cursor: 'c3' }
        : { data: [vote(1, 610)], next_cursor: 'c2' },
    );
    expect(await readVoteEpochs(gateway, 'drep1', 605)).toEqual(
      new Map([[`${hash(1)}#0`, [610, 608]]]),
    );
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('leaves out votes the ledger dropped when the DRep retired', async () => {
    // Retired after voting on 1 and 2, registered again and voted on 2 once more.
    const { chain: gateway } = chain(() => ({
      data: [vote(2, 610), vote(2, 608, false), vote(1, 608, false)],
      next_cursor: null,
    }));
    const votes = await readVoteEpochs(gateway, 'drep1', 605);
    expect([...votes.keys()]).toEqual([`${hash(2)}#0`]);
  });
});

describe('readPower', () => {
  it('takes the power the next epoch opens with, against the one before', async () => {
    const rows = [
      { epoch: 610, amount: '5' },
      { epoch: 611, amount: '8' },
    ];
    const read = (data: object[]) =>
      readPower(chain(() => ({ data })).chain, 'drep1', 610);
    expect(await read(rows)).toEqual({ lovelace: '8', previous: '5' });
    expect(await read(rows.slice(1))).toEqual({
      lovelace: '8',
      previous: null,
    });
    expect(await read(rows.slice(0, 1))).toBeNull();
  });
});

describe('readRanks', () => {
  const directory = (total: number) =>
    chain((_, { page }) => ({
      snapshot: 's1',
      data: Array.from({ length: total }, (_, i) => ({
        drep_id: `d${i + 1}`,
        registered: true,
      })).slice(((page as number) - 1) * 100, (page as number) * 100),
    }));

  it('stops once everyone is found, with every page from one capture', async () => {
    const { chain: gateway, read } = directory(5_000);
    expect(await readRanks(gateway, new Set(['d3', 'd150']))).toEqual(
      new Map([
        ['d3', 3],
        ['d150', 150],
      ]),
    );
    expect(read.mock.calls.map(([, query]) => query.snapshot)).toEqual([
      undefined,
      's1',
    ]);
  });

  it('never reads past its bound for a DRep further down', async () => {
    const { chain: gateway, read } = directory(5_000);
    expect(await readRanks(gateway, new Set(['d1001']))).toEqual(new Map());
    expect(read).toHaveBeenCalledTimes(RANK_PAGES);
  });
});
