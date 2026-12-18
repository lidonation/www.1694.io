import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { CertifiedBudgetSnapshotReader } from '../../../backend/src/actions-proposals/certified-budget-snapshot.reader';
import { SyncedProposalsReader } from '../../../backend/src/actions-proposals/synced-proposals.reader';
import catalogue from '../../../backend/src/funding-groups/data/catalogue-v3.json';
import lists from '../../../backend/src/funding-groups/data/proposal-lists-2026-11-19.json';
import { FundingGroupsService } from '../../../backend/src/funding-groups/funding-groups.service';
import { seedFundingCatalogue } from '../../../backend/src/funding-groups/funding-groups.seed';
import { FundingGroups1796175000000 } from '../../../backend/src/migrations/1796175000000-FundingGroups';
import { BudgetCycleSnapshots1796217000000 } from '../../../backend/src/migrations/1796217000000-BudgetCycleSnapshots';
import { FundingDirectoryIdentity1796389800000 } from '../../../backend/src/migrations/1796389800000-FundingDirectoryIdentity';
import { BudgetCloseFromGateway1796425500000 } from '../../../backend/src/migrations/1796425500000-BudgetCloseFromGateway';
import { BudgetUpstreamStorage1797001009000 } from '../../../backend/src/migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../../../backend/src/migrations/1797001010000-BudgetUpstreamVoterSync';
import { BudgetUpstreamFreeze1797001012000 } from '../../../backend/src/migrations/1797001012000-BudgetUpstreamFreeze';
import ballots2025 from '../../../backend/test/fixtures/ekklesia/backfill/2025-ballot-proposals.json';
import ballots2026 from '../../../backend/test/fixtures/ekklesia/backfill/2026-ballot-proposals.json';
import modules2026 from '../../../backend/test/fixtures/ekklesia/backfill/2026-module-proposals.json';
import ballot2025 from '../../../backend/test/fixtures/ekklesia/2025-ballot.json';
import ballot2026 from '../../../backend/test/fixtures/ekklesia/2026-ballot.json';
import moduleVote from '../../../backend/test/fixtures/ekklesia/module-vote.json';
import voter from '../../../backend/test/fixtures/ekklesia/voter.json';
import { RequestBudget } from '../blockfrost/request-budget';
import { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import { ProposalModuleClient } from '../budget-upstream/proposal-module.client';
import { BudgetUpstreamVotersStore } from '../budget-upstream-voters/budget-upstream-voters.store';
import { BudgetUpstreamBackfill } from './budget-upstream-backfill';
import { BudgetUpstreamSyncStore } from './budget-upstream-sync.store';
import { CertifiedFreezeStore } from './certified-freeze.store';
import { ClosePowersReader } from './close-powers.reader';

const url = process.env.BUDGET_TEST_DATABASE_URL;
const schema = `upstream_backfill_${randomUUID().replaceAll('-', '')}`;
const admin = new DataSource({ type: 'postgres', url });
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const y2025 = { group_slug: 'intersect', cycle_slug: '2025-cardano-budget' };
const y2026 = { group_slug: 'intersect', cycle_slug: 'cardano-budget-2026' };

beforeAll(async () => {
  if (!url) return;
  await admin.initialize();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await db.initialize();
  await db.transaction(async ({ queryRunner }) => {
    for (const migration of [
      new FundingGroups1796175000000(),
      new FundingDirectoryIdentity1796389800000(),
      new BudgetCycleSnapshots1796217000000(),
      new BudgetCloseFromGateway1796425500000(),
      new BudgetUpstreamStorage1797001009000(),
      new BudgetUpstreamVoterSync1797001010000(),
      new BudgetUpstreamFreeze1797001012000(),
    ])
      await migration.up(queryRunner);
  });
  await seedFundingCatalogue(db, catalogue);
  for (const list of lists)
    await db.query(
      `UPDATE funding_cycles SET record=record || jsonb_build_object('proposalList',$3::jsonb)
      WHERE group_slug=$1 AND slug=$2`,
      [list.group, list.cycle, JSON.stringify(list.proposalList)],
    );
});

afterAll(async () => {
  if (db.isInitialized) await db.destroy();
  if (admin.isInitialized) {
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.destroy();
  }
});

function page<T>(rows: T[], search: URLSearchParams) {
  const limit = Number(search.get('limit') ?? 100);
  const index = Number(search.get('page') ?? 1);
  return {
    data: rows.slice((index - 1) * limit, index * limit),
    pagination: {
      page: index,
      limit,
      total: rows.length,
      totalPages: Math.ceil(rows.length / limit),
    },
  };
}

function setup() {
  const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
    const { pathname, searchParams } = new URL(String(input));
    const proposals = {
      [ballot2025._id]: ballots2025,
      [ballot2026._id]: ballots2026,
    };
    for (const ballot of [ballot2025, ballot2026]) {
      if (pathname.endsWith(`/ballots/${ballot._id}`))
        return Response.json(ballot);
      if (pathname.endsWith(`/ballots/${ballot._id}/proposals`))
        return Response.json(page(proposals[ballot._id], searchParams));
    }
    if (pathname.endsWith(`/votes/${moduleVote.slug}`))
      return Response.json(moduleVote);
    if (pathname.endsWith('/proposals')) {
      const { data, pagination } = page(modules2026, searchParams);
      return Response.json({
        data,
        meta: {
          page: pagination.page,
          total: pagination.total,
          hasNextPage: pagination.page < pagination.totalPages,
        },
      });
    }
    if (pathname.endsWith('/voters'))
      return Response.json(
        page(
          [{ userId: voter.userId, lastVoteAt: '2026-06-29T13:21:26.982Z' }],
          searchParams,
        ),
      );
    if (pathname.endsWith(`/voters/${voter.userId}`))
      return Response.json(voter);
    throw new Error(`Unexpected fixture request: ${pathname}`);
  });
  const config = new ConfigService();
  const ekklesia = new EkklesiaClient(
    config,
    { acquire: async () => {}, defer: async () => {} },
    fetch,
  );
  const powers = new ClosePowersReader(config, new RequestBudget(config));
  const readPowers = vi.spyOn(powers, 'read');
  const freeze = new CertifiedFreezeStore(db, ekklesia, powers);
  const backfill = new BudgetUpstreamBackfill(
    db,
    new BudgetUpstreamSyncStore(
      db,
      new ProposalModuleClient(config, fetch),
      ekklesia,
    ),
    new BudgetUpstreamVotersStore(db, ekklesia, freeze),
    freeze,
  );
  return { fetch, readPowers, backfill, freeze };
}

