import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { blake2bHex } from 'blakejs';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { GatewayActions } from '../governance/gateway-actions';
import { ActionSurveysService } from './action-surveys.service';
import { GatewaySurveys } from './gateway-surveys';
import { SurveysReadController } from './surveys-read.controller';
import { SurveyRecordsController } from './survey-records.controller';
import { SurveysReadService } from './surveys-read.service';

const tx = 'a'.repeat(64);
const owner = 'b'.repeat(56);
const other = 'c'.repeat(56);
const url = `/surveys/${tx}/0`;
const envelope = (data: unknown, next_cursor: string | null = null) => ({
  data,
  next_cursor,
  epoch: 5,
  slot: 500,
  freshness: 'current',
});
const definition = {
  tx_hash: tx,
  survey_index: 0,
  slot: 400,
  epoch: 4,
  spec_version: 5,
  title: '<title>',
  description: '**literal**',
  owner: { kind: 0, hash: owner },
  owner_proven: true,
  end_epoch: 7,
  eligible_roles: [0],
  submission_mode: 0,
  content_anchor: null,
  linked_actions: [],
  valid: true,
  status: 'open',
  cancellation: null,
  final: false,
  payload_cbor: 'deadbeef',
  questions: [
    {
      question_index: 0,
      type_tag: 1,
      prompt: '<prompt>',
      required: false,
      options: ['A', 'B'],
      option_count: 2,
      spec: { tag: 1, optionCount: 2 },
    },
  ],
};
const readGatewayGovernance =
  vi.fn<(route: string, query?: unknown) => Promise<unknown> | unknown>();
const getEpoch = vi.fn();
const byIds = vi.fn();
const anchor = vi.fn();
const fetch = vi.fn();
const query = vi.fn<(sql: string, params: unknown[]) => Promise<unknown>>();
const roles = vi.fn<() => Promise<{ role: string; credential: string }[]>>();
let app: INestApplication;
const api = () => request(app.getHttpServer() as Parameters<typeof request>[0]);

beforeEach(async () => {
  vi.resetAllMocks();
  getEpoch.mockResolvedValue({ epoch: 5, start_time: 1000, end_time: 2000 });
  query.mockResolvedValue([]);
  const module = await Test.createTestingModule({
    controllers: [SurveysReadController, SurveyRecordsController],
    providers: [
      {
        provide: GatewaySurveys,
        inject: [BlockfrostService, MetadataFetcher],
        useFactory: (chain: BlockfrostService, fetcher: MetadataFetcher) =>
          new GatewaySurveys(chain, fetcher),
      },
      SurveysReadService,
      {
        provide: ActionSurveysService,
        useValue: { source: () => ({ owner }) },
      },
      {
        provide: BlockfrostService,
        useValue: { readGatewayGovernance, getEpoch },
      },
      { provide: MetadataFetcher, useValue: { fetch } },
      { provide: GatewayActions, useValue: { byIds, anchor } },
      { provide: DataSource, useValue: { query } },
      { provide: GovernanceSessionService, useValue: { roles } },
    ],
  }).compile();
  app = module.createNestApplication({ logger: false });
  await app.init();
});
afterEach(async () => {
  vi.useRealTimers();
  await app?.close();
});

test('serves redacted response records and a downloadable CSV from public HTTP routes', async () => {
  const row = {
    tx_hash: tx,
    slot: 480,
    tx_index: 0,
    epoch: 5,
    response_index: 0,
    counted: false,
    role: 3,
    credential: { kind: 0, hash: other },
    is_latest: false,
    phase: 'provisional',
    exclusion_reason: 'unsupported_version',
    answers: [{ question: 0, tag: 1, option: 1 }],
  };
  readGatewayGovernance.mockImplementation((route) => {
    if (route.endsWith('/responses')) return envelope([row]);
    if (route.endsWith('/tally'))
      return envelope({
        phase: 'provisional',
        answers_received: 1,
        answers_counted: 0,
        replaced: 0,
        exclusion_counts: { unsupported_version: 1 },
        roles: [],
      });
    return envelope(definition);
  });
  const response = await api().get(`${url}/response-records`).expect(200);
  expect(response.body).toMatchObject({
    data: [],
    unreadable: [
      { reason: 'unsupported_version', reason_text: 'Unsupported version' },
    ],
    reasons: [{ reason: 'unsupported_version', count: 1 }],
  });
  expect(response.text).not.toContain(other);
  const csv = await api()
    .get(`${url}/responses.csv`)
    .expect(200)
    .expect('Content-Type', /^text\/csv/)
    .expect('Content-Disposition', /responses-\d{4}-\d{2}-\d{2}\.csv/);
  expect(csv.text).toContain('unsupported_version,Unsupported version');
  expect(csv.text).not.toContain(other);
  expect(csv.text.trim().split('\r\n')).toHaveLength(2);
  await api()
    .get(`${url}/tally.csv`)
    .expect(200)
    .expect('Content-Disposition', /tally-\d{4}-\d{2}-\d{2}\.csv/);
  await api().get(`${url}/tally.csv?count=unknown`).expect(400);
});

