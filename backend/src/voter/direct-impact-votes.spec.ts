import { describe, expect, it, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import { canonicalActionId } from 'src/governance/action-id';
import {
  directImpactOrder,
  readDirectImpactPage,
  type DirectImpactVote,
} from './direct-impact-votes';

const hex = (n: number) => n.toString(16).padStart(64, '0');
const at = (second: number) =>
  new Date(Date.UTC(2026, 0, 1) + second * 1000).toISOString();

type Choice = 'yes' | 'no' | 'abstain';
/** A latest cast vote on action `n`, at `second`. */
function cast(n: number, choice: Choice, second: number): DirectImpactVote {
  return {
    id: canonicalActionId(`${hex(n)}#0`),
    tx_hash: hex(n),
    cert_index: 0,
    vote: choice,
    vote_tx_hash: hex(10_000 + n),
    vote_time: at(second),
    vote_epoch: Math.floor(second / 100),
    anchor_url: null,
    anchor_hash: null,
    governance_type: 'info_action',
    status: 'voting_open',
    expiration_epoch: 30,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    title: null,
    abstract: null,
    proposal_rationale: null,
    proposal_anchor_hash: null,
  };
}

/**
 * The gateway's `drep-voting-record` for one DRep, as a `vote=` filter serves it:
 * cast-only rows in the record's order. Unfiltered it would mix in missed
 * actions, so every read must name a choice.
 */
function record(votes: DirectImpactVote[], history = 'verified') {
  const getGatewayDrepVotingData = vi.fn(
    (_route: string, query: string, _id?: string): Promise<unknown> => {
      const q = new URLSearchParams(query);
      expect(['yes', 'no', 'abstain']).toContain(q.get('vote'));
      const rows = votes
        .filter((v) => v.vote === q.get('vote'))
        .sort(directImpactOrder);
      const offset = Number(q.get('offset'));
      return Promise.resolve({
        history,
        located_page: null,
        total_items: rows.length,
        totals: null,
        registration_epoch: 1,
        rows: rows.slice(offset, offset + Number(q.get('limit'))),
        epoch: 20,
        updated_at: '2026-02-06T00:00:20Z',
      });
    },
  );
  const reads = () =>
    getGatewayDrepVotingData.mock.calls.map(([route, query, id]) => [
      route,
      Object.fromEntries(new URLSearchParams(query)),
      id,
    ]);
  return { chain: { getGatewayDrepVotingData }, reads };
}

const unavailable = (status: number) =>
  new HttpException('Gateway voting data is unavailable', 503, {
    cause: new GatewayGovernanceUnavailable('drep-voting-record', status),
  });

describe('direct DRep Impact pages from the voting record', () => {
  it('reads one cast-only page per choice and merges them newest first', async () => {
    const votes = [
      cast(1, 'yes', 100),
      cast(2, 'no', 300),
      cast(3, 'abstain', 200),
      cast(4, 'yes', 300),
    ];
    const { chain, reads } = record(votes);
    const page = await readDirectImpactPage(chain, 'drep1x', 0, 3);
    // Same vote time: action transaction hash ascending, as the gateway orders.
    expect(page.rows.map((r) => r.tx_hash)).toEqual([hex(2), hex(4), hex(3)]);
    expect(page.total).toBe(4);
    expect(reads()).toEqual(
      ['yes', 'no', 'abstain'].map((vote) => [
        'drep-voting-record',
        { limit: '3', offset: '0', vote },
        'drep1x',
      ]),
    );
  });

  it('reads each list only as deep as the requested page, never the whole history', async () => {
    const votes = Array.from({ length: 400 }, (_, i) =>
      cast(i, 'yes', 1000 - i),
    ).concat([cast(500, 'no', 5)]);
    const { chain, reads } = record(votes);
    const page = await readDirectImpactPage(chain, 'drep1x', 150, 10);
    expect(page.rows.map((r) => r.tx_hash)).toEqual(
      Array.from({ length: 10 }, (_, i) => hex(150 + i)),
    );
    expect(page.total).toBe(401);
    expect(reads().map(([, q]) => q)).toEqual([
      { limit: '100', offset: '0', vote: 'yes' },
      { limit: '100', offset: '0', vote: 'no' },
      { limit: '100', offset: '0', vote: 'abstain' },
      { limit: '60', offset: '100', vote: 'yes' },
    ]);
  });

  it('answers a page past the end with the total and no further reads', async () => {
    const { chain, reads } = record([cast(1, 'yes', 1), cast(2, 'no', 2)]);
    await expect(readDirectImpactPage(chain, 'drep1x', 10, 5)).resolves.toEqual(
      {
        rows: [],
        total: 2,
      },
    );
    expect(reads()).toHaveLength(3);
  });

  it('answers a page past the end of a long history from the first reads alone', async () => {
    const votes = Array.from({ length: 450 }, (_, i) =>
      cast(i, 'yes', 1000 - i),
    );
    const { chain, reads } = record(votes);
    await expect(
      readDirectImpactPage(chain, 'drep1x', 1_000_000, 10),
    ).resolves.toEqual({ rows: [], total: 450 });
    expect(reads().map(([, q]) => q)).toEqual(
      ['yes', 'no', 'abstain'].map((vote) => ({
        limit: '100',
        offset: '0',
        vote,
      })),
    );
  });

  it('treats a DRep the voting record has never seen as having no votes', async () => {
    const chain = {
      getGatewayDrepVotingData: vi.fn().mockRejectedValue(unavailable(404)),
    };
    await expect(readDirectImpactPage(chain, 'drep1x', 0, 6)).resolves.toEqual({
      rows: [],
      total: 0,
    });
  });

  it('fails as unavailable, never empty, when the gateway cannot answer', async () => {
    const chain = {
      getGatewayDrepVotingData: vi.fn().mockRejectedValue(unavailable(503)),
    };
    await expect(
      readDirectImpactPage(chain, 'drep1x', 0, 6),
    ).rejects.toMatchObject({ route: 'drep-voting-record', status: 503 });
  });

  it('does not present indexed history as an authoritative impact total', async () => {
    const { chain } = record([], 'unverified');
    await expect(
      readDirectImpactPage(chain, 'drep1x', 0, 6),
    ).rejects.toMatchObject({
      code: 'history_unverified',
    });
  });

  it('keeps a rejected DRep ID a client error', async () => {
    const rejected = new HttpException('Invalid DRep credential', 400);
    const chain = {
      getGatewayDrepVotingData: vi.fn().mockRejectedValue(rejected),
    };
    await expect(readDirectImpactPage(chain, 'drep1x', 0, 6)).rejects.toBe(
      rejected,
    );
  });

  it.each([
    [
      'a list missing for only some choices',
      (q: URLSearchParams) =>
        q.get('vote') === 'no' ? Promise.reject(unavailable(404)) : null,
    ],
    [
      'a tip epoch that moves between reads',
      (q: URLSearchParams) => (q.get('vote') === 'no' ? { epoch: 21 } : null),
    ],
    [
      'a total that changes between pages',
      (q: URLSearchParams) =>
        q.get('offset') === '100' ? { total_items: 999 } : null,
    ],
    [
      'a row with another choice than the filter',
      (q: URLSearchParams, rows: DirectImpactVote[]) =>
        q.get('vote') === 'yes'
          ? { rows: rows.map((r) => ({ ...r, vote: 'no' })) }
          : null,
    ],
    [
      'rows out of the voting record order',
      (q: URLSearchParams, rows: DirectImpactVote[]) =>
        q.get('vote') === 'yes' ? { rows: [...rows].reverse() } : null,
    ],
    [
      'an empty continuation page',
      (q: URLSearchParams) => (q.get('offset') === '100' ? { rows: [] } : null),
    ],
  ])('rejects %s rather than paging wrongly', async (_case, change) => {
    const votes = Array.from({ length: 120 }, (_, i) =>
      cast(i, 'yes', 1000 - i),
    ).concat([cast(500, 'no', 5)]);
    const { chain } = record(votes);
    const real = chain.getGatewayDrepVotingData.getMockImplementation();
    chain.getGatewayDrepVotingData.mockImplementation(async (r, query, id) => {
      const answer = (await real(r, query, id)) as {
        rows: DirectImpactVote[];
      };
      const patch = change(new URLSearchParams(query), answer.rows);
      return patch instanceof Promise ? patch : { ...answer, ...patch };
    });
    await expect(
      readDirectImpactPage(chain, 'drep1x', 100, 10),
    ).rejects.toMatchObject({ code: 'inconsistent_page' });
  });

  it('rejects one action listed under two choices', async () => {
    const twice = cast(1, 'no', 50);
    const { chain } = record([cast(1, 'yes', 50)]);
    const real = chain.getGatewayDrepVotingData.getMockImplementation();
    chain.getGatewayDrepVotingData.mockImplementation(async (r, query, id) => {
      const answer = (await real(r, query, id)) as object;
      return new URLSearchParams(query).get('vote') === 'no'
        ? { ...answer, rows: [twice], total_items: 1 }
        : answer;
    });
    await expect(
      readDirectImpactPage(chain, 'drep1x', 0, 6),
    ).rejects.toMatchObject({ code: 'inconsistent_page' });
  });

  it('matches a full sort of every vote for any history and page (seeded)', async () => {
    let seed = 0x1694;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pick = (n: number) => Math.floor(random() * n);
    const choices: Choice[] = ['yes', 'no', 'abstain'];
    for (let run = 0; run < 120; run++) {
      // Half the histories favour one choice, so a list runs past one page.
      const bias = pick(2) ? choices[pick(3)] : null;
      const votes = Array.from({ length: pick(330) }, (_, i) =>
        // Few distinct times, so same-block ties are common.
        cast(
          pick(1_000_000) * 1000 + i,
          bias && pick(5) ? bias : choices[pick(3)],
          pick(40),
        ),
      );
      const limit = 1 + pick(100);
      const offset = pick(votes.length + 20);
      const { chain } = record(votes);
      const page = await readDirectImpactPage(chain, 'drep1x', offset, limit);
      const expected = [...votes]
        .sort(directImpactOrder)
        .slice(offset, offset + limit);
      expect(page.rows.map((r) => r.id)).toEqual(expected.map((r) => r.id));
      expect(page.total).toBe(votes.length);
    }
  });
});
