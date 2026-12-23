import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ConfigService } from '@nestjs/config';
import { bech32 } from 'bech32';
import { DelayedError } from 'bullmq';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  expect,
  it,
  vi,
  afterEach,
  beforeEach,
} from 'vitest';
import { BudgetUpstreamStorage1797001009000 } from '../../../backend/src/migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../../../backend/src/migrations/1797001010000-BudgetUpstreamVoterSync';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import {
  BudgetUpstreamVotersStore,
  type VoterPassProgress,
} from './budget-upstream-voters.store';
import { BudgetUpstreamVotersWorker } from './budget-upstream-voters.worker';

beforeEach(() => vi.stubEnv('BUDGET_UPSTREAM_SYNC_ENABLED', 'true'));
afterEach(() => vi.unstubAllEnvs());

const databaseUrl = process.env.BUDGET_TEST_DATABASE_URL;
const schema = `upstream_voters_${randomUUID().replaceAll('-', '')}`;
const admin = new DataSource({ type: 'postgres', url: databaseUrl });
const db = new DataSource({
  type: 'postgres',
  url: databaseUrl,
  extra: { options: `-c search_path=${schema}` },
});

beforeAll(async () => {
  if (!databaseUrl) return;
  await admin.initialize();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await db.initialize();
  await db.query(
    `CREATE TABLE funding_cycles (group_slug text, slug text, PRIMARY KEY (group_slug, slug))`,
  );
  await db.transaction(async (tx) => {
    await new BudgetUpstreamStorage1797001009000().up(tx.queryRunner);
    const migration = new BudgetUpstreamVoterSync1797001010000();
    await migration.up(tx.queryRunner);
    await migration.down(tx.queryRunner);
    await migration.up(tx.queryRunner);
  });
});
afterAll(async () => {
  vi.useRealTimers();
  if (db.isInitialized) await db.destroy();
  if (admin.isInitialized) {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.destroy();
  }
});