test('passes all list filters and repeated owners in one page', async () => {
  readGatewayGovernance.mockResolvedValue(envelope([definition], 'next'));
  const res = await api()
    .get(
      `/surveys?owner=${owner}&owner=${other}&status=open&role=0&q=Cardano&order=answers&valid=true&final=false&action=${tx}&after=prev`,
    )
    .expect(200)
    .expect('Cache-Control', 'no-store');
  expect(readGatewayGovernance).toHaveBeenCalledExactlyOnceWith('surveys', {
    owner: [owner, other],
    status: 'open',
    role: '0',
    q: 'Cardano',
    order: 'answers',
    valid: 'true',
    final: 'false',
    action: expect.stringMatching(/^gov_action1/) as unknown,
    after: 'prev',
    limit: 100,
  });
  expect(res.body).toMatchObject({
    next_cursor: 'next',
    data: [{ source: 'voting-center' }],
  });
});

test('does not attribute unproven surveys to the platform or a named owner', async () => {
  const row = { ...definition, owner_proven: false, valid: false };
  readGatewayGovernance
    .mockResolvedValueOnce(envelope([row]))
    .mockResolvedValueOnce(envelope(row));
  expect((await api().get('/surveys').expect(200)).body).toMatchObject({
    data: [{ source: 'cip179' }],
  });
  expect((await api().get(url).expect(200)).body).toMatchObject({
    data: { source: 'cip179', owner_name: null },
  });
  expect(query).not.toHaveBeenCalled();
});

test('retains the gateway reveal fields on sealed lists and details', async () => {
  const fields = {
    drand_chain_hash: tx,
    drand_round: 123,
    padding_size: 256,
    reveal_status: 'waiting',
  };
  const row = {
    ...definition,
    ...fields,
    submission_mode: 1,
    status: 'sealed',
  };
  readGatewayGovernance
    .mockResolvedValueOnce(envelope([row]))
    .mockResolvedValueOnce(envelope(row));
  expect((await api().get('/surveys').expect(200)).body).toMatchObject({
    data: [fields],
  });
  expect((await api().get(url).expect(200)).body).toMatchObject({
    data: fields,
  });
});

test('rejects an empty raw definition for an unsupported version', async () => {
  readGatewayGovernance.mockResolvedValue(
    envelope({ ...definition, spec_version: 6, payload_cbor: '' }),
  );
  await api().get(url).expect(503);
});

test('returns detail fields, estimated epoch end and platform name as plain JSON', async () => {
  readGatewayGovernance.mockResolvedValue(envelope(definition));
  const res = await api()
    .get(url)
    .expect(200)
    .expect('Cache-Control', 'no-store');
  expect(res.body).toMatchObject({
    data: {
      ...definition,
      source: 'voting-center',
      owner_name: '1694.io Voting Center',
      closes_at: 4000,
    },
  });
  expect(getEpoch).toHaveBeenCalledExactlyOnceWith('latest');
  expect(query).not.toHaveBeenCalled();
});

test.each([5, 99])(
  'serves the survey without a close estimate when the epoch read fails (end %i)',
  async (end_epoch) => {
    readGatewayGovernance.mockResolvedValue(
      envelope({ ...definition, end_epoch }),
    );
    getEpoch.mockRejectedValue(new Error('down'));
    const res = await api().get(url).expect(200);
    expect(res.body).toMatchObject({ data: { closes_at: null } });
  },
);

