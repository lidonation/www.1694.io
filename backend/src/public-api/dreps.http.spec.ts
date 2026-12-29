import { bech32 } from 'bech32';
import { blake2bHex } from 'blakejs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canonicalActionId } from 'src/governance/action-id';
import { clearUnverifiedDrepNames } from 'src/drep/unverified-drep-name';
import {
  directoryAnswer,
  drepId,
  drepRow,
  FRESHNESS,
  type PublicApi,
  servePublicApi,
  STAKE,
  STAKE_HEX,
  TIP_EPOCH,
  UPDATED,
} from '../../test/helpers/public-api';
import { errorAnswer } from './contract';

const ID = drepId('ab');
const LEGACY_ID = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from('ab'.repeat(28), 'hex')),
);
const document = {
  body: {
    givenName: 'Ada',
    objectives: { '@value': `Pay ${STAKE}` },
    motivations: 'Because',
    qualifications: null as string | null,
    email: 'private@example.org',
    paymentAddress: 'addr1private',
    image: { contentUrl: 'https://example.org/ada.png' },
  },
};
const metadata = (more: object = {}) => ({
  url: 'https://example.org/ada.jsonld',
  hash: 'd'.repeat(64),
  json_metadata: document as object | null,
  ...more,
});
const mismatch = metadata({
  url: 'https://example.org/changed.jsonld',
  json_metadata: null,
  error: { code: 'HASH_MISMATCH' },
});

const TX = 'c'.repeat(64);
const vote = (n: number, more: object = {}) => ({
  id: canonicalActionId(`${TX}#${n}`),
  tx_hash: TX,
  cert_index: n,
  vote: 'yes' as string | null,
  vote_tx_hash: 'e'.repeat(64),
  vote_time: '2026-12-20T10:00:00Z' as string | null,
  vote_epoch: 92 as number | null,
  anchor_url: 'https://example.org/why.jsonld' as string | null,
  anchor_hash: 'f'.repeat(64),
  governance_type: 'treasury_withdrawals',
  status: 'enacted',
  proposal_anchor_hash: null as string | null,
  ...more,
});