it.runIf(Boolean(url))(
  'backfills both closed Intersect cycles through the freeze path once, without recording powers',
  async () => {
    // The v3 catalogue import opens both sources without touching cycle state.
    expect(
      await db.query(
        `SELECT cycle_slug, module_vote_slug, ballot_id, frozen_at FROM budget_upstream_source ORDER BY cycle_slug`,
      ),
    ).toEqual([
      {
        cycle_slug: '2025-cardano-budget',
        module_vote_slug: null,
        ballot_id: ballot2025._id,
        frozen_at: null,
      },
      {
        cycle_slug: 'cardano-budget-2026',
        module_vote_slug: 'cardano-budget-2026',
        ballot_id: ballot2026._id,
        frozen_at: null,
      },
    ]);
    const { fetch, readPowers, backfill, freeze } = setup();
    const seal = freeze.freeze.bind(freeze);
    const first = vi
      .spyOn(freeze, 'freeze')
      .mockImplementationOnce(async (cycle) => {
        expect(cycle).toEqual(y2025);
        const id = ballots2025[0]._id;
        const [original] = await db.query<{ options: object }[]>(
          `SELECT options FROM budget_upstream_result WHERE ballot_proposal_id=$1`,
          [id],
        );
        for (const path of ['{results,1}', '{resultsByGroup,drep,results,1}']) {
          await db.query(
            `UPDATE budget_upstream_result SET options=$2::jsonb #- $3::text[] WHERE ballot_proposal_id=$1`,
            [id, JSON.stringify(original.options), path],
          );
          expect(await seal(cycle)).toBe(false);
        }
        await db.query(
          `UPDATE budget_upstream_result SET options=$2 WHERE ballot_proposal_id=$1`,
          [id, original.options],
        );
        // A catalogue edit during the voter pass must not turn a legacy freeze into a live close.
        const state = (value: string) =>
          db.query(
            `UPDATE funding_cycles SET record=jsonb_set(record,'{state}',to_jsonb($2::text))
         WHERE group_slug='intersect' AND slug=$1`,
            [cycle.cycle_slug, value],
          );
        await state('open');
        expect(await seal(cycle)).toBe(false);
        await state('closed');
        return seal(cycle);
      });
    const reports = await backfill.run([y2025, y2026]);
    expect(first).toHaveBeenCalledWith(y2025);
    const votes = (ballot: string) =>
      voter.votes.find(({ _id }) => _id === ballot)?.proposals.length;
    expect(reports).toEqual([
      {
        cycle: 'intersect/2025-cardano-budget',
        frozen: true,
        sealedNow: true,
        basis: 'legacy-final',
        fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
        proposals: 194,
        ballotProposals: 194,
        results: 194,
        voters: 1,
        votes: votes(ballot2025._id),
        lastError: null,
      },
      {
        cycle: 'intersect/cardano-budget-2026',
        frozen: true,
        sealedNow: true,
        basis: 'certified',
        fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
        proposals: 69,
        ballotProposals: 69,
        results: 69,
        voters: 1,
        votes: votes(ballot2026._id),
        lastError: null,
      },
    ]);
    expect(readPowers).not.toHaveBeenCalled();
    expect(
      await db.query('SELECT count(*)::int AS count FROM budget_cycle_close'),
    ).toEqual([{ count: 0 }]);
    expect(
      await db.query(
        `SELECT cycle_slug, certification - 'fingerprint' AS certification FROM budget_upstream_source ORDER BY cycle_slug`,
      ),
    ).toEqual([
      {
        cycle_slug: '2025-cardano-budget',
        certification: {
          basis: 'legacy-final',
          source: 'final',
          resultsUpdatedAt: new Date(
            Math.max(
              ...ballots2025.map(({ result }) => Date.parse(result.updatedAt)),
            ),
          ).toISOString(),
          powers: 'historical',
        },
      },
      {
        cycle_slug: 'cardano-budget-2026',
        certification: {
          basis: 'certified',
          snapshot: ballots2026[0].result.certifiedSnapshotId,
          version: 1,
          at: expect.any(String),
          powers: 'historical',
        },
      },
    ]);

    const groups = new FundingGroupsService(
      db,
      undefined,
      new CertifiedBudgetSnapshotReader(db),
    );
    expect(
      (await groups.findCycle('intersect', y2025.cycle_slug)).cycle,
    ).toMatchObject({
      state: 'closed',
      snapshot: {
        source: 'ekklesia',
        basis: 'legacy-final',
        powers: 'historical',
        fingerprint: reports[0].fingerprint,
      },
    });
    // The list's submittedNotImported is the reader's skipped count once a cycle is frozen.
    const reader = new SyncedProposalsReader(db);
    for (const [cycle, total, onchain, state] of [
      [y2025.cycle_slug, 194, 39, 'historical-final'],
      [y2026.cycle_slug, 69, 11, 'certified'],
    ] as const) {
      const record = (await groups.findCycle('intersect', cycle)).cycle;
      const read = await reader.read(
        'intersect',
        record,
        record.proposalList?.rows ?? [],
      );
      expect(read.source?.frozen_at).toEqual(expect.any(Date));
      expect(read.skipped).toBe(0);
      expect(read.rows).toHaveLength(total);
      const linked = read.rows.filter((row) => row.action && row.upstream);
      expect(linked).toHaveLength(onchain);
      expect(read.rows.filter((row) => row.action)).toHaveLength(onchain);
      expect(read.rows.every((row) => row.upstreamPoll?.state === state)).toBe(
        true,
      );
    }

    // A second run reads nothing and changes nothing.
    const calls = fetch.mock.calls.length;
    const sources = await db.query<unknown[]>(
      'SELECT * FROM budget_upstream_source ORDER BY cycle_slug',
    );
    expect(await backfill.run([y2025, y2026])).toEqual(
      reports.map((report) => ({ ...report, sealedNow: false })),
    );
    expect(fetch.mock.calls).toHaveLength(calls);
    expect(
      await db.query(
        'SELECT * FROM budget_upstream_source ORDER BY cycle_slug',
      ),
    ).toEqual(sources);
  },
);

it.runIf(Boolean(url))(
  'refuses an open cycle before reading anything, so a live close is never backfilled',
  async () => {
    const [template] = await db.query<{ record: object }[]>(
      `SELECT record FROM funding_cycles WHERE group_slug='intersect' AND slug=$1`,
      [y2026.cycle_slug],
    );
    await db.query(
      `INSERT INTO funding_cycles VALUES ('intersect','backfill-open',90,'2027-01-01','2027-12-31',$1)`,
      [JSON.stringify({ ...template.record, state: 'open' })],
    );
    await db.query(
      `INSERT INTO budget_upstream_source (group_slug,cycle_slug,module_vote_slug) VALUES ('intersect','backfill-open','next-season')`,
    );
    const { fetch, backfill } = setup();
    const open = { group_slug: 'intersect', cycle_slug: 'backfill-open' };
    await expect(backfill.run([y2025, open])).rejects.toThrow(
      'intersect/backfill-open is open; the backfill only reads cycles that are already closed',
    );
    await expect(
      backfill.run([{ group_slug: 'intersect', cycle_slug: 'missing' }]),
    ).rejects.toThrow('intersect/missing has no upstream source');
    expect(fetch).not.toHaveBeenCalled();
  },
);
