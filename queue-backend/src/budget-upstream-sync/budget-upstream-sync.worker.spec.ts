import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { DelayedError } from 'bullmq';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
  afterEach,
  beforeEach,
} from 'vitest';
import { BudgetUpstreamStorage1797001009000 } from '../../../backend/src/migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../../../backend/src/migrations/1797001010000-BudgetUpstreamVoterSync';
import { BudgetUpstreamSyncStore } from './budget-upstream-sync.store';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import { ProposalModuleClient } from '../budget-upstream/proposal-module.client';
import { readCycle } from './budget-upstream-sync.read';
import { BudgetUpstreamSyncWorker } from './budget-upstream-sync.worker';

beforeEach(() => vi.stubEnv('BUDGET_UPSTREAM_SYNC_ENABLED', 'true'));
afterEach(() => vi.unstubAllEnvs());

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(
      resolve(
        __dirname,
        `../../../backend/test/fixtures/ekklesia/${name}.json`,
      ),
      'utf8',
    ),
  );

const source = {
  group_slug: 'intersect',
  cycle_slug: '2026',
  module_vote_slug: 'cardano-budget-2026',
  module_vote_id: null,
  ballot_id: null,
  etags: {},
};

function replay() {
  const vote = fixture('module-vote');
  const ballot = fixture('2026-ballot');
  const modules = fixture('module-proposals').data;
  const proposals = fixture('2026-proposals').data;
  let phase: 'module' | 'ballot' | 'ambiguous' = 'module';
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    const plan: Record<string, unknown> = {
      [`/api/v0/votes/${vote.slug}`]: vote,
      '/api/v0/proposals': {
        data: modules,
        meta: { page: 1, total: modules.length, hasNextPage: false },
      },
    };
    const ballots =
      phase === 'module'
        ? []
        : phase === 'ambiguous'
          ? [ballot, { ...ballot, _id: 'second' }]
          : [ballot];
    const page = (data: unknown[]) => ({
      data,
      pagination: {
        page: 1,
        limit: 100,
        total: data.length,
        totalPages: data.length ? 1 : 0,
      },
    });
    plan['/api/v0/ballots'] = page(ballots);
    plan[`/api/v0/ballots/${ballot._id}`] = ballot;
    plan[`/api/v0/ballots/${ballot._id}/proposals`] = page(proposals);
    if (!(path in plan)) throw new Error(`Unexpected fixture request: ${path}`);
    const etag = `W/"${path === '/api/v0/ballots' ? phase : 'resource'}"`;
    return new Headers(init.headers).get('if-none-match') === etag
      ? new Response(null, { status: 304 })
      : Response.json(plan[path], { headers: { etag } });
  });
  const config = { get: () => undefined } as unknown as ConfigService;
  const module = new ProposalModuleClient(config, fetch);
  const ekklesia = new EkklesiaClient(
    config,
    { acquire: async () => {}, defer: async () => {} },
    fetch,
  );
  return {
    module,
    ekklesia,
    fetch,
    proposals,
    modules,
    setPhase: (next: typeof phase) => {
      phase = next;
    },
  };
}