describe('DReps on /v1', () => {
  let api: PublicApi;
  let rows: ReturnType<typeof drepRow>[];
  let votes: ReturnType<typeof vote>[];
  let record: object;
  let hits: string[];
  const get = (path: string) => api.get(path);

  beforeEach(async () => {
    clearUnverifiedDrepNames();
    rows = [drepRow(ID, { metadata: metadata(), amount: '9007199254740993' })];
    votes = [
      vote(0),
      vote(1, {
        vote: null,
        vote_tx_hash: null,
        vote_time: null,
        vote_epoch: null,
        anchor_url: null,
        anchor_hash: null,
        status: 'unknown',
        governance_type: 'something_new',
      }),
      vote(2, { vote: 'no', anchor_url: null, anchor_hash: null }),
    ];
    record = {};
    hits = [];
    api = await servePublicApi({
      'drep-directory': (route, query) => directoryAnswer(rows)(route, query),
      search: () => ({
        data: hits.map((id) => ({
          type: 'drep',
          id,
          credential: 'key',
          status: 'active',
          title: null,
          metadata_status: 'missing',
        })),
        total: hits.length,
        metadata_coverage: 'indexed_only',
      }),
      'drep-voting-record': (_, { limit, offset }) => ({
        located_page: null,
        total_items: votes.length,
        totals: {
          yes: 1,
          no: 1,
          abstain: 0,
          didNotVote: 2,
          votes: 2,
          actions: 4,
        },
        registration_epoch: 60,
        rationale: { votes: 3, with_rationale: 2 },
        rows: votes.slice(Number(offset), Number(offset) + Number(limit)),
        ...record,
      }),
      proposals: (_, { ids }) =>
        votes
          .filter(({ cert_index }) =>
            String(ids).split(',').includes(`${TX}#${cert_index}`),
          )
          .map(({ tx_hash, cert_index, governance_type, status }) => ({
            id: canonicalActionId(`${tx_hash}#${cert_index}`),
            tx_hash,
            cert_index,
            governance_type,
            status,
            deposit: '1',
            return_address: STAKE,
            submitted_epoch: 90,
            submitted_at: UPDATED,
            expiration: 97,
            ratified_epoch: null,
            enacted_epoch: null,
            dropped_epoch: null,
            expired_epoch: null,
            anchor_url: 'https://example.org/action.jsonld',
            anchor_hash: 'd'.repeat(64),
          })),
      anchors: () => [
        {
          url: 'https://example.org/action.jsonld',
          json_metadata: { body: { title: `Pay ${STAKE_HEX}` } },
        },
      ],
    });
  });

  afterEach(() => api.close());

  it('lists each DRep once, page by page, most voting power first', async () => {
    rows = ['11', '22', '33', '44', '55'].map((byte, i) =>
      drepRow(drepId(byte), { amount: String([7, 9, 7, 7, 1][i]) }),
    );
    rows.push(
      drepRow(drepId('66'), {
        registered: false,
        active: false,
        retired: true,
      }),
    );
    const pages = await Promise.all(
      [1, 2, 3, 4].map((page) => get(`/v1/dreps?pageSize=2&page=${page}`)),
    );
    const ids = pages.flatMap(({ body }) =>
      (body.data as { id: string }[]).map(({ id }) => id),
    );
    const tied = [drepId('11'), drepId('33'), drepId('44')].sort();
    expect(ids).toEqual([drepId('22'), ...tied, drepId('55')]);
    expect(pages[0].body).toMatchObject({
      page: { number: 1, size: 2, totalItems: 5, totalPages: 3 },
      freshness: FRESHNESS,
    });
  });

  it('gives a summary with exact amounts, and only public fields', async () => {
    const { body } = await get('/v1/dreps?status=active');
    expect(body.data).toEqual([
      {
        id: ID,
        credential: 'key',
        name: 'Ada',
        nameVerified: true,
        profileState: 'verified',
        status: 'active',
        votingPowerLovelace: '9007199254740993',
        delegators: 12,
        actionsVotedOn: 3,
      },
    ]);
    expect((await get('/v1/dreps?status=inactive')).body.data).toEqual([]);
  });

  it('finds DReps by name, and does not hide one it cannot read', async () => {
    hits = [ID];
    const { body } = await get('/v1/dreps?q=ada');
    expect(body).toMatchObject({
      data: [{ id: ID, name: 'Ada', votingPowerLovelace: '9007199254740993' }],
      page: { totalItems: 1, totalPages: 1 },
    });
    rows = [];
    api.forget();
    expect((await get('/v1/dreps?q=ada')).status).toBe(503);
  });

  it('searches as the list of actions does: no words is no search', async () => {
    const all = await get('/v1/dreps');
    expect((await get('/v1/dreps?q=')).body).toEqual(all.body);
    const { status, body } = await get('/v1/dreps?q=a');
    expect(status).toBe(400);
    expect(body.issues).toEqual([
      expect.objectContaining({ location: 'query', path: 'q' }),
    ]);
  });

  it('gives one DRep by either form of its ID', async () => {
    const answers = [
      await get(`/v1/dreps/${ID}`),
      await get(`/v1/dreps/${LEGACY_ID}`),
    ];
    expect(answers[1].body).toEqual(answers[0].body);
    const { data } = answers[0].body;
    expect(data).toMatchObject({
      id: ID,
      profile: {
        documentUrl: 'https://example.org/ada.jsonld',
        documentHash: 'd'.repeat(64),
        objectives: 'Pay [stake address removed]',
        motivations: 'Because',
        qualifications: null,
        imageUrl: 'https://example.org/ada.png',
      },
      participation: {
        voted: 2,
        actions: 4,
        percent: 50,
        sinceEpoch: 60,
        reason: null,
      },
      rationales: {
        votes: 3,
        withRationale: 2,
        throughEpoch: 99,
        reason: null,
      },
    });
    expect(JSON.stringify(data)).not.toContain('private');
  });

  it('gives only the name of a changed document, and marks it', async () => {
    rows = [drepRow(ID, { metadata: mismatch })];
    api.documents.fetch.mockResolvedValue(
      Buffer.from(JSON.stringify(document)),
    );
    const marked = {
      name: 'Ada',
      nameVerified: false,
      profileState: 'unverified',
    };
    expect((await get('/v1/dreps')).body.data).toMatchObject([marked]);
    expect((await get(`/v1/dreps/${ID}`)).body.data).toMatchObject({
      ...marked,
      profile: {
        documentUrl: mismatch.url,
        objectives: null,
        motivations: null,
        imageUrl: null,
      },
    });
  });

  it.each([
    ['none', null],
    ['unavailable', metadata({ json_metadata: null })],
    ['unverified', mismatch],
    ['unverified', metadata({ json_metadata: { body: 'text' } })],
  ])('says %s when there is no name for that reason', async (state, value) => {
    rows = [drepRow(ID, { metadata: value })];
    expect((await get('/v1/dreps')).body.data).toMatchObject([
      { name: null, nameVerified: null, profileState: state },
    ]);
  });

  it('reads an IPFS document the gateway lacks when it matches its hash', async () => {
    const bytes = Buffer.from(JSON.stringify(document));
    rows = [
      drepRow(ID, {
        metadata: metadata({
          url: `ipfs://Qm${'a'.repeat(44)}`,
          hash: blake2bHex(bytes, undefined, 32),
          json_metadata: null,
        }),
      }),
    ];
    api.documents.fetch.mockResolvedValue(bytes);
    expect((await get('/v1/dreps')).body.data).toMatchObject([
      { name: 'Ada', nameVerified: true, profileState: 'verified' },
    ]);
  });

  it('leaves out a picture that is not a web address', async () => {
    rows = [
      drepRow(ID, {
        metadata: metadata({
          json_metadata: {
            body: { image: { contentUrl: 'data:image/png,x' } },
          },
        }),
      }),
    ];
    const { data } = (await get(`/v1/dreps/${ID}`)).body;
    expect(data).toMatchObject({ profile: { imageUrl: null } });
  });

  it.each([
    [{ history: 'unverified' }, 'history_unverified', null],
    [{ registration_epoch: null }, 'registration_unavailable', 3],
    [
      {
        totals: {
          yes: 0,
          no: 0,
          abstain: 0,
          didNotVote: 0,
          votes: 0,
          actions: 0,
        },
      },
      'no_closed_actions',
      3,
    ],
  ])(
    'gives null figures with a reason for %j',
    async (more, reason, counted) => {
      record = more;
      const { data } = (await get(`/v1/dreps/${ID}`)).body;
      expect(data).toMatchObject({
        participation: { voted: null, actions: null, percent: null, reason },
        rationales: { votes: counted },
      });
      const { totals } = (await get(`/v1/dreps/${ID}/votes`)).body;
      expect(totals).toEqual({
        yes: null,
        no: null,
        abstain: null,
        didNotVote: null,
        reason,
      });
    },
  );

  it('gives no percentage of no votes', async () => {
    record = { rationale: { votes: 0, with_rationale: 0 } };
    expect((await get(`/v1/dreps/${ID}`)).body.data).toMatchObject({
      rationales: { votes: 0, withRationale: 0, percent: null },
    });
  });

  it("lists a DRep's votes once each, with the actions it missed", async () => {
    const path = `/v1/dreps/${ID}/votes?pageSize=2`;
    const pages = [await get(`${path}&page=1`), await get(`${path}&page=2`)];
    expect(pages.flatMap(({ body }) => body.data as unknown[])).toEqual([
      {
        actionId: votes[0].id,
        title: 'Pay [stake address removed]',
        type: 'treasury-withdrawal',
        actionStatus: 'enacted',
        vote: 'yes',
        voted: { epoch: 92, date: '2026-12-20T10:00:00.000Z' },
        txHash: 'e'.repeat(64),
        rationale: {
          url: 'https://example.org/why.jsonld',
          hash: 'f'.repeat(64),
        },
      },
      expect.objectContaining({
        actionId: votes[1].id,
        type: null,
        actionStatus: 'pending',
        vote: 'did-not-vote',
        voted: null,
        txHash: null,
        rationale: null,
      }),
      expect.objectContaining({ actionId: votes[2].id, vote: 'no' }),
    ]);
    expect(pages[0].body).toMatchObject({
      page: { number: 1, size: 2, totalItems: 3, totalPages: 2 },
      totals: { yes: 1, no: 1, abstain: 0, didNotVote: 2, reason: null },
      freshness: { epoch: TIP_EPOCH, stale: false },
    });
  });

  it('passes the vote filters on to the gateway', async () => {
    await get(
      `/v1/dreps/${ID}/votes?vote=did-not-vote&type=info&actionStatus=voting`,
    );
    const [[, query]] = api.chain.getGatewayDrepVotingData.mock.calls;
    expect(Object.fromEntries(new URLSearchParams(query))).toMatchObject({
      vote: 'did_not_vote',
      action_type: 'info_action',
      status: 'voting_open',
    });
  });

  it.each(['', '/votes'])('answers 404 for an unknown DRep%s', async (end) => {
    const unregistered = drepId('77');
    rows.push(drepRow(unregistered, { registered: false, active: false }));
    const broken = `${ID.slice(0, -1)}${ID.endsWith('q') ? 'p' : 'q'}`;
    for (const id of [drepId('99'), unregistered, broken]) {
      const { status, headers, body } = await get(`/v1/dreps/${id}${end}`);
      expect([id, status]).toEqual([id, 404]);
      expect(headers.get('cache-control')).toBe('no-store');
      expect(errorAnswer.parse(body)).toEqual(body);
    }
  });

  it('still gives a retired DRep by its ID', async () => {
    rows = [drepRow(ID, { registered: false, active: false, retired: true })];
    expect((await get(`/v1/dreps/${ID}`)).body.data).toMatchObject({
      status: 'retired',
    });
  });

  it.each([
    ['drep-directory', '/v1/dreps'],
    ['drep-directory', `/v1/dreps/${ID}`],
    ['drep-voting-record', `/v1/dreps/${ID}`],
    ['drep-voting-record', `/v1/dreps/${ID}/votes`],
    ['anchors', `/v1/dreps/${ID}/votes`],
    ['tip', '/v1/dreps'],
    ['search', '/v1/dreps?q=ada'],
  ])('answers 503 when %s cannot be read for %s', async (read, path) => {
    api.broken.add(read);
    const { status, headers, body } = await get(path);
    expect(status).toBe(503);
    expect(Number(headers.get('retry-after'))).toBeGreaterThan(0);
    expect(errorAnswer.parse(body)).toEqual(body);
  });

  it.each([
    `/v1/dreps/${STAKE}`,
    `/v1/dreps/${STAKE_HEX}`,
    `/v1/dreps/${STAKE_HEX.toUpperCase()}/votes`,
    `/v1/dreps?q=${STAKE}`,
    '/v1/dreps/drep_always_abstain',
    '/v1/dreps/not-an-id',
    '/v1/dreps?q=a',
    '/v1/dreps?pageSize=51',
    `/v1/dreps/${ID}/votes?vote=maybe`,
  ])('refuses %s', async (path) => {
    const { status, body } = await get(path);
    expect(status).toBe(400);
    expect(errorAnswer.parse(body)).toEqual(body);
  });
});
