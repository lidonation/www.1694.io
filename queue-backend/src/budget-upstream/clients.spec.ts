import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import legacy from '../../../backend/test/fixtures/ekklesia/2025-ballot.json';
import legacyPage from '../../../backend/test/fixtures/ekklesia/2025-proposals.json';
import hydra from '../../../backend/test/fixtures/ekklesia/2026-ballot.json';
import hydraPage from '../../../backend/test/fixtures/ekklesia/2026-proposals.json';
import modulePage from '../../../backend/test/fixtures/ekklesia/module-proposals.json';
import vote from '../../../backend/test/fixtures/ekklesia/module-vote.json';
import voter from '../../../backend/test/fixtures/ekklesia/voter.json';
import voters from '../../../backend/test/fixtures/ekklesia/voters-list.json';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { EkklesiaClient } from './ekklesia.client';
import { ProposalModuleClient } from './proposal-module.client';

const config = new ConfigService();
const json = (body: unknown, headers?: HeadersInit) =>
  Response.json(body, { headers });
const limit = { acquire: vi.fn(async () => {}), defer: vi.fn(async () => {}) };
const ballotPage = (
  data: unknown[],
  page = 1,
  total = data.length,
  totalPages = 1,
) => ({
  data,
  pagination: { page, limit: 100, total, totalPages },
});
const requestUrl = (input: Parameters<typeof fetch>[0]) =>
  typeof input === 'string' || input instanceof URL
    ? new URL(input)
    : new URL(input.url);
const etag = 'W/"fixture"';

describe('Ekklesia client', () => {
  it('reads legacy and Hydra ballots and every proposal page, capped at 100', async () => {
    const [first, second] = hydraPage.data;
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(ballotPage([legacy, hydra])))
      .mockResolvedValueOnce(json(legacy))
      .mockResolvedValueOnce(json(ballotPage(legacyPage.data)))
      .mockResolvedValueOnce(json(ballotPage([first], 1, 2, 2)))
      .mockResolvedValueOnce(json(ballotPage([second], 2, 2, 2)));
    const client = new EkklesiaClient(config, limit, fetch);
    expect((await client.listBallots()).data).toEqual([legacy, hydra]);
    expect((await client.getBallot(legacy._id)).data).toEqual(legacy);
    expect((await client.listBallotProposals(legacy._id)).data).toEqual(
      legacyPage.data,
    );
    expect((await client.listBallotProposals(hydra._id)).data).toEqual(
      hydraPage.data,
    );
    expect(
      fetch.mock.calls.slice(-2).map(([url]) => requestUrl(url).search),
    ).toEqual(['?page=1&limit=100', '?page=2&limit=100']);
    expect(fetch.mock.calls[0][1].headers).toHaveProperty(
      'User-Agent',
      '1694.io budget sync',
    );
  });

  it('reuses validated ETags for only the exact page, and refetches an unbacked 304', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(ballotPage(hydraPage.data), { ETag: etag }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(json(ballotPage([])));
    const client = new EkklesiaClient(config, limit, fetch);
    const initial = await client.listBallotProposals(hydra._id);
    expect(fetch.mock.calls[0][1].cache).toBe('no-cache');
    expect(
      await client.listBallotProposals(hydra._id, initial.cache),
    ).toMatchObject({ status: 'unchanged', data: hydraPage.data });
    expect(
      (await client.listBallotProposals(legacy._id, initial.cache)).status,
    ).toBe('updated');
    expect(
      fetch.mock.calls.map(([, options]) =>
        new Headers(options.headers).get('if-none-match'),
      ),
    ).toEqual([null, etag, null, null]);
  });

  it.each([
    [
      'options',
      (proposal: (typeof hydraPage.data)[number]) => {
        proposal.voteOptions[1].id = 99;
      },
    ],
    [
      'certification',
      (proposal: (typeof hydraPage.data)[number]) => {
        proposal.result.certifiedAt = 'yesterday';
      },
    ],
    [
      'identity URL',
      (proposal: (typeof hydraPage.data)[number]) => {
        proposal.data.upstream.apiUrl =
          'https://other.invalid/api/v0/proposals/abc';
      },
    ],
    [
      'ballot ID',
      (proposal: (typeof hydraPage.data)[number]) => {
        proposal.ballotId = legacy._id;
      },
    ],
  ])(
    'rejects invalid %s without dropping the proposal',
    async (_name, corrupt) => {
      const proposal = structuredClone(hydraPage.data[0]);
      corrupt(proposal);
      const client = new EkklesiaClient(config, limit, () =>
        Promise.resolve(json(ballotPage([proposal]))),
      );
      await expect(client.listBallotProposals(hydra._id)).rejects.toThrow();
    },
  );

  it('reads voter pages and details, preserving exact voting power and extras', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(ballotPage(voters.data)))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ...voter, extra: true }).replace(
            '7703022809848',
            '9007199254740993',
          ),
        ),
      );
    const client = new EkklesiaClient(config, limit, fetch);
    expect((await client.listVoters()).data).toEqual(voters.data);
    const detail = (await client.getVoter(voter.userId)).data;
    expect(detail.extra).toBe(true);
    expect(detail.votes[0].votingPower).toBe('9007199254740993');
  });

  it('leaves other ballots in a voter record to the budget projection, but requires their IDs', async () => {
    const detail = structuredClone(voter);
    detail.votes[0].proposals[0].vote = ['Maybe'];
    const client = new EkklesiaClient(config, limit, () =>
      Promise.resolve(json(detail)),
    );
    // projectVoter rejects an unknown label on the budget ballot it reads.
    const { data } = await client.getVoter(voter.userId);
    expect(data.votes[0]).toMatchObject({
      proposals: [{ vote: ['Maybe'] }, { vote: ['No'] }],
    });
    const unidentified = new EkklesiaClient(config, limit, () =>
      Promise.resolve(json({ ...voter, votes: [{ status: 'closed' }] })),
    );
    await expect(unidentified.getVoter(voter.userId)).rejects.toThrow();
  });

  it('rejects fractional voting power that rounds to an integer', async () => {
    const body = JSON.stringify(voter).replace(
      '7703022809848',
      '7703022809848.0001',
    );
    const client = new EkklesiaClient(config, limit, () =>
      Promise.resolve(new Response(body)),
    );
    await expect(client.getVoter(voter.userId)).rejects.toThrow();
  });

  it('reads the distinct flat proposal detail response', async () => {
    const [row] = hydraPage.data;
    const detail = {
      _id: row._id,
      ballotId: row.ballotId,
      title: row.title,
      data: row.data,
      voteType: row.voteType,
      voteOptions: row.voteOptions,
      ballotStatus: 'closed',
      results: row.result.results,
    };
    const client = new EkklesiaClient(config, limit, () =>
      Promise.resolve(json(detail)),
    );
    expect((await client.getProposal(row._id)).data).toEqual(detail);
  });

  it.each([
    [429, { 'Retry-After': '12' }, 12_000],
    [200, { 'ratelimit-remaining': '0', 'ratelimit-reset': '8' }, 8_000],
  ] as const)(
    'shares provider deferrals for status %s',
    async (status, headers, delay) => {
      using clock = vi.spyOn(Date, 'now').mockReturnValue(10_000);
      const localLimit = { ...limit, defer: vi.fn(async () => {}) };
      const client = new EkklesiaClient(config, localLimit, () =>
        Promise.resolve(new Response(null, { status, headers })),
      );
      await expect(client.getBallot(hydra._id)).rejects.toMatchObject({
        reason: 'throttle',
        retryAt: 10_000 + delay,
      });
      expect(localLimit.defer).toHaveBeenCalledWith(delay);
      expect(clock).toHaveBeenCalled();
    },
  );
});