describe('budget upstream sync', () => {
  it('creates module proposals, attaches the ballot by identity, and replays unchanged pages with ETags', async () => {
    const { module, ekklesia, setPhase, fetch } = replay();
    const first = await readCycle(source, module, ekklesia);
    expect(first.ballotId).toBeNull();
    expect(first.proposals).toHaveLength(2);
    expect(first.proposals.every((p) => p.moduleId && !p.ballotId)).toBe(true);
    setPhase('ballot');
    const second = await readCycle(
      { ...source, etags: first.etags },
      module,
      ekklesia,
    );
    expect(second.proposals.map((p) => p.moduleId)).toEqual(
      first.proposals.map((p) => p.moduleId),
    );
    expect(second.proposals.every((p) => p.ballotId && p.contentHash)).toBe(
      true,
    );
    const dano = second.results.find((r) =>
      r.options.results.some((o) => o.votingPower === 1556296991432197),
    );
    expect(dano?.state).toBe('certified');
    expect(dano?.options.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'abstain', count: 27 }),
      ]),
    );
    expect(dano?.participation.proposalParticipation?.voterCount.drep).toBe(63);
    const linked = {
      ...source,
      ballot_id: second.ballotId,
      module_vote_id: second.voteId,
      etags: second.etags,
    };
    const third = await readCycle(linked, module, ekklesia);
    fetch.mockClear();
    expect(
      await readCycle({ ...linked, etags: third.etags }, module, ekklesia),
    ).toEqual(third);
    expect(
      fetch.mock.calls.every(([, init]) =>
        new Headers(init?.headers).has('If-None-Match'),
      ),
    ).toBe(true);
  });

  it('rejects certified totals missing a declared choice', async () => {
    const { module, ekklesia, proposals, setPhase } = replay();
    setPhase('ballot');
    proposals[0].result.certifiedResults.shift();
    await expect(readCycle(source, module, ekklesia)).rejects.toThrow(
      /incomplete/i,
    );
  });

  it('rejects ambiguous discovery and a Hydra proposal outside the module vote', async () => {
    const { module, ekklesia, setPhase, modules } = replay();
    setPhase('ambiguous');
    await expect(readCycle(source, module, ekklesia)).rejects.toThrow(
      /multiple ballots/i,
    );
    setPhase('ballot');
    modules.pop();
    await expect(readCycle(source, module, ekklesia)).rejects.toThrow(
      /current module vote/i,
    );
  });

  it('keeps uncertified legacy results live without inventing certification', async () => {
    const ballot = fixture('2025-ballot');
    const proposals = fixture('2025-proposals').data;
    const config = { get: () => undefined } as unknown as ConfigService;
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(Response.json(ballot))
      .mockResolvedValueOnce(
        Response.json({
          data: proposals,
          pagination: {
            page: 1,
            limit: 100,
            total: proposals.length,
            totalPages: 1,
          },
        }),
      );
    const ekklesia = new EkklesiaClient(
      config,
      { acquire: () => Promise.resolve(), defer: () => Promise.resolve() },
      fetch,
    );
    const module = new ProposalModuleClient(config, fetch);
    const read = await readCycle(
      { ...source, module_vote_slug: null, ballot_id: ballot._id },
      module,
      ekklesia,
    );
    expect(read.proposals.every((p) => p.ballotId && !p.moduleId)).toBe(true);
    expect(read.results).toHaveLength(proposals.length);
    expect(
      read.results.every(
        (r) =>
          r.state === 'live' &&
          r.options.source === 'final' &&
          r.certifiedAt === null,
      ),
    ).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('chains one voter job to the successful hourly proposal job with a retry-stable ID', async () => {
    const run = vi.fn().mockResolvedValue({ completed: 1 });
    const add = vi.fn();
    const worker = new BudgetUpstreamSyncWorker(
      { run } as never,
      { add } as never,
      { report: vi.fn() } as never,
    );
    const job = { id: 'repeat:proposal:1', progress: 0 } as never;
    await worker.process(job);
    await worker.process(job);
    expect(add).toHaveBeenCalledTimes(2);
    expect(add).toHaveBeenCalledWith(
      'budget-upstream-voters',
      {},
      { jobId: expect.stringMatching(/^voters-[a-zA-Z0-9_-]+$/) },
    );
    expect(add.mock.calls[0]).toEqual(add.mock.calls[1]);
  });

  it('still queues the voter pass when one cycle succeeds and another fails', async () => {
    const run = vi.fn(async (completed: Set<string>) => {
      completed.add('cycle-1');
      throw new Error('cycle-2 failed');
    });
    const add = vi.fn();
    const worker = new BudgetUpstreamSyncWorker(
      { run } as never,
      { add } as never,
      { report: vi.fn() } as never,
    );
    await expect(
      worker.process({ id: 'one-hour', progress: 0 } as never),
    ).rejects.toThrow('cycle-2 failed');
    expect(add).toHaveBeenCalledOnce();
  });

  it('delays deferrals without converting ordinary errors to delayed jobs', async () => {
    const run = vi.fn();
    const add = vi.fn();
    const worker = new BudgetUpstreamSyncWorker(
      { run } as never,
      { add } as never,
      { report: vi.fn() } as never,
    );
    const moveToDelayed = vi.fn();
    const job = { moveToDelayed, progress: 0 } as never;
    const retryAt = Date.now() + 30_000;
    run.mockRejectedValueOnce(
      new ProviderDeferred('ekklesia', 'throttle', retryAt),
    );
    await expect(worker.process(job, 'token')).rejects.toBeInstanceOf(
      DelayedError,
    );
    expect(moveToDelayed).toHaveBeenCalledWith(retryAt, 'token');
    run.mockRejectedValueOnce(new Error('page failed'));
    await expect(worker.process(job, 'token')).rejects.toThrow('page failed');
    expect(moveToDelayed).toHaveBeenCalledTimes(1);
    expect(add).not.toHaveBeenCalled();
  });
});