test('keeps the close estimate from a shared epoch read when a later one would fail', async () => {
  readGatewayGovernance.mockResolvedValue(envelope(definition));
  await api().get(url).expect(200);
  getEpoch.mockRejectedValue(new Error('down'));
  const res = await api().get(url).expect(200);
  expect(res.body).toMatchObject({ data: { closes_at: 4000 } });
  expect(getEpoch).toHaveBeenCalledExactlyOnceWith('latest');
});

test('returns a known local owner name and a historical epoch end', async () => {
  readGatewayGovernance.mockImplementation((route: string) => {
    if (route.startsWith('dreps/'))
      throw new GatewayGovernanceUnavailable(route, 404);
    return envelope({
      ...definition,
      owner: { kind: 0, hash: other },
      end_epoch: 4,
    });
  });
  query.mockResolvedValue([{ name: 'Named stake pool' }]);
  const res = await api().get(url).expect(200);
  expect(res.body).toMatchObject({
    data: { source: 'cip179', owner_name: 'Named stake pool', closes_at: 2000 },
  });
  expect(query.mock.calls[0][1][0]).toMatch(/^pool1/);
  expect(getEpoch).toHaveBeenCalledExactlyOnceWith(4);
});

test('shows the raw unsupported payload and never asks for a future-version tally', async () => {
  readGatewayGovernance.mockResolvedValue(
    envelope({ ...definition, spec_version: 6, future_field: 'retained' }),
  );
  const res = await api().get(url).expect(200);
  expect(res.body).toMatchObject({
    data: {
      status: 'unsupported',
      questions: [],
      raw_payload: { payload_cbor: 'deadbeef' },
    },
  });
  expect(res.text).not.toContain('future_field');
  const result = await api().get(`${url}/tally`).expect(200);
  expect(result.body).toMatchObject({ status: 'unsupported', data: null });
  expect(readGatewayGovernance.mock.calls.map(([route]) => route)).toEqual([
    `surveys/${tx}/0`,
    `surveys/${tx}/0`,
  ]);
});

test('returns exactly one response page and preserves the decision and all seven answer shapes', async () => {
  const row = {
    slot: 400,
    tx_index: 0,
    response_index: 0,
    tx_hash: tx,
    role: 0,
    counted: true,
    credential: { kind: 0, hash: owner },
    exclusion_reason: null,
    is_latest: true,
    phase: 'provisional',
    proof: 'signer',
    sealed_answers: null,
    rationale: { url: 'https://example.test/why', hash: tx },
    vote_actions: [],
    answers: [
      { tag: 0, question: 0, value: { arbitrary: 'text' } },
      { tag: 1, question: 1, option: 2 },
      { tag: 2, question: 2, options: [] },
      { tag: 3, question: 3, ranking: [1, 0] },
      { tag: 4, question: 4, value: '-9007199254740993' },
      { tag: 5, question: 5, points: [[0, 10]] },
      { tag: 6, question: 6, ratings: [[2, -1]] },
    ],
  };
  readGatewayGovernance.mockResolvedValue(
    envelope(
      Array.from({ length: 100 }, () => row),
      'new',
    ),
  );
  const res = await api()
    .get(`${url}/responses?after=old&counted=true&latest=true&role=0`)
    .expect(200)
    .expect('Cache-Control', 'no-store');
  const body = res.body as { data: unknown[]; next_cursor: string };
  expect(body.data).toHaveLength(100);
  expect(body.data[0]).toEqual(row);
  expect(body.next_cursor).toBe('new');
  expect(readGatewayGovernance).toHaveBeenCalledExactlyOnceWith(
    `surveys/${tx}/0/responses`,
    { after: 'old', counted: 'true', latest: 'true', role: '0', limit: 100 },
  );
});