it.runIf(Boolean(databaseUrl))(
  'publishes the live delta and a complete final pass, never touching frozen votes',
  async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-11T12:00:00Z'));
    const fixture = (name: string) =>
      JSON.parse(
        readFileSync(
          `${__dirname}/../../../backend/test/fixtures/ekklesia/${name}.json`,
          'utf8',
        ),
      );
    const ballot = fixture('2026-ballot');
    const detail = fixture('voter');
    const cip129: string = detail.userId;
    const hex = Buffer.from(bech32.fromWords(bech32.decode(cip129).words))
      .toString('hex')
      .slice(-56);
    const ballotVote = detail.votes.find((vote) => vote._id === ballot._id);
    const proposals = fixture('2026-proposals').data;
    const [yes, no] = ballotVote.proposals.map(({ proposalId }) => proposalId);
    await db.query(
      `INSERT INTO funding_cycles VALUES ('intersect', '2026'), ('intersect', 'future')`,
    );
    await db.query(
      `INSERT INTO budget_upstream_source (group_slug, cycle_slug, ballot_id, ballot_voting)
    VALUES ('intersect', '2026', $1, $2), ('intersect', 'future', 'never-fetch', '{"status":"pending","start":"2027-01-01T00:00:00Z"}')`,
      [
        ballot._id,
        JSON.stringify({
          status: 'open',
          start: ballot.votePeriodStart,
          end: ballot.votePeriodEnd,
        }),
      ],
    );
    for (const proposal of proposals) {
      await db.query(
        `INSERT INTO budget_upstream_proposal (group_slug, cycle_slug, ballot_proposal_id, payload, read_at)
      VALUES ('intersect', '2026', $1, $2, now())`,
        [proposal._id, JSON.stringify({ ballot: proposal })],
      );
    }
    let phase = 'first';
    let stamp = '2026-06-11T11:00:00Z';
    let fail = false;
    const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
      const { pathname, searchParams } = new URL(String(url));
      const id = pathname.split('/').pop();
      if (id === 'voters') {
        const page = Number(searchParams.get('page'));
        const etag = `W/"${phase}-${page}"`;
        if (new Headers(init.headers).get('if-none-match') === etag)
          return new Response(null, { status: 304 });
        const data =
          page === 1
            ? [{ userId: phase === 'first' ? hex : cip129, lastVoteAt: stamp }]
            : [{ userId: `voter${page}`, lastVoteAt: '2025-01-01T00:00:00Z' }];
        return Response.json(
          { data, pagination: { page, limit: 100, total: 3, totalPages: 3 } },
          { headers: { etag } },
        );
      }
      if (id === 'voter2' && fail)
        return new Response(null, {
          status: 429,
          headers: { 'Retry-After': '12' },
        });
      if (id === 'voter2' || id === 'voter3')
        return Response.json({ userId: id, votes: [] });
      expect([hex, cip129]).toContain(id);
      return Response.json(detail);
    });
    const ekklesia = new EkklesiaClient(
      new ConfigService({}),
      { acquire: async () => {}, defer: async () => {} },
      fetch,
    );
    const store = new BudgetUpstreamVotersStore(db, ekklesia);
    const rows = () =>
      db.query(`SELECT drep_id, proposal_id, vote, voting_power::text AS power
    FROM budget_upstream_voter_vote ORDER BY proposal_id`);
    const state = async () =>
      (
        await db.query(
          `SELECT voter_sync FROM budget_upstream_source WHERE cycle_slug = '2026'`,
        )
      )[0].voter_sync;
    await expect(store.run()).resolves.toEqual({ synced: 1 });
    expect(await rows()).toHaveLength(2);
    expect(await rows()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ drep_id: `hex:${hex}`, proposal_id: yes }),
        expect.objectContaining({ drep_id: `hex:${hex}`, proposal_id: no }),
      ]),
    );
    await expect(
      db.query(
        `INSERT INTO budget_upstream_voter_vote SELECT * FROM budget_upstream_voter_vote LIMIT 1`,
      ),
    ).rejects.toThrow(/unique constraint/);

    vi.setSystemTime(new Date('2026-06-11T13:00:00Z'));
    fetch.mockClear();
    await store.run();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(
      fetch.mock.calls.every(([, options]) =>
        new Headers(options.headers).has('if-none-match'),
      ),
    ).toBe(true);

    vi.setSystemTime(new Date('2026-06-11T14:00:00Z'));
    phase = 'changed';
    stamp = '2026-06-11T13:30:00Z';
    ballotVote.votingPower = '9007199254740993';
    ballotVote.proposals = [{ proposalId: yes, vote: ['Abstain'] }];
    await store.run();
    const live = [
      {
        drep_id: `hex:${hex}`,
        proposal_id: yes,
        vote: [{ id: 'abstain', label: 'Abstain' }],
        power: '9007199254740993',
      },
    ];
    expect(await rows()).toEqual(live);
    const liveState = await state();

    vi.setSystemTime(new Date('2026-06-13T12:00:00Z'));
    // A successful listing can still omit a DRep with a recorded choice.
    const listing = vi.spyOn(ekklesia, 'listVoters').mockResolvedValueOnce({
      status: 'updated',
      data: [],
      cache: {},
    });
    await expect(store.run()).rejects.toThrow(/Voter sync failed/);
    expect(await rows()).toEqual(live);
    expect(await state()).toEqual(liveState);
    listing.mockRestore();
    await db.query(
      `INSERT INTO budget_upstream_proposal (group_slug, cycle_slug, ballot_proposal_id, payload, read_at)
       VALUES ('intersect', '2026', 'hidden', '{"draft":true}', now())`,
    );
    ballotVote.proposals[0].vote = ['No'];
    fail = true;
    let progress: VoterPassProgress;
    const moveToDelayed = vi.fn();
    const worker = new BudgetUpstreamVotersWorker(store);
    const job = {
      progress: 0,
      updateProgress: async (value) => {
        if (typeof value === 'object') progress = value;
      },
      moveToDelayed,
    } as never;
    await expect(worker.process(job, 'lease')).rejects.toBeInstanceOf(
      DelayedError,
    );
    expect(moveToDelayed).toHaveBeenCalledWith(Date.now() + 12_000, 'lease');
    expect(progress.captured).toHaveLength(1);
    expect(await rows()).toEqual(live);
    expect(await state()).toEqual(liveState);
    fail = false;
    fetch.mockClear();
    await expect(store.run(progress)).resolves.toEqual({ synced: 1 });
    expect(fetch).toHaveBeenCalledTimes(2);
    const finalRows = [{ ...live[0], vote: [{ id: 2, label: 'No' }] }];
    expect(await rows()).toEqual(finalRows);
    expect((await state()).final).toEqual({
      ballotId: ballot._id,
      startedAt: new Date().toISOString(),
      proposalIds: [yes, no].sort(),
    });

    fetch.mockClear();
    await expect(store.run()).resolves.toEqual({ synced: 0 });
    expect(fetch).not.toHaveBeenCalled();
    // New membership invalidates the completed pass. Freeze while its HTTP read is
    // in flight, then prove the publisher cannot overwrite the sealed rows.
    await db.query(
      `INSERT INTO budget_upstream_proposal (group_slug, cycle_slug, ballot_proposal_id, payload, read_at)
    VALUES ('intersect', '2026', 'new-proposal', $1, now())`,
      [JSON.stringify({ ballot: proposals[0] })],
    );
    const getVoter = ekklesia.getVoter.bind(ekklesia);
    vi.spyOn(ekklesia, 'getVoter').mockImplementationOnce(async (id) => {
      await db.query(
        `UPDATE budget_upstream_source SET frozen_at = now() WHERE cycle_slug = '2026'`,
      );
      return getVoter(id);
    });
    ballotVote.proposals = [];
    await expect(store.run()).resolves.toEqual({ synced: 0 });
    expect(ekklesia.getVoter).toHaveBeenCalled();
    expect(await rows()).toEqual(finalRows);
    fetch.mockClear();
    await store.run();
    expect(fetch).not.toHaveBeenCalled();
  },
);