function gate() {
  let open: () => void;
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

const databaseUrl = process.env.BUDGET_TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)('budget upstream PostgreSQL publication', () => {
  const schema = `upstream_sync_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url: databaseUrl });
  const db = new DataSource({
    type: 'postgres',
    url: databaseUrl,
    extra: { options: `-c search_path=${schema}` },
  });

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    await db.initialize();
    await db.query(`CREATE TABLE funding_cycles (
      group_slug text, slug text, record jsonb, PRIMARY KEY (group_slug, slug)
    )`);
    await db.transaction(async (tx) => {
      await new BudgetUpstreamStorage1797001009000().up(tx.queryRunner);
      await new BudgetUpstreamVoterSync1797001010000().up(tx.queryRunner);
    });
    await db.query(`INSERT INTO funding_cycles VALUES
      ('intersect', '2026', '{"state":"open"}'), ('intersect', 'frozen', '{"state":"closed"}')`);
    await db.query(`INSERT INTO budget_upstream_source (group_slug, cycle_slug, module_vote_slug, frozen_at) VALUES
      ('intersect', '2026', 'cardano-budget-2026', NULL), ('intersect', 'frozen', 'never-fetch', now())`);
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    if (admin.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.destroy();
    }
  });

  it('serializes cycle writers, skips frozen sources, rolls back a failed publish and keeps unchanged rows intact', async () => {
    const { module, ekklesia, fetch, setPhase } = replay();
    const store = new BudgetUpstreamSyncStore(db, module, ekklesia);
    const go = gate();
    const entered = gate();
    const getVote = module.getVote.bind(module);
    vi.spyOn(module, 'getVote').mockImplementationOnce(async (...args) => {
      entered.open();
      await go.wait;
      return getVote(...args);
    });
    const running = store.run();
    try {
      await Promise.race([
        entered.wait,
        running.then(() => {
          throw new Error('Missing module read');
        }),
      ]);
      expect(await store.syncCycle(source)).toBe('skipped');
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      go.open();
      await running;
    }
    expect(await store.syncCycle({ ...source, cycle_slug: 'frozen' })).toBe(
      'skipped',
    );
    expect(
      fetch.mock.calls.some(
        ([url]) => typeof url === 'string' && url.includes('never-fetch'),
      ),
    ).toBe(false);

    const data = (table: 'proposal' | 'result') =>
      db.query(`SELECT *, xmin::text AS write_version
      FROM budget_upstream_${table} ORDER BY COALESCE(${table === 'proposal' ? 'module_proposal_id,' : ''} ballot_proposal_id)`);
    const meta = async () =>
      (
        await db.query(`SELECT ballot_id, etags, last_attempt_at, last_success_at, last_error
      FROM budget_upstream_source WHERE cycle_slug = '2026'`)
      )[0];
    const submission = await data('proposal');
    expect(submission).toHaveLength(2);
    const before = await meta();

    const listModule = module.listProposals.bind(module);
    vi.spyOn(module, 'listProposals').mockImplementationOnce(
      async (...args) => {
        const page = await listModule(...args);
        return { ...page, data: page.data.slice(1) };
      },
    );
    await expect(store.syncCycle(source)).rejects.toThrow(/missing/i);
    expect((await meta()).last_success_at).toEqual(before.last_success_at);

    setPhase('ballot');
    const listProposals = ekklesia.listBallotProposals.bind(ekklesia);
    vi.spyOn(ekklesia, 'listBallotProposals').mockRejectedValueOnce(
      new Error('page 2 failed'),
    );
    await expect(store.syncCycle(source)).rejects.toThrow('page 2 failed');
    expect(await data('proposal')).toEqual(submission);
    expect(await meta()).toMatchObject({
      ballot_id: null,
      etags: before.etags,
      last_error: 'page 2 failed',
      last_success_at: before.last_success_at,
    });

    // PostgreSQL raises after proposals are attached and one result has been written.
    vi.mocked(ekklesia.listBallotProposals).mockImplementationOnce(
      async (...args) => {
        const page = await listProposals(...args);
        const invalid = {
          ...page.data[1],
          result: { ...page.data[1].result, certifiedVersion: 2 ** 31 },
        };
        return { ...page, data: [page.data[0], invalid] };
      },
    );
    await expect(store.syncCycle(source)).rejects.toThrow(/out of range/i);
    expect(await data('proposal')).toEqual(submission);
    expect(await data('result')).toEqual([]);
    expect(await meta()).toMatchObject({
      ballot_id: null,
      etags: before.etags,
      last_success_at: before.last_success_at,
      last_error: 'Could not publish upstream data to PostgreSQL',
    });
    expect((await meta()).last_attempt_at.valueOf()).toBeGreaterThan(
      before.last_attempt_at.valueOf(),
    );

    await store.syncCycle(source);
    const linked = await data('proposal');
    const results = await data('result');
    const successful = await meta();
    expect(linked).toHaveLength(2);
    expect(linked.every((row) => row.ballot_proposal_id)).toBe(true);
    expect(results).toHaveLength(2);
    expect(results.every((row) => row.state === 'certified')).toBe(true);
    const getBallot = ekklesia.getBallot.bind(ekklesia);
    vi.spyOn(ekklesia, 'getBallot').mockImplementationOnce(async (...args) => {
      const read = await getBallot(...args);
      return { ...read, data: { ...read.data, status: 'pending' as const } };
    });
    await expect(store.syncCycle(source)).rejects.toThrow(/missing/i);
    expect(await meta()).toMatchObject({
      last_success_at: successful.last_success_at,
      etags: successful.etags,
    });
    expect(await data('proposal')).toEqual(linked);
    expect(await data('result')).toEqual(results);
    await store.syncCycle(source);
    expect(await data('proposal')).toEqual(linked);
    expect(await data('result')).toEqual(results);
    expect((await meta()).last_success_at.valueOf()).toBeGreaterThan(
      successful.last_success_at.valueOf(),
    );
    expect(
      (
        await db.query(`SELECT record FROM funding_cycles WHERE slug = '2026'`)
      )[0].record.state,
    ).toBe('open');
  });
});

it('ignores queued proposal work when unset', async () => {
  vi.stubEnv('BUDGET_UPSTREAM_SYNC_ENABLED', undefined);
  const run = vi.fn(),
    add = vi.fn(),
    report = vi.fn();
  const result = await new BudgetUpstreamSyncWorker(
    { run } as never,
    { add } as never,
    { report } as never,
  ).process({ progress: 0 } as never);
  expect(result).toEqual({ skipped: 'switched-off' });
  expect(run).not.toHaveBeenCalled();
  expect(add).not.toHaveBeenCalled();
  expect(report).not.toHaveBeenCalled();
});