test('reads the gateway tally at its own snapshot and pages cancellations and unreadable payloads', async () => {
  const position = { tx_hash: tx, tx_index: 0, slot: 400, epoch: 5 };
  const tally = {
    phase: 'sealed',
    answers_received: 2,
    answers_counted: 0,
    replaced: 0,
    exclusion_counts: { sealed_not_revealed: 2 },
    roles: [
      { role: 0, answered: 0, sealed_answers_received: 2, questions: [] },
    ],
  };
  const cancelled = {
    ...position,
    cancel_index: 1,
    spec_version: 5,
    survey: { tx_hash: tx, index: 0 },
    owner_proven: true,
    valid: true,
    invalid_reason: null,
  };
  const unreadable = {
    ...position,
    payload_tag: null,
    status: 'malformed',
    reason: 'malformed',
    cbor: 'dead',
  };
  readGatewayGovernance.mockImplementation((route: string) => {
    if (route.endsWith('/tally')) return { ...envelope(tally), slot: 501 };
    if (route.endsWith('/cancellations')) return envelope([cancelled], 'next');
    if (route.endsWith('/malformed')) return envelope([unreadable]);
    return envelope(definition);
  });
  expect((await api().get(`${url}/tally`).expect(200)).body).toMatchObject({
    data: tally,
    slot: 501,
  });
  expect(
    (await api().get(`${url}/cancellations`).expect(200)).body,
  ).toMatchObject({ data: [cancelled], next_cursor: 'next' });
  expect(
    (await api().get('/surveys/unreadable').expect(200)).body,
  ).toMatchObject({ data: [unreadable], next_cursor: null });
  expect(readGatewayGovernance).toHaveBeenCalledWith('surveys/cancellations', {
    survey_tx_hash: tx,
    survey_index: 0,
    limit: 100,
  });
});

test.each([
  ['stake', 4, true, '9007199254740993'],
  ['sqrt', 7, false, '94906265'],
] as const)(
  'adds %s weighting without replacing counts',
  async (mode, epoch, live, weight) => {
    const question = {
      question_index: 0,
      type_tag: 1,
      answered: 2,
      abstain: 0,
      figures: { options: [1, 1] },
    };
    const tally = {
      phase: live ? 'provisional' : 'final',
      answers_received: 2,
      answers_counted: 2,
      replaced: 0,
      exclusion_counts: {},
      roles: [
        {
          role: 3,
          answered: 2,
          sealed_answers_received: 0,
          questions: [question],
        },
        { role: 2, answered: 0, sealed_answers_received: 0, questions: [] },
        { role: 4, answered: 0, sealed_answers_received: 0, questions: [] },
      ],
    };
    const tip = (data: unknown, cursor: string | null = null) => ({
      ...envelope(data, cursor),
      epoch: live ? 5 : 8,
    });
    const row = {
      slot: 400,
      tx_index: 0,
      response_index: 0,
      role: 3,
      counted: true,
      is_latest: true,
    };
    readGatewayGovernance.mockImplementation((route, params) => {
      if (route.endsWith('/tally')) return tip(tally);
      if (route.endsWith('/responses')) {
        if ((params as { after?: string }).after === 'next')
          return tip([
            {
              ...row,
              slot: 401,
              credential: { kind: 1, hash: other },
              answers: [{ tag: 1, question: 0, option: 1 }],
            },
          ]);
        return tip(
          [
            {
              ...row,
              credential: { kind: 0, hash: owner },
              answers: [{ tag: 1, question: 0, option: 0 }],
            },
          ],
          'next',
        );
      }
      if (route === `stake-snapshot/${live ? 'latest' : epoch}`)
        return tip({
          epoch,
          credentials: [
            {
              credential: owner,
              lovelace: '9007199254740993',
              has_snapshot_row: true,
            },
            {
              credential: `script:${other}`,
              lovelace: '0',
              has_snapshot_row: false,
            },
          ],
        });
      return tip({
        ...definition,
        eligible_roles: [2, 3, 4],
        status: live ? 'open' : 'closed',
        final: !live,
      });
    });
    const result = await api()
      .get(`${url}/tally?count=${mode}`)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(result.body).toMatchObject({
      data: {
        answers_counted: 2,
        roles: [
          {
            role: 3,
            weighted: true,
            // Stakeholders have no whole-population total to compare with.
            stake: {
              epoch,
              responded_lovelace: '9007199254740993',
              active_lovelace: null,
              eligible: null,
            },
            questions: [
              {
                ...question,
                weighting: {
                  measure: mode,
                  epoch,
                  live,
                  shares: [
                    {
                      option: 0,
                      share: { numerator: weight, denominator: weight },
                    },
                    {
                      option: 1,
                      share: { numerator: '0', denominator: weight },
                    },
                  ],
                },
              },
            ],
          },
          { role: 2, weighted: false },
          { role: 4, weighted: false },
        ],
      },
    });
    const snapshotRoute = `stake-snapshot/${live ? 'latest' : epoch}`;
    expect(readGatewayGovernance).toHaveBeenCalledWith(snapshotRoute, {
      credential: [owner, `script:${other}`],
      limit: 100,
    });
    const healthy = readGatewayGovernance.getMockImplementation();
    for (const mismatch of ['slot', 'option', 'duplicate']) {
      readGatewayGovernance.mockImplementation((route, params) => {
        if (!route.endsWith('/responses')) return healthy?.(route, params);
        const answer = {
          tag: 1,
          question: 0,
          option: mismatch === 'option' ? 2 : 0,
        };
        return {
          ...tip(
            [0, 1].map((kind) => ({
              ...row,
              credential: { kind, hash: kind ? other : owner },
              answers:
                mismatch === 'duplicate'
                  ? kind
                    ? []
                    : [answer, answer]
                  : [answer],
            })),
          ),
          slot: mismatch === 'slot' ? 501 : 500,
        };
      });
      await api().get(`${url}/tally?count=${mode}`).expect(503);
    }
    readGatewayGovernance.mockImplementation((route, params) => {
      if (route === snapshotRoute)
        throw new GatewayGovernanceUnavailable(route, 503);
      return healthy?.(route, params);
    });
    await api().get(`${url}/tally?count=${mode}`).expect(503);
    const countsOnly = await api().get(`${url}/tally`).expect(200);
    expect(countsOnly.body).toEqual(tip(tally));
  },
);

