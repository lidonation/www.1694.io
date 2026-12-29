import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { GovernanceActionsService } from 'src/governance-actions/governance-actions.service';
import { canonicalActionId } from 'src/governance/action-id';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { GatewayVotes } from 'src/governance/gateway-votes';
import { ProposalVotesService } from 'src/proposals/proposal-votes.service';
import {
  FRESHNESS,
  gatewayPage,
  type PublicApi,
  servePublicApi,
  STAKE,
  STAKE_HEX,
} from '../../test/helpers/public-api';
import { errorAnswer } from './contract';
import {
  getGovernanceAction,
  listGovernanceActions,
} from './governance-actions.routes';
import { REMOVED_STAKE_ADDRESS } from './stake-address';

const TX = 'c'.repeat(64);
const ID = canonicalActionId(`${TX}#0`);

const action = {
  id: ID,
  tx_hash: TX,
  cert_index: 0,
  governance_type: 'treasury_withdrawals',
  status: 'enacted',
  deposit: '100000000000',
  return_address: STAKE,
  submitted_epoch: 90,
  submitted_at: '2026-12-01T00:00:00Z',
  expiration: 97,
  ratified_epoch: 95,
  enacted_epoch: 96,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: 'https://example.org/action.jsonld',
  anchor_hash: 'd'.repeat(64),
  // A column the gateway could add one day.
  internal_note: 'not for the public',
} satisfies GatewayAction & Record<string, unknown>;

const tally = {
  tallies: [
    {
      body: 'drep',
      yes: 4,
      no: 1,
      abstain: 0,
      yesStakeLovelace: '9007199254740993',
      noStakeLovelace: '70',
      abstainStakeLovelace: '0',
      yesPercentage: 71.5,
      threshold: 67,
      seatedYes: null,
      seatedNo: null,
      seatedAbstain: null,
      availability: [] as string[],
    },
  ],
  votingBodies: ['drep'],
  evaluationEpoch: 95,
  tallyState: 'final',
  bootstrapPhase: false,
  securityRelevant: false,
  notVoted: { drep: { count: 7, lovelace: '300' } },
};

/** How each voter voted; the gateway keeps one row for each. */
const voter = (n: number, more: object = {}) => ({
  voter_role: 'drep',
  voter: `drep1voter${n}`,
  voter_has_script: false,
  vote: 'yes',
  block_time: '2026-12-20T10:00:00Z',
  epoch: 92,
  tx_hash: 'e'.repeat(64),
  anchor_url: null as string | null,
  anchor_hash: null as string | null,
  voting_power: '9007199254740993',
  power_epoch: 95,
  replaced: null as object | null,
  name: `Voter ${n}`,
  ticker: null as string | null,
  ...more,
});
/** Nine committee ballots, one of them from a member without a seat. */
const committee = {
  ...tally.tallies[0],
  body: 'committee',
  yes: 6,
  no: 2,
  abstain: 1,
  yesStakeLovelace: null,
  noStakeLovelace: null,
  abstainStakeLovelace: null,
  yesPercentage: 75,
  threshold: 66.7,
  seatedYes: 6,
  // The ledger counts a silent seat as No.
  seatedNo: 2,
  seatedAbstain: 1,
};