it('does not stamp an earlier list with the time of a failed refresh', async () => {
  const cycles = ['first', 'second', 'third'].map((cycle_slug) => ({
    group_slug: 'intersect',
    cycle_slug,
  }));
  const now = Date.parse('2026-06-11T12:00:00Z');
  const query = vi.fn().mockResolvedValueOnce(cycles);
  for (const { cycle_slug } of cycles) {
    query.mockResolvedValueOnce([
      {
        ballot_id: cycle_slug,
        ballot_voting: {
          start: new Date(now - 1000).toISOString(),
          end: new Date(now + 1000).toISOString(),
          status: 'open',
        },
        proposals: [['proposal', {}]],
        voter_sync: null,
      },
    ]);
  }
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
  const listVoters = vi
    .fn()
    .mockImplementationOnce(async () => {
      clock.mockReturnValue(now + 2000);
      return { data: [], cache: {} };
    })
    .mockRejectedValueOnce(new Error('failed refresh'))
    .mockResolvedValue({ data: [], cache: {} });
  const transaction = vi.fn().mockResolvedValue(false);
  try {
    const store = new BudgetUpstreamVotersStore(
      { query, transaction } as never,
      { listVoters } as never,
    );
    await expect(store.run()).rejects.toThrow(/Voter sync failed/);
    expect(listVoters).toHaveBeenCalledTimes(3);
  } finally {
    clock.mockRestore();
  }
});

it('surfaces a listing failure without advancing the job', async () => {
  const error = new ProviderDeferred(
    'ekklesia',
    'throttle',
    Date.now() + 30_000,
  );
  const run = vi.fn().mockRejectedValue(error);
  const worker = new BudgetUpstreamVotersWorker({ run } as never);
  await expect(worker.process({ progress: 0 } as never)).rejects.toBe(error);
});

it('ignores queued voter work when disabled', async () => {
  vi.stubEnv('BUDGET_UPSTREAM_SYNC_ENABLED', 'false');
  const run = vi.fn();
  const result = await new BudgetUpstreamVotersWorker({ run } as never).process(
    { progress: 0 } as never,
  );
  expect(result).toEqual({ skipped: 'switched-off' });
  expect(run).not.toHaveBeenCalled();
});