test('rejects invalid and repeated weighting modes before reading the gateway', async () => {
  await api().get(`${url}/tally?count=linear`).expect(400);
  await api().get(`${url}/tally?count=stake&count=sqrt`).expect(400);
  expect(readGatewayGovernance).not.toHaveBeenCalled();
});

test('returns only verified presentation bytes; retries failures and caches successes', async () => {
  const document = { title: '<literal>' };
  const bytes = Buffer.from(JSON.stringify(document));
  const anchor = {
    url: 'https://example.test/document',
    hash: blake2bHex(bytes, undefined, 32),
  };
  readGatewayGovernance.mockResolvedValue(
    envelope({ ...definition, content_anchor: anchor }),
  );
  fetch
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Buffer.from('different'))
    .mockResolvedValueOnce(bytes);
  vi.useFakeTimers({ toFake: ['Date'] });
  for (const [status, value] of [
    ['unavailable', null],
    ['mismatch', null],
    ['verified', document],
  ]) {
    for (let i = 0; i < 2; i++) {
      const res = await api()
        .get(`${url}/presentation`)
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect(res.body).toEqual({ status, document: value });
    }
    vi.setSystemTime(Date.now() + 5001);
  }
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('rejects invalid input and malformed pages; returns 404 for a missing survey and a safe 503 for downtime', async () => {
  await api().get('/surveys?role=5').expect(400);
  await api().get(`${url}/responses?limit=999`).expect(400);
  await api().get(`/surveys/${tx}/65536`).expect(400);
  expect(readGatewayGovernance).not.toHaveBeenCalled();
  readGatewayGovernance.mockRejectedValueOnce(
    new GatewayGovernanceUnavailable(`surveys/${tx}/0`, 404),
  );
  await api().get(url).expect(404);
  readGatewayGovernance.mockRejectedValueOnce(
    new GatewayGovernanceUnavailable('surveys', 503, 'private_test_marker'),
  );
  const res = await api().get('/surveys').expect(503);
  expect(res.body).toMatchObject({
    message: 'CIP-179 surveys are unavailable',
  });
  expect(res.text).not.toContain('private_test_marker');
  readGatewayGovernance.mockResolvedValueOnce(
    envelope(Array.from({ length: 101 }, () => definition)),
  );
  await api().get('/surveys').expect(503);
  readGatewayGovernance.mockResolvedValueOnce({
    data: [],
    slot: 1,
    epoch: 0,
    freshness: 'current',
  });
  await api().get('/surveys').expect(503);
});

test('estimates every row close from one epoch read, and lists without it when that read fails', async () => {
  const later = { ...definition, survey_index: 1, end_epoch: 3 };
  const unset = { ...definition, survey_index: 2, end_epoch: null };
  readGatewayGovernance.mockResolvedValue(envelope([definition, later, unset]));
  const res = await api().get('/surveys').expect(200);
  // Epoch 5 runs 1000–2000: epoch 7 ends at 4000, epoch 3 ended at 1000.
  expect(
    (res.body as { data: { closes_at: unknown }[] }).data.map(
      (row) => row.closes_at,
    ),
  ).toEqual([4000, 0, null]);
  expect(getEpoch).toHaveBeenCalledExactlyOnceWith('latest');
  // A second list within the minute reuses the epoch read.
  await api().get('/surveys').expect(200);
  expect(getEpoch).toHaveBeenCalledOnce();
  vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ['Date'] });
  getEpoch.mockRejectedValue(new Error('down'));
  expect((await api().get('/surveys').expect(200)).body).toMatchObject({
    data: [{ closes_at: null }, { closes_at: null }, { closes_at: null }],
  });
  // A failed read is not kept: the next list asks again.
  getEpoch.mockResolvedValue({ epoch: 5, start_time: 1000, end_time: 2000 });
  expect((await api().get('/surveys').expect(200)).body).toMatchObject({
    data: [{ closes_at: 4000 }, { closes_at: 0 }, { closes_at: null }],
  });
  expect(getEpoch).toHaveBeenCalledTimes(3);
});