describe('governance actions on /v1', () => {
  let rows: GatewayAction[];
  let voters: ReturnType<typeof voter>[];
  let api: PublicApi;
  let broken: Set<string>;
  let tallies: MockInstance;
  const get = (path: string, headers?: Record<string, string>) =>
    api.get(path, headers);

  beforeEach(async () => {
    rows = [action];
    voters = [voter(1), voter(2, { vote: 'no' }), voter(3)];
    api = await servePublicApi({
      proposals: (route, query) => {
        if (route.endsWith('/voters')) {
          const list = voters.filter(
            ({ voter_role, vote }) =>
              voter_role === query.role && (!query.vote || vote === query.vote),
          );
          const count = (choice: string) =>
            list.filter(({ vote }) => vote === choice).length;
          return {
            ...gatewayPage(list, query),
            counts: {
              yes: count('yes'),
              no: count('no'),
              abstain: count('abstain'),
            },
          };
        }
        return query.ids === undefined ? gatewayPage(rows, query) : rows;
      },
      anchors: () => [
        {
          url: action.anchor_url,
          json_metadata: {
            body: {
              title: `Pay ${STAKE}`,
              abstract: `The account is ${STAKE_HEX}.`,
              motivation: 'Why',
              rationale: 'Because',
            },
          },
        },
      ],
      description: () => ({ governance_description: null }),
      withdrawals: () => [
        { stake_address: STAKE, amount: '9007199254740993' },
        { stake_address: STAKE, amount: '7' },
      ],
    });
    broken = api.broken;
    tallies = vi
      .spyOn(api.app.get(GatewayVotes), 'tallies')
      .mockResolvedValue(new Map([[ID, tally]]) as never);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await api.close();
  });

  it('lists actions with exact amounts and no stake address', async () => {
    const { body } = await get('/v1/governance-actions?pageSize=5');
    expect(body).toEqual({
      data: [
        {
          id: ID,
          txHash: TX,
          certIndex: 0,
          type: 'treasury-withdrawal',
          title: `Pay ${REMOVED_STAKE_ADDRESS}`,
          status: 'enacted',
          statusSince: { epoch: 96, date: '2026-12-24T00:00:00.000Z' },
          submitted: { epoch: 90, date: '2026-12-01T00:00:00.000Z' },
          withdrawalLovelace: '9007199254741000',
        },
      ],
      page: { number: 1, size: 5, totalItems: 1, totalPages: 1 },
      freshness: FRESHNESS,
    });
  });

  it('gives one action by any form of its ID', async () => {
    const answers = await Promise.all(
      [ID, TX, `${TX.toUpperCase()}%230`].map((id) =>
        get(`/v1/governance-actions/${id}`),
      ),
    );
    for (const { body } of answers) expect(body).toEqual(answers[0].body);
    const { data } = answers[0].body;
    expect(data).toMatchObject({
      id: ID,
      withdrawalLovelace: '9007199254741000',
      lastVotingEpoch: { epoch: 97, date: '2026-12-26T00:00:00.000Z' },
      ratified: { epoch: 95 },
      enacted: { epoch: 96 },
      expired: null,
      document: {
        state: 'verified',
        abstract: `The account is ${REMOVED_STAKE_ADDRESS}.`,
      },
      votes: {
        state: 'final',
        bodies: [
          {
            body: 'drep',
            yes: 4,
            didNotVote: 7,
            yesLovelace: '9007199254740993',
            didNotVoteLovelace: '300',
            yesPercent: 71.5,
            thresholdPercent: 67,
          },
        ],
      },
    });
    expect(JSON.stringify(data)).not.toContain('not for the public');
  });

  it('counts the committee by seat, as the site does', async () => {
    tallies.mockImplementation(
      (_: unknown, options: { includeCommitteeNonVoters?: boolean }) =>
        Promise.resolve(
          new Map([
            [
              ID,
              {
                ...tally,
                tallies: [committee],
                ...(options.includeCommitteeNonVoters && {
                  committeeDidNotVote: 1,
                }),
              },
            ],
          ]),
        ),
    );
    const { body } = await get(`/v1/governance-actions/${ID}`);
    expect(body.data).toMatchObject({
      votes: {
        bodies: [
          { body: 'committee', yes: 6, no: 1, abstain: 1, didNotVote: 1 },
        ],
      },
    });
  });

  it('does not call an action expired before the chain does', async () => {
    const undecided = { ...action, ratified_epoch: null, enacted_epoch: null };
    rows = [undecided];
    const { body } = await get(`/v1/governance-actions/${ID}`);
    expect(body.data).toMatchObject({
      status: 'pending',
      expired: null,
      dropped: null,
    });

    rows = [{ ...undecided, expired_epoch: 98, dropped_epoch: 99 }];
    api.forget();
    const { body: removed } = await get(`/v1/governance-actions/${ID}`);
    expect(removed.data).toMatchObject({
      status: 'expired',
      expired: { epoch: 98 },
      dropped: { epoch: 99 },
    });
  });

  it('answers 503 when the parameters an action changes cannot be read', async () => {
    rows = [{ ...action, governance_type: 'parameter_change' }];
    broken.add('description');
    expect((await get(`/v1/governance-actions/${ID}`)).status).toBe(503);
    broken.clear();
    expect((await get(`/v1/governance-actions/${ID}`)).status).toBe(200);
  });

  it('answers an empty list only when nothing matches', async () => {
    rows = [];
    const { status, body } = await get('/v1/governance-actions');
    expect(status).toBe(200);
    expect(body.data).toEqual([]);
    expect((await get(`/v1/governance-actions/${ID}`)).status).toBe(404);
  });

  it.each([
    ['proposals', '/v1/governance-actions'],
    ['proposals', `/v1/governance-actions/${ID}`],
    ['anchors', '/v1/governance-actions'],
    ['anchors', `/v1/governance-actions/${ID}`],
    ['withdrawals', '/v1/governance-actions'],
    ['withdrawals', `/v1/governance-actions/${ID}`],
    ['tip', '/v1/governance-actions'],
    ['tip', `/v1/governance-actions/${ID}`],
  ])('answers 503 when %s cannot be read for %s', async (read, path) => {
    broken.add(read);
    const { status, headers, body } = await get(path);
    expect(status).toBe(503);
    expect(Number(headers.get('retry-after'))).toBeGreaterThan(0);
    expect(headers.get('cache-control')).toBe('no-store');
    expect(errorAnswer.parse(body)).toEqual(body);
  });

  it('keeps no failed read', async () => {
    broken.add('proposals');
    expect((await get('/v1/governance-actions')).status).toBe(503);
    broken.clear();
    expect((await get('/v1/governance-actions')).status).toBe(200);
  });

  it('answers 304 with the same ETag until the record changes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const path = `/v1/governance-actions/${ID}`;
    rows = [{ ...action, status: 'active', enacted_epoch: null }];
    const first = await get(path);
    const etag = first.headers.get('etag');
    const again = () => get(path, { 'If-None-Match': etag });
    const later = () => vi.advanceTimersByTime(24 * 60 * 60 * 1000);

    // A newer block says nothing new about the action.
    api.setUpdated('2026-12-28T10:01:00.000Z');
    later();
    const unchanged = await again();
    expect(unchanged.status).toBe(304);
    expect(unchanged.headers.get('etag')).toBe(etag);
    expect(unchanged.headers.get('cache-control')).toMatch(/^public, max-age=/);

    tallies.mockResolvedValue(
      new Map([[ID, { ...tally, tallies: [{ ...tally.tallies[0], yes: 5 }] }]]),
    );
    later();
    const changed = await again();
    expect(changed.status).toBe(200);
    expect(changed.headers.get('etag')).not.toBe(etag);
    expect(changed.body.data).toMatchObject({
      votes: { bodies: [{ yes: 5 }] },
    });
  });

  it('reads the source once for 100 identical requests at once', async () => {
    const answers = await Promise.all(
      // The order of the inputs does not make it another question.
      Array.from({ length: 100 }, (_, n) =>
        get(
          `/v1/governance-actions?${n % 2 ? 'page=1&pageSize=7' : 'pageSize=7'}`,
        ),
      ),
    );
    expect(new Set(answers.map(({ status }) => status))).toEqual(
      new Set([200]),
    );
    const lists = api.chain.readGatewayGovernance.mock.calls.filter(
      ([route, query]) => route === 'proposals' && query?.ids === undefined,
    );
    expect(lists).toHaveLength(1);
  });

  it('says how long is left of an answer it kept', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await get('/v1/governance-actions');
    vi.advanceTimersByTime(45_000);
    const { headers } = await get('/v1/governance-actions');
    expect(headers.get('cache-control')).toBe('public, max-age=15');
  });

  it.each([
    ['is open', { status: 'active', enacted_epoch: null }, {}],
    ['has votes that can still change', {}, { tallyState: 'open' }],
  ])('keeps an action for a minute when it %s', async (_, row, votes) => {
    rows = [{ ...action, ...row }];
    tallies.mockResolvedValue(new Map([[ID, { ...tally, ...votes }]]));
    const { headers } = await get(`/v1/governance-actions/${ID}`);
    expect(headers.get('cache-control')).toBe('public, max-age=60');
  });

  it.each(['utm_source', 'constructor'])(
    'answers ?%s, which it does not know, but shared caches must not keep it',
    async (name) => {
      const plain = await get('/v1/governance-actions');
      const { status, headers, body } = await get(
        `/v1/governance-actions?${name}=x`,
      );
      expect(status).toBe(200);
      expect(body).toEqual(plain.body);
      expect(headers.get('cache-control')).toMatch(/^private, max-age=/);
    },
  );

  it('says so when the gateway has no document for an action', async () => {
    broken.add('anchors 404');
    const { status, headers, body } = await get(`/v1/governance-actions/${ID}`);
    expect(status).toBe(200);
    expect(body.data).toMatchObject({
      title: null,
      document: {
        state: 'unavailable',
        url: action.anchor_url,
        abstract: null,
      },
    });
    // It may still be found.
    expect(headers.get('cache-control')).toBe('public, max-age=60');
  });

  it.each([
    ['at all', null],
    ['with the committee', 'committee_membership_unavailable'],
    ['with their thresholds', 'protocol_version_unavailable'],
  ])('answers 503 when the votes cannot be read %s', async (_, reason) => {
    const read = reason && {
      ...tally,
      tallies: [{ ...tally.tallies[0], availability: [reason] }],
    };
    tallies.mockResolvedValue(new Map([[ID, read]]));
    expect((await get(`/v1/governance-actions/${ID}`)).status).toBe(503);
  });

  it.each([
    ['page=0', 'page'],
    ['page=x', 'page'],
    ['pageSize=51', 'pageSize'],
    ['status=open', 'status'],
    ['type=treasury', 'type'],
    ['sort=random', 'sort'],
    ['q=a', 'q'],
    [`q=${'a'.repeat(129)}`, 'q'],
  ])('refuses ?%s and names the input', async (query, name) => {
    const { status, headers, body } = await get(
      `/v1/governance-actions?${query}`,
    );
    expect(status).toBe(400);
    expect(headers.get('cache-control')).toBe('no-store');
    expect(errorAnswer.parse(body)).toEqual(body);
    expect(body.issues).toEqual([
      expect.objectContaining({ location: 'query', path: name }),
    ]);
  });

  it('refuses an ID of another kind, and a path that cannot be read', async () => {
    for (const id of ['drep1abc', 'not-an-id', '%E0%A4%A']) {
      const { status, body } = await get(`/v1/governance-actions/${id}`);
      expect([id, status]).toEqual([id, 400]);
      expect(errorAnswer.parse(body)).toEqual(body);
    }
  });

  it.each([
    `/v1/governance-actions/${STAKE}`,
    `/v1/governance-actions?q=${STAKE}`,
    `/v1/governance-actions?q=${STAKE_HEX}`,
    `/v1/governance-actions?unknown=${STAKE.replace('stake', '%73take')}`,
    `/v1/governance-actions?q=${STAKE.replace('stake', '%73take')}&x=%`,
    `/v1/accounts/${STAKE}`,
  ])('refuses a stake address in %s', async (path) => {
    const { status, body } = await get(path);
    expect(status).toBe(400);
    expect(errorAnswer.parse(body)).toEqual(body);
  });

  it('drops a field that its schema does not name', async () => {
    const service = api.app.get(GovernanceActionsService);
    const page = await service.list(listGovernanceActions.query.parse({}));
    vi.spyOn(service, 'list').mockResolvedValue({
      ...page,
      secret: 'x',
      data: page.data.map((row) => ({ ...row, secret: 'x' })),
    } as never);
    const { body } = await get('/v1/governance-actions');
    expect(JSON.stringify(body)).not.toContain('secret');
    // The schema does it, even for a handler that returns too much.
    const example = getGovernanceAction.example.answer;
    expect(
      getGovernanceAction.output.parse({
        ...example,
        secret: 'x',
        data: { ...example.data, depositReturnAddress: STAKE },
      }),
    ).toEqual(example);
  });

  it('lists each voter once, page by page', async () => {
    const path = `/v1/governance-actions/${ID}/votes?pageSize=2`;
    const pages = [await get(`${path}&page=1`), await get(`${path}&page=2`)];
    const ids = pages.flatMap(({ body }) =>
      (body.data as { voterId: string }[]).map(({ voterId }) => voterId),
    );
    expect(ids).toEqual(voters.map(({ voter }) => voter));
    expect(pages[0].body).toMatchObject({
      page: { number: 1, size: 2, totalItems: 3, totalPages: 2 },
      freshness: FRESHNESS,
    });
    const past = await get(`${path}&page=3`);
    expect([past.status, past.body.data]).toEqual([200, []]);
  });

  it('gives a vote with its power, rationale and the vote it replaced', async () => {
    voters = [
      voter(1, {
        vote: 'abstain',
        anchor_url: 'https://example.org/why.jsonld',
        anchor_hash: 'f'.repeat(64),
        replaced: { vote: 'no', epoch: 91 },
      }),
      voter(2, { voting_power: null, name: null }),
    ];
    const { body } = await get(`/v1/governance-actions/${ID}/votes`);
    expect(body.data).toEqual([
      {
        voterId: 'drep1voter1',
        name: 'Voter 1',
        ticker: null,
        vote: 'abstain',
        votingPowerLovelace: '9007199254740993',
        voted: { epoch: 92, date: '2026-12-20T10:00:00.000Z' },
        txHash: 'e'.repeat(64),
        rationale: {
          url: 'https://example.org/why.jsonld',
          hash: 'f'.repeat(64),
        },
        replaced: { vote: 'no', epoch: 91 },
      },
      expect.objectContaining({
        name: null,
        votingPowerLovelace: null,
        rationale: null,
        replaced: null,
      }),
    ]);
  });

  it('filters by body and vote', async () => {
    voters.push(voter(4, { voter_role: 'spo', ticker: 'POOL' }));
    const path = `/v1/governance-actions/${ID}/votes`;
    const pools = await get(`${path}?body=spo`);
    expect(pools.body.data).toMatchObject([{ ticker: 'POOL' }]);
    const no = await get(`${path}?vote=no`);
    expect(no.body.data).toMatchObject([
      { voterId: 'drep1voter2', vote: 'no' },
    ]);
  });

  it('lists a committee member who did not vote, but no unreadable committee', async () => {
    const path = `/v1/governance-actions/${ID}/votes?body=committee`;
    expect((await get(path)).status).toBe(503);

    const list = vi.spyOn(api.app.get(ProposalVotesService), 'list');
    list.mockResolvedValue({
      committeeState: 'available',
      meta: { totalItems: 1, totalPages: 1 },
      items: [
        {
          voterId: 'cc_cold1member',
          name: null,
          ticker: null,
          vote: null,
          votingPowerLovelace: null,
          epoch: null,
          date: null,
          txHash: null,
          rationale: null,
          replacedVote: null,
        },
      ],
    } as never);
    expect((await get(path)).body.data).toEqual([
      expect.objectContaining({ vote: 'did-not-vote', voted: null }),
    ]);
  });

  it('answers 404 for the votes on an unknown action and 503 when they cannot be read', async () => {
    const path = `/v1/governance-actions/${ID}/votes`;
    broken.add(`proposals/${TX}`);
    expect((await get(path)).status).toBe(503);
    broken.clear();
    rows = [];
    expect((await get(path)).status).toBe(404);
  });
});
