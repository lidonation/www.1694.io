import { runtimeFixture } from '../src/runtime-config/runtime-config.fixture';
import 'reflect-metadata';
import { bech32 } from 'bech32';
import {
  vi,
  afterEach,
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
import type {
  ActivityPage,
  ActivityTreasuryEvent,
} from '../src/activity/activity.types';
import type {
  TreasuryActivity,
  TreasuryActivityReader,
} from '../src/activity/treasury-activity';
import type {
  EarlyTreasuryActivity,
  EarlyTreasuryActivityReader,
} from '../src/activity/early-treasury-activity';
import type { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { timelineVoteReferenceSql } from '../src/governance/timeline.queries';
import {
  fakeActivity,
  seededDelegations,
  seededDrepNames,
  seededDrepVotes,
  FAKE_GATEWAY_SQL,
  seededActionId,
  seededGateway,
} from './gateway-actions.fake';
import { ActivityService } from '../src/activity/activity.service';
import type { GatewayTreasuryDonations } from '../src/analytics/gateway-treasury-donations';
import { ActivityController } from '../src/activity/activity.controller';
import {
  activityPageSchema,
  activityQuerySchema,
  activityScope,
} from '../src/activity/activity.schemas';
import {
  encodeActivityCursor,
  decodeActivityCursor,
} from '../src/activity/activity.cursor';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BudgetBallotActivityReader } from '../src/actions-proposals/budget-ballot-activity';
import { createValidationTestApp } from './helpers/validation-test-app';
import { gatewayAtEpoch, useGatewayNetwork } from './helpers/gateway-tip';

/** Run against a disposable database. All fixture tables are connection-local TEMP tables. */
describe('site-wide activity over PostgreSQL and HTTP', () => {
  let source: DataSource;
  let service: ActivityService;
  let app: INestApplication;
  const q = (input: Record<string, unknown> = {}) =>
    activityQuerySchema.parse(input);
  /** Every page read here must also satisfy the exported response schema. */
  const checked = async (page: Promise<ActivityPage>) => {
    const value = await page;
    activityPageSchema.parse(value);
    return value;
  };
  const feed = (input: Record<string, unknown> = {}) =>
    checked(service.getActivity(q(input)));
  const head = (cursor: string, input: Record<string, unknown> = {}) =>
    checked(service.getActivity(q({ ...input, cursor }), true));
  /** The feed id of the seeded vote row `n`: its fake transaction and certificate. */
  const ACTION = seededActionId('action1');
  const voteId = (n: number) => `vote:${String(n).padStart(64, '0')}:0`;
  const ids = (items: { kind: string; id: string }[]) =>
    items.map((i) => `${i.kind}:${i.id}`);
  /** Feed SQL only. */
  const feedCalls = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.filter(
      ([sql]) =>
        !(
          typeof sql === 'string' &&
          (sql.startsWith(FAKE_GATEWAY_SQL) ||
            sql.startsWith('/* activity epoch summaries */') ||
            sql.startsWith('/* activity figures */'))
        ),
    ) as [string, unknown[]][];
  const makeService = () =>
    new ActivityService(
      runtimeFixture(new ConfigService()),
      source,
      new ConfigService(),
      gatewayAtEpoch(650) as unknown as BlockfrostService,
      fakeActivity(seededDrepVotes(source), seededDelegations(source)),
      seededGateway(source),
      seededDrepNames(source),
    );
  beforeAll(async () => {
    if (!process.env.ACTIVITY_TEST_DATABASE_URL)
      throw new Error(
        'Set ACTIVITY_TEST_DATABASE_URL to an isolated PostgreSQL database',
      );
    source = new DataSource({
      type: 'postgres',
      url: process.env.ACTIVITY_TEST_DATABASE_URL,
      extra: { max: 1 },
    });
    await source.initialize();
    await source.query(`
      CREATE TEMP TABLE sync_state (key text,updated_at timestamptz,last_processed_id bigint);
      CREATE TEMP TABLE dreps (drep_id text PRIMARY KEY,hex text,metadata jsonb);
      CREATE TEMP TABLE proposals (id text PRIMARY KEY,tx_hash text,governance_type text,expiration_epoch int,ratified_epoch int,enacted_epoch int,dropped_epoch int,expired_epoch int);
      CREATE TEMP TABLE proposal_metadata (proposal_id text,hash text,json_metadata jsonb);
      CREATE TEMP TABLE proposal_votes (id bigint,proposal_id text,voter text,voter_role text,vote text,block_time timestamptz,anchor_url text,anchor_hash text);
      CREATE TEMP TABLE signature (id int,"drepId" int,"voterId" text,drep_bech32 text);
      CREATE TEMP TABLE note (id int,"drepId" int,title text,content text,visibility text,"createdAt" timestamptz,"updatedAt" timestamptz,"deletedAt" timestamptz);
      CREATE TEMP TABLE drep_timeline_event (id bigint,event_type text,timestamp timestamptz,epoch int,drep_id text,stake_address text,metadata jsonb);
    `);
  });
  beforeEach(async () => {
    useGatewayNetwork('mainnet');
    await source.query(`TRUNCATE dreps,proposals,proposal_metadata,proposal_votes,signature,note,drep_timeline_event;
      INSERT INTO dreps (drep_id,metadata) VALUES ('drep1','{"json_metadata":{"body":{"givenName":{"@value":"Alice"}}}}'),('drep2',null);
      INSERT INTO proposals (id,tx_hash,governance_type) VALUES ('action1','tx1','InfoAction');
      INSERT INTO proposal_metadata VALUES ('action1','hash1','{"body":{"title":"Action title"}}');
      INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) VALUES (1,'action1','drep1','drep','yes','2026-11-25T10:00:00.000002Z'),(2,'action1','drep2','drep','no','2026-11-25T10:00:00.000001Z'),(3,'action1','pool1','spo','abstain','2026-11-25T11:00:00Z');
      INSERT INTO signature VALUES (1,1,'drep1','drep1'),(2,1,'drep1','drep1');
      INSERT INTO note VALUES
        (1,1,'Public','<p>First line</p>'||repeat('x',500)||'secret body','everyone','2026-11-25T10:00:00.000001Z','2026-11-25T12:00:00Z',null),
        (2,1,'Private','secret body','myself','2026-11-25T11:00:00Z','2026-11-25T11:00:00Z',null),
        (3,1,'Draft','secret body','draft','2026-11-25T11:00:00Z','2026-11-25T11:00:00Z',null),
        (4,1,'Deleted','secret body','everyone','2026-11-25T11:00:00Z','2026-11-25T11:00:00Z',now()),
        (5,1,'Delegators','secret body','delegators','2026-11-25T11:00:00Z','2026-11-25T11:00:00Z',null);
      INSERT INTO drep_timeline_event VALUES
        (1,'delegation','2026-11-25T10:00:00.000001Z',650,'drep2','stake1','{"total_stake":"500000000"}'),
        (2,'delegation','2026-11-25T09:59:59Z',650,'drep1','stake2','{"total_stake":"499990000"}'),
        (3,'delegation','2026-11-24T23:59:59Z',650,'drep2','stake3','{"total_stake":"1000000"}'),
        (4,'undelegation','2026-11-25T11:00:00Z',650,'drep2','stake4','{"total_stake":"900000000"}');
    `);
    service = makeService();
    app = await createValidationTestApp(ActivityController, [
      { provide: ActivityService, useValue: service },
    ]);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await app?.close();
  });
  afterAll(async () => {
    await source?.destroy();
  });

  it('merges poll events with votes, including ties, older pages and head polling', async () => {
    await source.query(
      `UPDATE proposal_votes SET block_time='2026-11-25T10:00:00Z' WHERE id=1; UPDATE proposal_votes SET block_time='2026-11-25T09:00:00Z' WHERE id=2`,
    );
    const at = Date.parse('2026-11-25T10:00:00Z') / 1000;
    const survey = 'a'.repeat(64);
    const publication = {
      kind: 'poll_published',
      tx_hash: survey,
      index: 0,
      survey_tx_hash: survey,
      survey_index: 0,
      at,
      epoch: 650,
      title: 'Protocol poll',
    };
    const response = (n: number, when = at) => ({
      ...publication,
      kind: 'poll_response',
      tx_hash: String(n).padStart(64, 'b'),
      at: when,
      answer: 'secret answer',
      ciphertext: 'sealed content',
      evidence: 'private proof',
    });
    const polls = [publication, response(1)];
    const tip = gatewayAtEpoch(650);
    const chain = {
      ...tip,
      readGatewayGovernance: (
        route: string,
        args: { order: string; at?: number },
      ) => {
        if (route !== 'surveys/activity')
          return tip.readGatewayGovernance(route);
        const asc = args.order === 'asc';
        return Promise.resolve({
          data: polls
            .filter(
              (p) =>
                args.at === undefined ||
                (asc ? p.at >= args.at : p.at <= args.at),
            )
            .toSorted((a, b) => (asc ? a.at - b.at : b.at - a.at)),
          next_cursor: null,
        });
      },
    } as unknown as BlockfrostService;
    service = new ActivityService(
      runtimeFixture(new ConfigService({ CIP179_FEED_ACTIVITY: 'true' })),
      source,
      new ConfigService({ CIP179_FEED_ACTIVITY: 'true' }),
      chain,
      fakeActivity(seededDrepVotes(source), seededDelegations(source)),
      seededGateway(source),
    );
    const filters = { category: 'va,p', limit: '1' };
    const first = await feed(filters);
    expect(first.items.map((row) => row.kind)).toEqual(['vote']);
    const second = await feed({ ...filters, cursor: first.nextCursor });
    expect(second.items[0]).toMatchObject({
      kind: 'poll_response',
      poll: { txHash: survey, index: 0, title: 'Protocol poll' },
    });
    expect(JSON.stringify(second)).not.toMatch(
      /secret answer|sealed content|private proof/,
    );
    const third = await feed({ ...filters, cursor: second.nextCursor });
    expect(third.items.map((row) => row.kind)).toEqual(['poll_published']);
    polls.push(response(2, at + 1), response(3, at + 1));
    const one = await head(first.headCursor, filters);
    const two = await head(one.headCursor, filters);
    expect(ids([...one.items, ...two.items])).toEqual([
      `poll_response:${polls[2].tx_hash}:0`,
      `poll_response:${polls[3].tx_hash}:0`,
    ]);
    expect((await head(two.headCursor, filters)).items).toEqual([]);
    expect(
      (await feed({ category: 'p' })).items.every((row) =>
        row.kind.startsWith('poll_'),
      ),
    ).toBe(true);
    expect(
      (await feed({ category: 'va' })).items.every(
        (row) => row.kind === 'vote',
      ),
    ).toBe(true);
  });

  it('merges recent treasury donations into history and head without inventing a donor', async () => {
    const older = 'aa'.repeat(32);
    const tied = 'bb'.repeat(32);
    const newer = 'cc'.repeat(32);
    const treasuryRow = (transaction: string, occurredAt: string) => ({
      transaction,
      occurredAt,
      epoch: 650,
      amount: '1234567',
      payingAddresses: ['must-not-leak'],
    });
    const rows = [
      treasuryRow(tied, '2026-11-25T10:00:01Z'),
      treasuryRow(older, '2026-11-25T10:00:01Z'),
    ];
    const recent = vi.fn(() => Promise.resolve({ rows }));
    service = new ActivityService(
      runtimeFixture(new ConfigService()),
      source,
      new ConfigService(),
      gatewayAtEpoch(650) as unknown as BlockfrostService,
      fakeActivity(seededDrepVotes(source), seededDelegations(source)),
      seededGateway(source),
      seededDrepNames(source),
      { recent } as unknown as GatewayTreasuryDonations,
    );
    const page = await feed({ limit: '1' });
    expect(page.items[0]).toMatchObject({
      kind: 'treasury_donation',
      id: tied,
      drep: null,
      donationLovelace: '1234567',
      epoch: 650,
    });
    expect(JSON.stringify(page)).not.toContain('must-not-leak');
    expect(
      ids((await feed({ limit: '1', cursor: page.nextCursor })).items),
    ).toEqual([`treasury_donation:${older}`]);
    expect(
      ids(
        (
          await feed({
            limit: '1',
            cursor: page.nextCursor,
            loadDirection: 'newer',
          })
        ).items,
      ),
    ).toEqual([]);
    expect(
      page.epochs?.find((row) => row.epoch === 650)?.count,
    ).toBeGreaterThanOrEqual(2);
    rows.unshift(treasuryRow(newer, '2026-11-25T10:00:02Z'));
    expect(ids((await head(page.headCursor)).items)).toEqual([
      `treasury_donation:${newer}`,
    ]);
    const reads = recent.mock.calls.length;
    expect(
      (await feed({ category: 'n' })).items.some(
        ({ kind }) => kind === 'treasury_donation',
      ),
    ).toBe(false);
    expect(
      (await feed({ drep: 'drep1' })).items.some(
        ({ kind }) => kind === 'treasury_donation',
      ),
    ).toBe(false);
    expect(recent).toHaveBeenCalledTimes(reads);
  });

  it('merges treasury movements into the feed, and pages them without gaps or repeats', async () => {
    const hash = (n: number) => String(n).padStart(64, '0');
    const row = (event: ActivityTreasuryEvent, n: number, at: string) => ({
      id: `${event}:${hash(n)}`,
      at,
      treasury: {
        event,
        txHash: hash(n),
        amounts: [{ asset: 'ADA', amount: '190000' }],
        sources: [{ name: 'Ledger', actions: [`${hash(9)}#0`] }],
      },
    });
    // Ties with each other, with the seeded votes and notes, and an older epoch.
    const treasury: TreasuryActivity[] = [
      row('paid', 1, '2026-11-25T10:00:00.000Z'),
      row('paused', 1, '2026-11-25T10:00:00.000Z'),
      row('paid', 2, '2026-11-25T10:00:00.000Z'),
      row('returned', 3, '2026-11-25T09:59:59.000Z'),
      ...Array.from({ length: 9 }, (_, i) =>
        row('sent_out', 10 + i, `2026-11-1${i}T08:00:00.000Z`),
      ),
    ];
    const read = vi.fn(() => Promise.resolve(treasury));
    const donation = (transaction: string) => ({
      transaction,
      occurredAt: '2026-11-25T09:59:59Z',
      epoch: 650,
      amount: '190000000000',
    });
    service = new ActivityService(
      runtimeFixture(new ConfigService()),
      source,
      new ConfigService(),
      gatewayAtEpoch(650) as unknown as BlockfrostService,
      fakeActivity(seededDrepVotes(source), seededDelegations(source)),
      seededGateway(source),
      seededDrepNames(source),
      {
        recent: () =>
          Promise.resolve({ rows: [donation(hash(3)), donation(hash(4))] }),
      } as unknown as GatewayTreasuryDonations,
      undefined,
      undefined,
      { read } as unknown as TreasuryActivityReader,
    );
    for (const view of [{}, { groupSmallDelegations: 'true' }]) {
      const all = await feed({ ...view, limit: '100' });
      expect(
        all.items
          .filter(({ kind }) => kind === 'treasury_movement')
          .map(({ id }) => id)
          .sort(),
      ).toEqual(treasury.map(({ id }) => id).sort());
      expect(
        all.items.find(({ id }) => id === `paid:${hash(1)}`),
      ).toMatchObject({
        kind: 'treasury_movement',
        drep: null,
        timestamp: '2026-11-25T10:00:00.000000Z',
        treasury: treasury[0].treasury,
      });
      // What a contract gave back is one event, not a return and a donation.
      expect(
        ids(all.items).filter((id) => id.startsWith('treasury_donation')),
      ).toEqual([`treasury_donation:${hash(4)}`]);
      for (const epoch of all.epochs)
        expect(
          all.items.filter((item) => item.epoch === epoch.epoch).length,
        ).toBeLessThanOrEqual(epoch.count);
      let page = await feed({ ...view, limit: '2' });
      expect(page.headCursor).toBe(all.headCursor);
      const walked = [...page.items];
      while (page.nextCursor) {
        page = await feed({ ...view, limit: '2', cursor: page.nextCursor });
        walked.push(...page.items);
      }
      expect(walked).toEqual(all.items);
      const reverse = [...page.items];
      while (page.prevCursor) {
        page = await feed({
          ...view,
          limit: '2',
          cursor: page.prevCursor,
          loadDirection: 'newer',
        });
        reverse.unshift(...page.items);
      }
      expect(reverse).toEqual(all.items);
      for (const [i, item] of all.items.entries())
        expect(
          (await feed({ ...view, limit: '2', at: item.cursor })).items,
        ).toEqual(all.items.slice(i, i + 2));
    }
    // A new payout reaches an open page once.
    const { headCursor } = await feed({ limit: '1' });
    treasury.push(row('paid', 5, '2026-11-26T00:00:00.000Z'));
    const arrived = await head(headCursor);
    expect(ids(arrived.items)).toEqual([`treasury_movement:paid:${hash(5)}`]);
    expect(arrived.items[0].treasury.event).toBe('paid');
    expect((await head(arrived.headCursor)).items).toEqual([]);
    // Rolled back: it is gone, and a shared link opens what came after it.
    const gone = (await feed({ limit: '100' })).items.find(
      ({ id }) => id === `paid:${hash(2)}`,
    );
    treasury.splice(2, 1);
    const reopened = await feed({ limit: '1', at: gone.cursor });
    expect(reopened.relocated).toBe(true);
    expect(ids(reopened.items)).not.toContain(ids([gone])[0]);
    // It belongs to no kind, DRep or action.
    read.mockClear();
    for (const filter of [
      { category: 'n' },
      { drep: 'drep1' },
      { action: ACTION },
      { type: 'info_action' },
    ])
      expect(
        (await feed(filter)).items.some(
          ({ kind }) => kind === 'treasury_movement',
        ),
      ).toBe(false);
    expect(read).not.toHaveBeenCalled();
  }, 60_000);

  it('finds the notes of a DRep by either encoding of its ID', async () => {
    const hash = Buffer.alloc(28, 7);
    const encode = (bytes: Buffer) =>
      bech32.encode('drep', bech32.toWords(bytes));
    const cip105 = encode(hash);
    const cip129 = encode(Buffer.concat([Buffer.from([0x22]), hash]));
    for (const stored of [cip105, cip129]) {
      await source.query(
        `UPDATE signature SET "voterId"=$1,drep_bech32=$1 WHERE "drepId"=1`,
        [stored],
      );
      service = makeService();
      for (const drep of [cip105, cip129]) {
        const page = await feed({ category: 'n', drep });
        expect(ids(page.items)).toEqual(['note:1']);
        expect(page.epochs).toMatchObject([{ count: 1 }]);
        const older = await feed({
          category: 'n',
          drep,
          at: page.items[0].cursor,
        });
        expect(ids(older.items)).toEqual(['note:1']);
      }
    }
    const other = encode(Buffer.alloc(28, 8));
    expect((await feed({ category: 'n', drep: other })).items).toEqual([]);
  });

  it('puts the treasury history before governance behind everything else, and never announces it as new', async () => {
    const transfer = (epoch: number, at: string): EarlyTreasuryActivity => ({
      id: `mir-treasury-${epoch}-transfer`,
      at,
      beforeGovernance: {
        event: 'transfer',
        id: `mir-treasury-${epoch}-transfer`,
        epoch,
        lovelace: '102140000000000',
        purpose: null,
        transactions: [String(epoch).padStart(64, '0')],
      },
    });
    const early: EarlyTreasuryActivity[] = [
      transfer(471, '2024-03-06T15:01:44.000Z'),
      transfer(495, '2024-07-03T21:46:16.000Z'),
      {
        id: 'mir-certificates-ended',
        at: '2024-09-01T21:44:51.000Z',
        beforeGovernance: { event: 'certificates_ended' },
      },
    ];
    let known: EarlyTreasuryActivity[] = [];
    const reader = { read: () => Promise.resolve(early), known: () => known };
    const before = await feed({ limit: '100' });
    service = new ActivityService(
      runtimeFixture(new ConfigService()),
      source,
      new ConfigService(),
      gatewayAtEpoch(650) as unknown as BlockfrostService,
      fakeActivity(seededDrepVotes(source), seededDelegations(source)),
      seededGateway(source),
      seededDrepNames(source),
      undefined,
      undefined,
      undefined,
      undefined,
      reader as unknown as EarlyTreasuryActivityReader,
    );
    // The newest page is the same, and does not wait for this history.
    const newest = await feed({ limit: '2' });
    expect(newest.items).toEqual(before.items.slice(0, 2));
    expect(newest.headCursor).toBe(before.headCursor);
    expect(newest.epochs).toEqual(
      before.epochs.filter(({ epoch }) =>
        newest.items.some((item) => item.epoch === epoch),
      ),
    );

    const walked = [...newest.items];
    let page = newest;
    while (page.nextCursor) {
      page = await feed({ limit: '2', cursor: page.nextCursor });
      walked.push(...page.items);
    }
    expect(walked.slice(0, before.items.length)).toEqual(before.items);
    expect(walked.slice(before.items.length)).toMatchObject(
      [...early].reverse().map(({ id, beforeGovernance }) => ({
        kind: 'treasury_before_governance',
        id,
        drep: null,
        beforeGovernance,
      })),
    );
    for (const epoch of page.epochs)
      expect(
        walked.filter((item) => item.epoch === epoch.epoch).length,
      ).toBeLessThanOrEqual(epoch.count);

    // Read while a page is open: still not an arrival.
    known = early;
    expect((await head(newest.headCursor)).items).toEqual([]);
    for (const filter of [
      { category: 'n' },
      { drep: 'drep1' },
      { action: ACTION },
      { type: 'info_action' },
    ])
      expect(
        (await feed({ ...filter, limit: '100' })).items.some(
          ({ kind }) => kind === 'treasury_before_governance',
        ),
      ).toBe(false);
  });

  it('merges frozen Ekklesia ballot entries as one item per DRep per ballot, filtered by the b chip', async () => {
    const ballot = (drepId: string, at: string) => ({
      id: `ballot2025:${drepId}`,
      drepId,
      ballotId: 'ballot2025',
      title: '2025 Cardano Budget',
      closesAt: at,
      voted: 142,
      total: 194,
      cycleHref:
        '/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget',
    });
    const rows = [
      ballot('drep1', '2026-11-25T12:00:00.000Z'),
      ballot('drep2', '2026-11-25T12:00:00.000Z'),
    ];
    const read = vi.fn((drep: string | undefined) =>
      Promise.resolve(
        rows.filter((row) => drep === undefined || row.drepId === drep),
      ),
    );
    service = new ActivityService(
      runtimeFixture(new ConfigService()),
      source,
      new ConfigService(),
      gatewayAtEpoch(650) as unknown as BlockfrostService,
      fakeActivity(seededDrepVotes(source), seededDelegations(source)),
      seededGateway(source),
      seededDrepNames(source),
      undefined,
      { read } as unknown as BudgetBallotActivityReader,
    );
    const page = await feed({ limit: '1' });
    expect(page.items[0]).toMatchObject({
      kind: 'budget_ballot_vote',
      id: 'ballot2025:drep2',
      timestamp: '2026-11-25T12:00:00.000000Z',
      drep: { id: 'drep2' },
      ballot: {
        id: 'ballot2025',
        title: '2025 Cardano Budget',
        voted: 142,
        total: 194,
      },
    });
    // The epoch comes from the calendar, and the whole-epoch total counts both entries.
    const epoch = page.items[0].epoch;
    expect(
      page.epochs?.find((row) => row.epoch === epoch)?.count,
    ).toBeGreaterThanOrEqual(2);
    const next = await feed({ limit: '1', cursor: page.nextCursor });
    expect(ids(next.items)).toEqual(['budget_ballot_vote:ballot2025:drep1']);
    expect(next.items[0].drep).toEqual({ id: 'drep1', name: 'Alice' });
    expect(
      (await feed({ category: 'b' })).items.map(({ kind }) => kind),
    ).toEqual(['budget_ballot_vote', 'budget_ballot_vote']);
    expect(
      (await feed({ category: 'va,d,n,p' })).items.some(
        ({ kind }) => kind === 'budget_ballot_vote',
      ),
    ).toBe(false);
    expect(ids((await feed({ drep: 'drep1', category: 'b' })).items)).toEqual([
      'budget_ballot_vote:ballot2025:drep1',
    ]);
    expect(
      (await feed({ action: ACTION })).items.some(
        ({ kind }) => kind === 'budget_ballot_vote',
      ),
    ).toBe(false);
    read.mockRejectedValue(new Error('ballot tables unavailable'));
    service = new ActivityService(
      runtimeFixture(new ConfigService()),
      source,
      new ConfigService(),
      gatewayAtEpoch(650) as unknown as BlockfrostService,
      fakeActivity(seededDrepVotes(source), seededDelegations(source)),
      seededGateway(source),
      seededDrepNames(source),
      undefined,
      { read } as unknown as BudgetBallotActivityReader,
    );
    const degraded = await feed({ category: 'b,n' });
    expect(degraded.items.map(({ kind }) => kind)).toEqual(['note']);
  });

  it('uses block epochs for votes and Preview midnight for timestamp-only notes', async () => {
    useGatewayNetwork('preview');
    await source.query(`UPDATE note SET "createdAt"='2026-12-06T23:59:59.999999Z' WHERE id=1;
      INSERT INTO note SELECT 5+id,"drepId",title,content,visibility,'2026-12-07T00:00:00Z',"updatedAt","deletedAt" FROM note WHERE id=1;`);
    // Deliberately keep the seed votes' November timestamps: their supplied epochs must win.
    const log = await seededDrepVotes(source)();
    service = new ActivityService(
      runtimeFixture(new ConfigService()),
      source,
      new ConfigService(),
      gatewayAtEpoch(1504) as unknown as BlockfrostService,
      fakeActivity(() =>
        Promise.resolve(log.map((v, i) => ({ ...v, epoch: 1503 + i }))),
      ),
      seededGateway(source),
    );
    const page = await feed({ category: 'va,n' });
    expect(
      page.items.filter((i) => i.kind === 'note').map((i) => i.epoch),
    ).toEqual([1504, 1503]);
    expect(
      page.items.filter((i) => i.kind === 'vote').map((i) => i.epoch),
    ).toEqual([1504, 1503]);
    expect(page.epochs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          epoch: 1504,
          count: 2,
          start: '2026-12-07T00:00:00.000Z',
          end: '2026-12-08T00:00:00.000Z',
        }),
        expect.objectContaining({ epoch: 1503, count: 2 }),
      ]),
    );
  });
  it('filters kinds, action type, DRep and action, including scoped head and groups', async () => {
    expect(ids((await feed({ category: 'n' })).items)).toEqual(['note:1']);
    expect(ids((await feed({ category: 'va' })).items)).toEqual([
      voteId(1),
      voteId(2),
    ]);
    expect(ids((await feed({ action: ACTION })).items)).toEqual([
      voteId(1),
      voteId(2),
    ]);
    await source.query("UPDATE proposals SET governance_type='info_action'");
    // The gateway filters by ledger DRep ID; an ID no ledger can name matches no vote.
    const keyed = bech32.encode(
      'drep',
      bech32.toWords(Buffer.from('ab'.repeat(28), 'hex')),
    );
    await source.query(
      `INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) VALUES (5,'action1',$1,'drep','abstain','2026-11-25T09:00:00Z')`,
      [keyed],
    );
    expect(
      ids((await feed({ type: 'info_action', drep: keyed })).items),
    ).toEqual([voteId(5)]);
    expect((await feed({ type: 'info_action', drep: 'drep2' })).items).toEqual(
      [],
    );
    expect((await feed({ type: 'treasury_withdrawals' })).items).toEqual([]);
    await source.query('DELETE FROM proposal_votes WHERE id=5');
    expect((await feed({ category: 'n', type: 'info_action' })).items).toEqual(
      [],
    );
    // The gateway filters delegations by ledger DRep ID too.
    await source.query(
      `UPDATE drep_timeline_event SET drep_id=$1 WHERE drep_id='drep1'`,
      [keyed],
    );
    await source.query(
      `UPDATE signature SET "voterId"=$1,drep_bech32=$1 WHERE "voterId"='drep1'`,
      [keyed],
    );
    const view = { drep: keyed, groupSmallDelegations: 'true' };
    const page = await feed(view);
    expect(
      page.items.every(
        (i) => i.drep?.id === keyed || i.kind === 'delegation_group',
      ),
    ).toBe(true);
    expect(page.items.find((i) => i.kind === 'delegation_group')).toMatchObject(
      { count: 1, drepCount: 1, amountAda: '499.990000', epoch: 650 },
    );
    await source.query(
      `INSERT INTO drep_timeline_event VALUES (10,'delegation','2026-11-25T10:01:00Z',650,'drep2','stake10','{"total_stake":"1000000"}')`,
    );
    expect((await head(page.headCursor, view)).updatedGroups).toEqual([]);
    await source.query(
      `INSERT INTO drep_timeline_event VALUES (11,'delegation','2026-11-25T10:02:00Z',650,$1,'stake11','{"total_stake":"1000000"}')`,
      [keyed],
    );
    const update = await head(page.headCursor, view);
    expect(update.count).toBe(0);
    expect(update.updatedGroups[0]).toMatchObject({
      count: 2,
      drepCount: 1,
      amountAda: '500.990000',
    });
    const current = await feed({ category: 'n', limit: '1' });
    await request(app.getHttpServer() as Server)
      .get('/misc/activity')
      .query({ cursor: current.items[0].cursor, category: 'va' })
      .expect(400);
    for (const route of ['/misc/activity', '/misc/activity/head'])
      await request(app.getHttpServer() as Server)
        .get(route)
        .query({ category: 'bad', cursor: page.headCursor })
        .expect(400);
  });
  it('returns exact whole-epoch counts and dates, including notes and changed groups', async () => {
    const page = await feed({ limit: '1' });
    const all = await feed({ limit: '100' });
    for (const entry of page.epochs ?? []) {
      expect(entry.count).toBe(
        all.items.filter((i) => i.epoch === entry.epoch).length,
      );
      expect(
        new Date(entry.end).getTime() - new Date(entry.start).getTime(),
      ).toBe(432000000);
    }
    expect(page.epochs).toHaveLength(1);
    expect(all.items.every((i) => i.epoch !== null)).toBe(true);
    expect(all.epochs?.find((e) => e.epoch === 650)?.count).toBe(3);
    const grouped = await feed({ groupSmallDelegations: 'true' });
    expect(
      grouped.items.find((i) => i.kind === 'delegation_group'),
    ).toHaveProperty('epoch', 650);
    const epoch = grouped.epochs.find((e) => e.epoch === 650);
    await source.query(
      `INSERT INTO drep_timeline_event VALUES (10,'delegation','2026-11-25T10:01:00Z',650,'drep2','stake10','{"total_stake":"1000000"}')`,
    );
    const update = await head(grouped.headCursor, {
      groupSmallDelegations: 'true',
    });
    // Epoch totals are the gateway's delegation counts, so a grouped member counts too.
    expect(update.epochs.find((e) => e.epoch === 650)?.count).toBe(
      epoch.count + 1,
    );
  });
  it('pages a small-delegation day in place with scope-bound member cursors', async () => {
    const response = await request(app.getHttpServer() as Server)
      .get('/misc/activity/groups/2026-11-25')
      .query({ limit: 1 })
      .expect(200);
    expect((response.body as { items: unknown[] }).items[0]).toMatchObject({
      kind: 'delegation',
      id: '2',
      drep: { id: 'drep1' },
      amountAda: '499.990000',
      stakeAddress: 'stake2',
    });
    expect(
      (response.body as { nextCursor: string | null }).nextCursor,
    ).toBeNull();
    await request(app.getHttpServer() as Server)
      .get('/misc/activity/groups/2026-02-30')
      .expect(400);
    await request(app.getHttpServer() as Server)
      .get('/misc/activity/groups/2026-11-25')
      .query({ drep: 'drep2' })
      .expect(200)
      .expect((r) =>
        expect((r.body as { items: unknown[] }).items).toEqual([]),
      );
  });
  it('assigns a boundary-day group to its earliest member; epoch totals count each delegation', async () => {
    await source.query(`TRUNCATE proposal_votes,note,drep_timeline_event;
      INSERT INTO drep_timeline_event VALUES
      (1,'delegation','2026-11-25T00:00:00Z',650,'drep1','stake1','{"total_stake":"1000000"}'),
      (2,'delegation','2026-11-25T23:59:59Z',651,'drep2','stake2','{"total_stake":"2000000"}'),
      (3,'delegation','2026-11-25T23:59:59Z',651,'drep2','stake3','{"total_stake":"500000000"}');`);
    const grouped = await feed({ groupSmallDelegations: 'true' });
    expect(
      grouped.items.find((i) => i.kind === 'delegation_group'),
    ).toMatchObject({
      epoch: 650,
      count: 2,
      drepCount: 2,
      amountAda: '3.000000',
    });
    // The gateway counts delegations, not the feed's groups.
    expect(grouped.epochs.map((e) => [e.epoch, e.count])).toEqual([
      [651, 2],
      [650, 1],
    ]);
    const keyed = bech32.encode(
      'drep',
      bech32.toWords(Buffer.from('cd'.repeat(28), 'hex')),
    );
    await source.query(
      `UPDATE drep_timeline_event SET drep_id=$1 WHERE drep_id='drep2'`,
      [keyed],
    );
    const scoped = await feed({ groupSmallDelegations: 'true', drep: keyed });
    expect(
      scoped.items.find((i) => i.kind === 'delegation_group'),
    ).toMatchObject({ epoch: 651, count: 1, drepCount: 1 });
    expect(scoped.epochs.map((e) => [e.epoch, e.count])).toEqual([[651, 2]]);
  });
  it('bounds member payloads and binds their cursor to the day, DRep and minimum', async () => {
    await source.query(
      `INSERT INTO drep_timeline_event SELECT n,'delegation','2026-11-25T11:00:00Z'::timestamptz,650,'drep2','stake'||n,'{"total_stake":"1000000"}'::jsonb FROM generate_series(10,215) n`,
    );
    const read = async (input: Record<string, unknown> = {}) =>
      (
        await request(app.getHttpServer() as Server)
          .get('/misc/activity/groups/2026-11-25')
          .query(input)
          .expect(200)
      ).body as { items: ActivityPage['items']; nextCursor: string | null };
    const collected: string[] = [];
    let page = await read({ limit: '1000' });
    expect(page.items).toHaveLength(100);
    const cursor = page.nextCursor;
    while (true) {
      collected.push(...ids(page.items));
      if (!page.nextCursor) break;
      page = await read({ cursor: page.nextCursor });
    }
    expect(collected).toHaveLength(207);
    expect(new Set(collected).size).toBe(207);
    for (const input of [{ drep: 'drep1' }, { minDelegationAda: '1' }])
      await request(app.getHttpServer() as Server)
        .get('/misc/activity/groups/2026-11-25')
        .query({ ...input, cursor })
        .expect(400);
    await request(app.getHttpServer() as Server)
      .get('/misc/activity/groups/2026-11-24')
      .query({ cursor })
      .expect(400);
    // The gateway filters delegations by ledger DRep ID.
    const keyed = bech32.encode(
      'drep',
      bech32.toWords(Buffer.from('ab'.repeat(28), 'hex')),
    );
    await source.query(
      `UPDATE drep_timeline_event SET drep_id=$1 WHERE drep_id='drep1'`,
      [keyed],
    );
    const filtered = await read({ drep: keyed, minDelegationAda: '1' });
    expect(ids(filtered.items)).toEqual(['delegation:2']);
  });
  it('refreshes current epoch totals for a new head row and a grouped member', async () => {
    // The gateway filters delegations by ledger DRep ID.
    const keyed = bech32.encode(
      'drep',
      bech32.toWords(Buffer.from('ab'.repeat(28), 'hex')),
    );
    await source.query(
      `UPDATE drep_timeline_event SET drep_id=$1 WHERE drep_id='drep1'`,
      [keyed],
    );
    await source.query(
      `UPDATE signature SET "voterId"=$1,drep_bech32=$1 WHERE "voterId"='drep1'`,
      [keyed],
    );
    const view = { drep: keyed, groupSmallDelegations: 'true' };
    const initial = await feed(view);
    await source.query(
      `INSERT INTO drep_timeline_event VALUES (10,'delegation','2026-11-25T10:01:00Z',650,$1,'stake10','{"total_stake":"500000000"}')`,
      [keyed],
    );
    const update = await head(initial.headCursor, view);
    expect(update.count).toBe(1);
    expect(update.epochs.find((e) => e.epoch === 650)?.count).toBe(
      initial.epochs.find((e) => e.epoch === 650).count + 1,
    );
    await source.query(
      `INSERT INTO drep_timeline_event VALUES (11,'delegation','2026-11-25T10:02:00Z',650,$1,'stake11','{"total_stake":"1000000"}')`,
      [keyed],
    );
    const groupUpdate = await head(update.headCursor, view);
    expect(groupUpdate.count).toBe(0);
    // A group-only update adds no feed row, but the gateway counts the delegation.
    expect(groupUpdate.epochs.find((e) => e.epoch === 650)?.count).toBe(
      update.epochs.find((e) => e.epoch === 650).count + 1,
    );
  });
  it('walks every filtered page, anchor and head without gaps in raw and grouped views', async () => {
    await source.query(`UPDATE proposals SET governance_type='info_action';
      INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time)
        SELECT n,'action1','drep'||(n%2+1),'drep','yes','2026-11-25T09:00:00Z'::timestamptz+n*interval '1 second' FROM generate_series(20,35) n;`);
    for (const grouped of ['true', 'false'])
      for (const filters of [
        { category: 'va' },
        { category: 'n' },
        { category: 'd' },
        { category: 'n,va' },
        { type: 'info_action' },
        { drep: 'drep1' },
        { action: ACTION },
        {
          type: 'info_action',
          action: ACTION,
          drep: 'drep1',
          category: 'va',
        },
      ]) {
        const view = { ...filters, groupSmallDelegations: grouped };
        const all = await feed({ ...view, limit: '100' });
        let page = await feed({ ...view, limit: '2' });
        const walked = [...page.items];
        while (page.nextCursor) {
          page = await feed({ ...view, limit: '2', cursor: page.nextCursor });
          walked.push(...page.items);
        }
        expect(walked).toEqual(all.items);
        const reverse = [...page.items];
        while (page.prevCursor) {
          page = await feed({
            ...view,
            limit: '2',
            cursor: page.prevCursor,
            loadDirection: 'newer',
          });
          reverse.unshift(...page.items);
        }
        expect(reverse).toEqual(all.items);
        for (let i = 0; i < all.items.length; i++) {
          expect(
            (await feed({ ...view, limit: '2', at: all.items[i].cursor }))
              .items,
          ).toEqual(all.items.slice(i, i + 2));
        }
        if (all.items.length) {
          let updates = await head(
            all.items.at(-1).kind === 'delegation_group'
              ? encodeActivityCursor(
                  { time: all.items.at(-1).time, kind: 'delegation', id: '0' },
                  'head:' + activityScope(q(view)),
                )
              : all.items.at(-1).cursor,
            { ...view, limit: '2' },
          );
          const arrivals = [...updates.items];
          for (let step = 0; step < all.items.length + 2; step++) {
            if (!updates.headCursor) break;
            const next = await head(updates.headCursor, {
              ...view,
              limit: '2',
            });
            if (next.headCursor === updates.headCursor) break;
            updates = next;
            arrivals.unshift(...updates.items);
          }
          expect(new Set(ids(arrivals)).size).toBe(arrivals.length);
        }
        for (const epoch of all.epochs ?? [])
          expect(epoch.count).toBe(
            all.items.filter((i) => i.epoch === epoch.epoch).length,
          );
      }
  }, 60_000);
  it('returns public mixed events, exact microseconds, names and canonical payloads', async () => {
    const page = await feed();
    expect(ids(page.items)).toEqual([
      voteId(1),
      voteId(2),
      'note:1',
      'delegation:1',
      'delegation:2',
      'delegation:3',
    ]);
    expect(page.items[0]).toMatchObject({
      drep: { id: 'drep1', name: 'Alice' },
      vote: 'yes',
      action: { id: ACTION, title: 'Action title', type: 'info_action' },
      timestamp: '2026-11-25T10:00:00.000002Z',
    });
    expect(page.items[1].drep).toEqual({ id: 'drep2', name: null });
    expect(page.items.find((i) => i.kind === 'note')).toMatchObject({
      id: '1',
      title: 'Public',
    });
    expect(JSON.stringify(page)).not.toContain('secret body');
    expect(page.items.find((i) => i.kind === 'delegation')).toMatchObject({
      amountAda: '500.000000',
      stakeAddress: 'stake1',
      epoch: 650,
    });
  });
  it('names a vote cast under a CIP-129 DRep id after the stored DRep with the same credential', async () => {
    const credential = 'cd'.repeat(28);
    const id = (bytes: string) =>
      bech32.encode('drep', bech32.toWords(Buffer.from(bytes, 'hex')));
    await source.query(
      `INSERT INTO dreps (drep_id,hex,metadata) VALUES ($1,$2,'{"json_metadata":{"body":{"givenName":"Carol"}}}')`,
      [id(credential), credential],
    );
    await source.query(
      `INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time)
         VALUES (40,'action1',$1,'drep','yes','2026-11-25T13:00:00Z')`,
      [id(`22${credential}`)],
    );
    expect(
      (await feed({ category: 'va' })).items.find(
        (item) => `vote:${item.id}` === voteId(40),
      ),
    ).toMatchObject({ drep: { id: id(`22${credential}`), name: 'Carol' } });
  });
  it('returns Timeline vote references, bounded note previews and the chain epoch over HTTP', async () => {
    await source.query(`
      UPDATE proposal_votes SET anchor_url='https://example.test/rationale',anchor_hash='anchor-hash' WHERE id=1;
      UPDATE proposals SET ratified_epoch=649;
      UPDATE note SET content='<p>First line</p>'||repeat('x',500)||'private-tail' WHERE id=1;
    `);
    const response = await request(app.getHttpServer() as Server)
      .get('/misc/activity?limit=100')
      .expect(200);
    const body = response.body as ActivityPage;
    expect(activityPageSchema.parse(body)).toEqual(body);
    expect(body.chainEpoch).toBe(650);
    expect(
      body.items.find(
        (item) => `vote:${item.id}` === voteId(1) && item.kind === 'vote',
      ),
    ).toMatchObject({
      action: { status: 'ratified' },
      rationale: {
        url: 'https://example.test/rationale',
        hash: 'anchor-hash',
      },
    });
    const without = body.items.find(
      (item) => `vote:${item.id}` === voteId(2) && item.kind === 'vote',
    );
    expect(without?.action?.status).toBe('ratified');
    expect(without?.rationale ?? null).toBeNull();
    const note = body.items.find((item) => item.kind === 'note');
    expect(note?.preview).toBe('First line' + 'x'.repeat(270));
    expect(note).not.toHaveProperty('content');
    expect(JSON.stringify(body)).not.toContain('private-tail');
    for (const item of body.items) expect(item).not.toHaveProperty('body');
    expect(
      body.items.filter((item) => item.kind === 'note').map((item) => item.id),
    ).toEqual(['1']);
  });
  it('uses the Timeline action-status precedence and preserves unknown references', async () => {
    const anchor = (await feed()).items[0].cursor;
    for (const [fields, status] of [
      [
        'enacted_epoch=649,ratified_epoch=648,dropped_epoch=647,expired_epoch=646',
        'enacted',
      ],
      ['ratified_epoch=648,dropped_epoch=647,expired_epoch=646', 'ratified'],
      ['dropped_epoch=647,expired_epoch=646', 'expired'],
      ['dropped_epoch=647', 'dropped'],
      ['expired_epoch=646', 'expired'],
      ['expiration_epoch=650', 'voting_open'],
      ['expiration_epoch=649', 'unknown'],
    ]) {
      await source.query(
        `UPDATE proposals SET enacted_epoch=null,ratified_epoch=null,dropped_epoch=null,expired_epoch=null,expiration_epoch=null`,
      );
      await source.query(`UPDATE proposals SET ${fields}`);
      const page = await feed({ at: anchor });
      expect(
        page.items.find((item) => item.kind === 'vote')?.action?.status,
      ).toBe(status);
    }
    // An unknown chain epoch never reports an open vote.
    const [{ status }] = await source.query<{ status: string }[]>(
      `SELECT jsonb_build_object(${timelineVoteReferenceSql('$1::integer')})->'action'->>'status' AS status
        FROM (SELECT 'action1' AS proposal_id,NULL AS governance_type,NULL AS title,NULL AS anchor_url,NULL AS anchor_hash,
          NULL::int AS enacted_epoch,NULL::int AS ratified_epoch,NULL::int AS dropped_epoch,NULL::int AS expired_epoch,650 AS expiration_epoch) v`,
      [null],
    );
    expect(status).toBe('unknown');
    await source.query('DELETE FROM proposals');
    const page = await feed({ limit: '100' });
    // The vote event itself names the action's ledger type.
    expect(page.items.find((item) => item.kind === 'vote')?.action).toEqual({
      id: ACTION,
      title: null,
      type: 'info_action',
      status: 'unknown',
    });
  });
  it('pages in both directions without gaps across same-microsecond events', async () => {
    const all = await feed();
    const collected: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await feed({ limit: '1', ...(cursor ? { cursor } : {}) });
      collected.push(...ids(page.items));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(collected).toEqual(ids(all.items));
    cursor = all.items.at(-1).cursor;
    const ascending = [ids(all.items).at(-1)];
    while (cursor) {
      const page = await feed({ limit: '1', cursor, loadDirection: 'newer' });
      ascending.push(...ids(page.items));
      cursor = page.prevCursor ?? undefined;
    }
    expect(ascending.reverse()).toEqual(ids(all.items));
    const anchored = await feed({ at: all.items[2].cursor, limit: '2' });
    expect(ids(anchored.items)).toEqual(['note:1', 'delegation:1']);
    expect(anchored.relocated).toBe(false);
  });
  it('filters only delegations inclusively before paging, with exact decimal arithmetic', async () => {
    const page = await feed({ minDelegationAda: '500' });
    expect(ids(page.items)).toEqual([
      voteId(1),
      voteId(2),
      'note:1',
      'delegation:1',
    ]);
    expect(
      ids(
        (
          await feed({
            minDelegationAda: '500',
            limit: '1',
            cursor: page.items[2].cursor,
          })
        ).items,
      ),
    ).toEqual(['delegation:1']);
    expect(ids((await feed({ minDelegationAda: '999999999' })).items)).toEqual([
      voteId(1),
      voteId(2),
      'note:1',
    ]);
  });
  it('relocates a valid withdrawn anchor to the nearest later event, or empty beyond the head', async () => {
    const all = await feed();
    const note = all.items[2];
    await source.query('DELETE FROM note WHERE id=1');
    const relocated = await feed({ at: note.cursor, limit: '1' });
    expect(relocated.relocated).toBe(true);
    expect(ids(relocated.items)).toEqual([voteId(2)]);
    const beyond = encodeActivityCursor(
      { time: '999999999999999999', kind: 'vote', id: 'missing' },
      'raw:all',
    );
    expect(await feed({ at: beyond })).toMatchObject({
      items: [],
      relocated: true,
    });
  });
  it('bypasses cache at the head, counts all new events, and drains bounded batches', async () => {
    const initial = await feed();
    expect(await head(initial.headCursor)).toMatchObject({
      items: [],
      count: 0,
    });
    await source.query(
      `INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action'||n,'drep1','drep','abstain', '2026-11-25T12:00:00Z'::timestamptz + n*interval '1 microsecond' FROM generate_series(10,12) n`,
    );
    expect((await feed()).items).toEqual(initial.items);
    const first = await head(initial.headCursor, { limit: '2' });
    expect(first.count).toBe(3);
    expect(ids(first.items)).toEqual([voteId(11), voteId(10)]);
    const second = await head(first.headCursor, { limit: '2' });
    expect(second.count).toBe(1);
    expect(ids(second.items)).toEqual([voteId(12)]);
    expect(await head(second.headCursor)).toMatchObject({
      items: [],
      count: 0,
    });
  });
  it('groups by UTC day with stable anchors, and updates an existing group without a new-row count', async () => {
    const grouped = await feed({ groupSmallDelegations: 'true' });
    expect(ids(grouped.items)).toContain('delegation_group:2026-11-25');
    expect(
      grouped.items.find((i) => i.kind === 'delegation_group'),
    ).toMatchObject({ count: 1, amountAda: '499.990000' });
    const anchor = grouped.items.find(
      (i) => i.kind === 'delegation_group',
    ).cursor;
    await source.query(
      `INSERT INTO drep_timeline_event VALUES (10,'delegation','2026-11-25T12:00:00Z',650,'drep1','stake10','{"total_stake":"1000000"}'), (11,'delegation','2026-11-26T00:00:00Z',650,'drep1','stake11','{"total_stake":"2000000"}')`,
    );
    const changed = await head(grouped.headCursor, {
      groupSmallDelegations: 'true',
      limit: '1',
    });
    expect(changed.count).toBe(1);
    expect(changed.items).toEqual([]);
    expect(changed.updatedGroups).toHaveLength(1);
    expect(changed.updatedGroups[0]).toMatchObject({
      cursor: anchor,
      count: 2,
      amountAda: '500.990000',
    });
    const next = await head(changed.headCursor, {
      groupSmallDelegations: 'true',
      limit: '1',
    });
    expect(ids(next.items)).toEqual(['delegation_group:2026-11-26']);
    const anchored = await feed({ groupSmallDelegations: 'true', at: anchor });
    expect(anchored.items[0].cursor).toBe(anchor);
    expect(decodeActivityCursor(anchor).id).toBe('2026-11-25');
  });

  it('bounds database calls and cache lifetime, isolates filters, and protects cached responses from mutation', async () => {
    const spy = vi.spyOn(source, 'query');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const first = await feed();
    first.items.length = 0;
    expect((await feed()).items).toHaveLength(6);
    expect(feedCalls(spy)).toHaveLength(1);
    expect(ids((await feed({ loadDirection: 'newer' })).items)).toEqual([
      voteId(1),
      voteId(2),
      'note:1',
      'delegation:1',
      'delegation:2',
      'delegation:3',
    ]);
    await feed({ minDelegationAda: '500' });
    expect(feedCalls(spy)).toHaveLength(2);
    await head(first.headCursor);
    expect(feedCalls(spy)).toHaveLength(3);
    clock.mockReturnValue(16000);
    await feed();
    expect(feedCalls(spy)).toHaveLength(4);
    clock.mockReturnValue(32000);
    const burst = await Promise.all([feed(), feed(), feed()]);
    expect(feedCalls(spy)).toHaveLength(5);
    burst[0].items.length = 0;
    expect(burst[1].items).toHaveLength(6);
  });
  it('batches epoch totals, caches only closed epochs and refreshes after backfill TTL', async () => {
    const config = new ConfigService({
      CARDANO_EPOCH_ANCHOR_MS: String(
        Date.parse('2026-11-25T00:00:00Z') - 640 * 432000000,
      ),
    });
    service = new ActivityService(
      runtimeFixture(config),
      source,
      config,
      gatewayAtEpoch(650) as unknown as BlockfrostService,
      fakeActivity(
        seededDrepVotes(source, Number(config.get('CARDANO_EPOCH_ANCHOR_MS'))),
        seededDelegations(
          source,
          Number(config.get('CARDANO_EPOCH_ANCHOR_MS')),
        ),
      ),
      seededGateway(source),
    );
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0);
    const spy = vi.spyOn(source, 'query');
    const summaries = () =>
      spy.mock.calls.filter(([sql]) =>
        sql.startsWith('/* activity epoch summaries */'),
      );
    const initial = await feed();
    expect(summaries()).toHaveLength(1);
    expect(summaries()[0][1]?.[12]).toHaveLength(2);
    initial.epochs.find((epoch) => epoch.epoch === 640).count = -1;
    const anchored = await feed({ at: initial.items[0].cursor, limit: '1' });
    expect(anchored.epochs[0].count).toBe(3);
    expect(summaries()).toHaveLength(1);
    await source.query(
      `INSERT INTO note VALUES (6,1,'Backfill','text','everyone','2026-11-25T10:00:01Z',now(),null)`,
    );
    clock.mockReturnValue(60_001);
    const refreshed = await feed({ at: initial.items[0].cursor, limit: '1' });
    expect(refreshed.epochs[0].count).toBe(4);
    expect(summaries()).toHaveLength(2);
  });
  it('shares one in-flight current-epoch total between concurrent readers of a view', async () => {
    const spy = vi.spyOn(source, 'query');
    const summaries = () =>
      spy.mock.calls.filter(([sql]) =>
        sql.startsWith('/* activity epoch summaries */'),
      );
    const top = await feed({ limit: '1' });
    const before = summaries().length;
    const pages = await Promise.all(
      [1, 2, 3].map(() => feed({ at: top.items[0].cursor, limit: '1' })),
    );
    expect(summaries().length - before).toBe(1);
    expect(pages[1].epochs).toEqual(pages[0].epochs);
    pages[0].epochs[0].count = -1;
    expect(pages[2].epochs[0].count).not.toBe(-1);
  });
  it('creates idempotent concurrent partial head-query indexes and reverses them', async () => {
    const run = async (file: string) => {
      const sql = readFileSync(resolve('scripts', file), 'utf8');
      const commands = sql
        .split(';')
        .map((command) => command.trim())
        .filter(Boolean);
      for (const command of commands) await source.query(command);
    };
    await run('activity-indexes.sql');
    await run('activity-indexes.sql');
    const indexes: unknown = await source.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname LIKE 'pg_temp_%' AND indexname LIKE 'idx_activity_%'`,
    );
    expect(indexes).toHaveLength(8);
    await run('activity-indexes-down.sql');
    expect(
      await source.query(
        `SELECT indexname FROM pg_indexes WHERE schemaname LIKE 'pg_temp_%' AND indexname LIKE 'idx_activity_%'`,
      ),
    ).toEqual([]);
  });
  it('hands a head poll at most the newest vote, never the historical ones', async () => {
    await source.query(
      `INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action1','drep1','drep','abstain','2020-01-01T00:00:00Z'::timestamptz+n*interval '1 microsecond' FROM generate_series(1000,20999) n`,
    );
    const initial = await feed();
    const spy = vi.spyOn(source, 'query');
    expect(await head(initial.headCursor)).toMatchObject({
      items: [],
      count: 0,
    });
    expect(feedCalls(spy)).toHaveLength(1);
    const [[, parameters]] = feedCalls(spy);
    expect(
      (JSON.parse(parameters[12] as string) as unknown[]).length,
    ).toBeLessThanOrEqual(1);
  });

  it('pages every cursor exactly like the full feed in each view and direction', async () => {
    await source.query(`
      INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action1','drep'||(n%2+1),'drep','yes','2026-11-22T10:00:00Z'::timestamptz+(n/3)*interval '7 hours' FROM generate_series(20,31) n;
      INSERT INTO note SELECT n,1,'N'||n,'secret body','everyone','2026-11-22T10:00:00Z'::timestamptz+(n/2)*interval '9 hours',now(),null FROM generate_series(20,25) n;
      INSERT INTO drep_timeline_event SELECT n,'delegation','2026-11-22T10:00:00Z'::timestamptz+(n/3)*interval '5 hours',650,'drep'||(n%2+1),'stake'||n,
        CASE WHEN n%7=0 THEN '{}'::jsonb ELSE jsonb_build_object('total_stake',((n%4)*300000000)::text) END FROM generate_series(20,45) n;
    `);
    await source.query(
      `UPDATE proposal_votes SET anchor_url='ipfs://rationale',anchor_hash='hash' WHERE id%2=0; UPDATE proposals SET expiration_epoch=650`,
    );
    for (const view of [
      {},
      { minDelegationAda: '300' },
      { groupSmallDelegations: 'true' },
      { groupSmallDelegations: 'true', minDelegationAda: '1' },
    ]) {
      const all = (await feed({ ...view, limit: '100' })).items;
      expect(all.length).toBeGreaterThan(20);
      expect(
        all.find(
          (item) => item.kind === 'vote' && parseInt(item.id, 10) % 2 === 0,
        )?.rationale,
      ).toEqual({ url: 'ipfs://rationale', hash: 'hash' });
      expect(all.find((item) => item.kind === 'note')).toHaveProperty(
        'preview',
      );
      const walked: typeof all = [];
      let page = await feed({ ...view, limit: '3' });
      expect(page.prevCursor).toBeNull();
      for (let step = 0; step <= all.length; step++) {
        walked.push(...page.items);
        if (page.nextCursor === null) break;
        page = await feed({ ...view, limit: '3', cursor: page.nextCursor });
      }
      expect(page.nextCursor).toBeNull();
      expect(walked).toEqual(all);
      const reverse = [...page.items];
      for (
        let step = 0;
        page.prevCursor !== null && step <= all.length;
        step++
      ) {
        page = await feed({
          ...view,
          limit: '3',
          cursor: page.prevCursor,
          loadDirection: 'newer',
        });
        reverse.unshift(...page.items);
      }
      expect(page.prevCursor).toBeNull();
      expect(reverse).toEqual(all);
      expect(new Set(walked.map((item) => item.cursor)).size).toBe(all.length);
      const at = (i: number) => all.slice(i, i + 3).map((item) => item.cursor);
      for (let i = 0; i < all.length; i++) {
        const cursor = all[i].cursor;
        const older = await feed({ ...view, limit: '3', cursor });
        expect(older.items.map((item) => item.cursor)).toEqual(at(i + 1));
        expect(older.nextCursor !== null).toBe(i + 4 < all.length);
        expect(older.prevCursor !== null).toBe(older.items.length > 0);
        const newer = await feed({
          ...view,
          limit: '3',
          cursor,
          loadDirection: 'newer',
        });
        expect(newer.items.map((item) => item.cursor)).toEqual(
          all.slice(Math.max(0, i - 3), i).map((item) => item.cursor),
        );
        expect(newer.prevCursor !== null).toBe(i > 3);
        expect(newer.nextCursor !== null).toBe(i > 0);
        const anchored = await feed({ ...view, limit: '3', at: cursor });
        expect(anchored.items).toEqual(all.slice(i, i + 3));
        if (i >= 3 && i + 6 <= all.length) {
          const above = await feed({
            ...view,
            limit: '3',
            cursor: anchored.prevCursor,
            loadDirection: 'newer',
          });
          const below = await feed({
            ...view,
            limit: '3',
            cursor: anchored.nextCursor,
          });
          expect([...above.items, ...anchored.items, ...below.items]).toEqual(
            all.slice(i - 3, i + 6),
          );
        }
        expect(anchored.headCursor).toBe(
          (await feed({ ...view, limit: '3' })).headCursor,
        );
      }
    }
  }, 60_000);
  it('keeps cursor pages off historical rows with the rollout indexes', async () => {
    await source.query(`
      INSERT INTO note SELECT n,1,'N'||n,'text','everyone','2020-01-01T00:00:00Z'::timestamptz+n*interval '1 second',now(),null FROM generate_series(1000,20999) n;
      CREATE INDEX idx_activity_notes_plan ON note("createdAt" DESC,id DESC) WHERE visibility='everyone' AND "deletedAt" IS NULL;
      CREATE INDEX idx_activity_notes_drep_plan ON note("drepId","createdAt" DESC,id DESC) WHERE visibility='everyone' AND "deletedAt" IS NULL;
      ANALYZE note;
      INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action1','drep1','drep','abstain','2020-01-01T00:00:00Z'::timestamptz+n*interval '1 second' FROM generate_series(1000,20999) n;
      INSERT INTO drep_timeline_event SELECT n,'delegation','2020-01-01T00:00:00Z'::timestamptz+n*interval '10 minutes',650,'drep1','stake'||n,jsonb_build_object('total_stake',(n%3*400000000)::text) FROM generate_series(1000,20999) n;
      UPDATE proposals SET governance_type='info_action';
    `);
    interface PlanNode {
      'Relation Name'?: string;
      'Node Type': string;
      'Actual Rows': number;
      'Actual Loops': number;
      'Rows Removed by Filter'?: number;
      Plans?: PlanNode[];
    }
    const views = ['false', 'true'].flatMap((groupSmallDelegations) =>
      [
        {},
        { category: 'va' },
        { category: 'd' },
        { category: 'n' },
        { type: 'info_action' },
        { drep: 'drep1' },
        { action: ACTION },
        {
          category: 'va',
          type: 'info_action',
          drep: 'drep1',
          action: ACTION,
        },
        { drep: 'absent' },
        { action: 'absent' },
        { type: 'new_constitution' },
      ].map((filters) => ({ ...filters, groupSmallDelegations })),
    );
    for (const [viewIndex, view] of views.entries()) {
      const page = await feed({ ...view, limit: '100' });
      const middle = page.items[Math.floor(page.items.length / 2)]?.cursor;
      for (const limit of ['7', '100'])
        for (const input of [
          {},
          { cursor: middle },
          { cursor: middle, loadDirection: 'newer' },
          { at: middle },
        ]) {
          service = makeService();
          const spy = vi.spyOn(source, 'query');
          await feed({ ...view, ...input, limit });
          const [[sql, parameters]] = feedCalls(spy);
          spy.mockRestore();
          const plan = await source.query<
            { 'QUERY PLAN': { Plan: PlanNode }[] }[]
          >(`EXPLAIN (ANALYZE,FORMAT JSON) ${sql}`, parameters);
          if (process.env.ACTIVITY_PLAN_OUTPUT_DIR) {
            mkdirSync(process.env.ACTIVITY_PLAN_OUTPUT_DIR, {
              recursive: true,
            });
            const mode =
              view.groupSmallDelegations === 'true' ? 'grouped' : 'raw';
            let direction = 'first';
            if ('cursor' in input) direction = input.loadDirection ?? 'older';
            if ('at' in input) direction = 'at';
            writeFileSync(
              resolve(
                process.env.ACTIVITY_PLAN_OUTPUT_DIR,
                `view-${viewIndex}-limit-${limit}-${mode}-${direction}.json`,
              ),
              JSON.stringify(plan, null, 2),
            );
          }
          // Votes and delegations arrive as the gateway's bounded windows.
          let touched =
            (JSON.parse(parameters[12] as string) as unknown[]).length +
            (JSON.parse(parameters[13] as string) as unknown[]).length;
          const walk = (node: PlanNode) => {
            if (node['Relation Name'] === 'note') {
              expect(node['Node Type']).toMatch(/Index|Bitmap Heap/);
              touched +=
                (node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0)) *
                node['Actual Loops'];
            }
            for (const child of node.Plans ?? []) walk(child);
          };
          walk(plan[0]['QUERY PLAN'][0].Plan);
          // The original seven-row budget scales with limit; grouped pages read whole UTC days.
          if (page.items.length) expect(touched).toBeGreaterThan(0);
          expect(touched).toBeLessThan((4000 * Number(limit)) / 7);
        }
    }
  }, 180_000);
  it('validates and clamps over HTTP and rejects cursors from another view', async () => {
    const http = () => request(app.getHttpServer() as Server);
    await http().get('/misc/activity?limit=7&cursor=').expect(200);
    const response = await http().get('/misc/activity?limit=999').expect(200);
    expect((response.body as ActivityPage).items).toHaveLength(6);
    await source.query(
      `INSERT INTO proposal_votes (id,proposal_id,voter,voter_role,vote,block_time) SELECT n,'action'||n,'drep1','drep','abstain', '2026-11-25T12:00:00Z'::timestamptz + n*interval '1 microsecond' FROM generate_series(10,129) n`,
    );
    const capped = await http()
      .get('/misc/activity?limit=999&minDelegationAda=0')
      .expect(200);
    expect((capped.body as ActivityPage).items).toHaveLength(100);
    await http().get('/misc/activity?cursor=bad').expect(400);
    await http().get('/misc/activity/head').expect(400);
    const all = await feed();
    await http()
      .get('/misc/activity')
      .query({ cursor: all.items[0].cursor, minDelegationAda: '500' })
      .expect(400);
    await http()
      .get('/misc/activity/head')
      .query({ cursor: all.headCursor })
      .expect('Cache-Control', 'no-store')
      .expect(200);
  });
});