test('the Voting Center source reads only the platform key and never another owner', async () => {
  readGatewayGovernance.mockResolvedValue(envelope([definition]));
  await api().get('/surveys?source=voting-center').expect(200);
  expect(readGatewayGovernance).toHaveBeenCalledExactlyOnceWith(
    'surveys',
    expect.objectContaining({ owner: [owner] }) as unknown,
  );
  readGatewayGovernance.mockClear();
  expect(
    (
      await api()
        .get(`/surveys?source=voting-center&owner=${other}`)
        .expect(200)
    ).body,
  ).toMatchObject({ data: [], next_cursor: null });
  expect(readGatewayGovernance).not.toHaveBeenCalled();
  await api().get('/surveys?source=govtool').expect(400);
});

test('Created by me sends every verified role key, and reads nothing without one', async () => {
  const drepKey = 'd'.repeat(56);
  const stakeKey = 'e'.repeat(56);
  const drep = C.DRep.new_key_hash(C.Ed25519KeyHash.from_hex(drepKey));
  const stake = C.RewardAddress.new(
    0,
    C.Credential.from_keyhash(C.Ed25519KeyHash.from_hex(stakeKey)),
  )
    .to_address()
    .to_bech32();
  roles.mockResolvedValue([
    { role: 'drep', credential: drep.to_bech32(false) },
    { role: 'stakeholder', credential: stake },
    { role: 'delegator', credential: stake },
  ]);
  readGatewayGovernance.mockResolvedValue(envelope([definition]));
  // A forged owner in the query never widens the session's keys.
  await api().get(`/surveys?mine=true&owner=${other}`).expect(200);
  expect(readGatewayGovernance).toHaveBeenCalledExactlyOnceWith(
    'surveys',
    expect.objectContaining({ owner: [drepKey, stakeKey] }) as unknown,
  );
  readGatewayGovernance.mockClear();
  roles.mockResolvedValue([]);
  expect(
    (await api().get('/surveys?mine=true').expect(200)).body,
  ).toMatchObject({ data: [], next_cursor: null });
  expect(readGatewayGovernance).not.toHaveBeenCalled();
  await api().get('/surveys?mine=false').expect(400);
});

test('action-filtered surveys retain the gateway link failure reason', async () => {
  const link = {
    tx_hash: tx,
    index: 0,
    valid: false,
    invalid_reason: 'end_epoch_mismatch',
  };
  readGatewayGovernance.mockResolvedValue(
    envelope([{ ...definition, linked_actions: [link] }]),
  );
  const response = await api().get(`/surveys?action=${tx}`).expect(200);
  expect(response.body).toMatchObject({ data: [{ linked_actions: [link] }] });
});