describe('proposal module client', () => {
  it('defers when a successful response exhausts the module quota', async () => {
    const client = new ProposalModuleClient(config, () =>
      Promise.resolve(
        json(vote, { 'ratelimit-remaining': '0', 'ratelimit-reset': '8' }),
      ),
    );
    await expect(client.getVote(vote.slug)).rejects.toMatchObject({
      reason: 'throttle',
    });
  });

  it('bounds pagination when the module never reports a last page', async () => {
    let page = 0;
    const client = new ProposalModuleClient(config, () => {
      if (++page > 1000) throw new Error('Exceeded page budget');
      return Promise.resolve(
        json({
          data: [{ ...modulePage.data[0], _id: `id${page}` }],
          meta: { page, hasNextPage: true },
        }),
      );
    });
    await expect(client.listProposals(vote._id)).rejects.toThrow(
      'Upstream page limit',
    );
    expect(page).toBe(1000);
  });

  it('reads vote and proposal detail and follows hasNextPage on the requested vote', async () => {
    const [first, second] = modulePage.data;
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(json(vote))
      .mockResolvedValueOnce(json(first))
      .mockResolvedValueOnce(
        json({ data: [first], meta: { page: 1, hasNextPage: true } }),
      )
      .mockResolvedValueOnce(
        json({ data: [second], meta: { page: 2, hasNextPage: false } }),
      );
    const client = new ProposalModuleClient(config, fetch);
    expect((await client.getVote(vote.slug)).data).toEqual(vote);
    expect((await client.getProposal(first._id)).data).toEqual(first);
    expect((await client.listProposals(vote._id)).data).toEqual([
      first,
      second,
    ]);
    expect(
      fetch.mock.calls
        .slice(-2)
        .map(([url]) => Object.fromEntries(requestUrl(url).searchParams)),
    ).toEqual([
      { vote: vote._id, page: '1', limit: '100' },
      { vote: vote._id, page: '2', limit: '100' },
    ]);
  });

  it('rejects a missing vote before fetch and separates permanent failures from deferrals', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 400 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const client = new ProposalModuleClient(config, fetch);
    await expect(client.listProposals('')).rejects.toBeInstanceOf(TypeError);
    expect(fetch).not.toHaveBeenCalled();
    await expect(client.listProposals(vote._id)).rejects.toMatchObject({
      status: 400,
    });
    await expect(client.listProposals(vote._id)).rejects.toBeInstanceOf(
      ProviderDeferred,
    );
  });
});