test('linked to an action reads every page and keeps only validly linked surveys', async () => {
  const link = (valid: boolean) => [{ tx_hash: tx, index: 0, valid }];
  readGatewayGovernance
    .mockResolvedValueOnce(
      envelope(
        [
          { ...definition, linked_actions: link(true) },
          { ...definition, survey_index: 1, linked_actions: link(false) },
        ],
        'p2',
      ),
    )
    .mockResolvedValueOnce(
      envelope([{ ...definition, survey_index: 2, linked_actions: [] }]),
    );
  const res = await api().get('/surveys?linked=true&status=open').expect(200);
  expect(res.body).toMatchObject({
    data: [{ survey_index: 0 }],
    next_cursor: null,
    freshness: 'current',
  });
  expect((res.body as { data: unknown[] }).data).toHaveLength(1);
  expect(readGatewayGovernance).toHaveBeenLastCalledWith('surveys', {
    status: 'open',
    order: 'closing',
    limit: 100,
    after: 'p2',
  });
  await api().get('/surveys?linked=true&after=p2').expect(400);
  readGatewayGovernance.mockReset();
  let page = 0;
  readGatewayGovernance.mockImplementation(() =>
    envelope([definition], `p${++page}`),
  );
  await api().get('/surveys?linked=true').expect(503);
  expect(readGatewayGovernance).toHaveBeenCalledTimes(10);
});

test('titles Voting Center surveys by the action their document names, in lists and detail', async () => {
  const action = `${'d'.repeat(64)}#0`;
  const bytes = Buffer.from(
    JSON.stringify({
      title: `Voting Center signal for ${action}`,
      governanceActionId: action,
    }),
  );
  const row = {
    ...definition,
    title: '',
    content_anchor: {
      url: 'https://example.test/platform',
      hash: blake2bHex(bytes, undefined, 32),
    },
  };
  readGatewayGovernance.mockImplementation((route) =>
    envelope(route === 'surveys' ? [row] : row),
  );
  fetch.mockResolvedValue(bytes);
  const expectTitle = async (name: string, actionTitle?: string) => {
    const named = {
      title: `Stakeholders view on gov action [${name}]`,
      action_ref: action,
    };
    const list = await api().get('/surveys').expect(200);
    expect(list.body).toMatchObject({ data: [named] });
    const detail = await api().get(url).expect(200);
    expect(detail.body).toMatchObject({ data: named });
    // The ID stands in for the name in the title only, never as the name itself.
    for (const row of [list.body.data[0], detail.body.data])
      expect(row.action_title).toBe(actionTitle);
  };

  byIds.mockRejectedValue(new GatewayGovernanceUnavailable('proposals', 503));
  await expectTitle(action);

  byIds.mockResolvedValue(
    new Map([
      [action, { tx_hash: 'd'.repeat(64), cert_index: 0, submitted_at: null }],
    ]),
  );
  anchor.mockResolvedValue({
    state: 'match',
    document: { body: { title: ' Fund the treasury ' } },
  });
  await expectTitle('Fund the treasury', 'Fund the treasury');
  expect(byIds).toHaveBeenCalledTimes(3);
});

test('naming a long list leaves document slots for a survey being opened', async () => {
  const rows = Array.from({ length: 12 }, (_, survey_index) => ({
    ...definition,
    survey_index,
    title: '',
    content_anchor: {
      url: `https://example.test/${survey_index}`,
      hash: survey_index.toString(16).padStart(64, '0'),
    },
  }));
  const bytes = Buffer.from(JSON.stringify({ title: 'Opened' }));
  const opened = {
    ...definition,
    content_anchor: {
      url: 'https://example.test/opened',
      hash: blake2bHex(bytes, undefined, 32),
    },
  };
  readGatewayGovernance.mockImplementation((route) =>
    envelope(route === 'surveys' ? rows : opened),
  );
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fetch.mockImplementation(async (target: string) => {
    if (target.endsWith('/opened')) return bytes;
    await held;
    throw new Error('offline');
  });
  const list = api()
    .get('/surveys')
    .expect(200)
    .then((res) => res);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  const document = await api().get(`${url}/presentation`).expect(200);
  expect(document.body).toMatchObject({ status: 'verified' });
  release();
  const { body } = (await list) as { body: { data: { title: string }[] } };
  expect(body.data.map(({ title }) => title)).toEqual(rows.map(() => ''));
});
