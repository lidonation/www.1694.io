import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { CertifiedBudgetSnapshotReader } from '../../../backend/src/actions-proposals/certified-budget-snapshot.reader';
import { EkklesiaResultsReader } from '../../../backend/src/actions-proposals/ekklesia-results.reader';
import { FundingGroupsService } from '../../../backend/src/funding-groups/funding-groups.service';
import { FundingGroups1796175000000 } from '../../../backend/src/migrations/1796175000000-FundingGroups';
import { BudgetCycleSnapshots1796217000000 } from '../../../backend/src/migrations/1796217000000-BudgetCycleSnapshots';
import { BudgetCloseFromGateway1796425500000 } from '../../../backend/src/migrations/1796425500000-BudgetCloseFromGateway';
import { BudgetUpstreamStorage1797001009000 } from '../../../backend/src/migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../../../backend/src/migrations/1797001010000-BudgetUpstreamVoterSync';
import { BudgetUpstreamFreeze1797001012000 } from '../../../backend/src/migrations/1797001012000-BudgetUpstreamFreeze';
import { BudgetUpstreamAlerts1797001014000 } from '../../../backend/src/migrations/1797001014000-BudgetUpstreamAlerts';
import { BudgetSyncAlertService } from './budget-sync-alert.service';
import ballot from '../../../backend/test/fixtures/ekklesia/2026-ballot.json';
import proposals from '../../../backend/test/fixtures/ekklesia/2026-proposals.json';
import moduleProposals from '../../../backend/test/fixtures/ekklesia/module-proposals.json';
import voter from '../../../backend/test/fixtures/ekklesia/voter.json';
import { RequestBudget } from '../blockfrost/request-budget';
import { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import { ProposalModuleClient } from '../budget-upstream/proposal-module.client';
import { BudgetUpstreamVotersStore } from '../budget-upstream-voters/budget-upstream-voters.store';
import { BudgetUpstreamSyncStore } from './budget-upstream-sync.store';
import { CertifiedFreezeStore } from './certified-freeze.store';
import { ClosePowersReader } from './close-powers.reader';

const alertConfig = new ConfigService({
  BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL: '',
});
const url = process.env.BUDGET_TEST_DATABASE_URL;
const schema = `upstream_freeze_${randomUUID().replaceAll('-', '')}`;
const admin = new DataSource({ type: 'postgres', url });
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});

beforeAll(async () => {
  if (!url) return;
  await admin.initialize();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await db.initialize();
  await db.transaction(async ({ queryRunner }) => {
    await new FundingGroups1796175000000().up(queryRunner);
    await new BudgetCycleSnapshots1796217000000().up(queryRunner);
    await new BudgetCloseFromGateway1796425500000().up(queryRunner);
    await new BudgetUpstreamStorage1797001009000().up(queryRunner);
    await new BudgetUpstreamVoterSync1797001010000().up(queryRunner);
    const migration = new BudgetUpstreamFreeze1797001012000();
    await migration.up(queryRunner);
    await migration.down(queryRunner);
    await migration.up(queryRunner);
    const alerts = new BudgetUpstreamAlerts1797001014000();
    await alerts.up(queryRunner);
    await alerts.down(queryRunner);
    await alerts.up(queryRunner);
  });
});

afterAll(async () => {
  if (db.isInitialized) await db.destroy();
  if (admin.isInitialized) {
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.destroy();
  }
});

it.runIf(Boolean(url))(
  'replays 2026, refusing incomplete and mixed results, sealing exact results and votes once',
  async () => {
    const key = { group_slug: 'intersect', cycle_slug: 'freeze-fixture' };
    const [template] = await db.query(
      `SELECT record FROM funding_cycles WHERE group_slug='intersect' LIMIT 1`,
    );
    await db.query(
      `INSERT INTO funding_cycles VALUES ('intersect',$1,99,'2026-01-01','2026-12-31',$2)`,
      [key.cycle_slug, JSON.stringify({ ...template.record, state: 'open' })],
    );
    await db.query(
      `INSERT INTO budget_upstream_source (group_slug,cycle_slug,module_vote_slug,ballot_id) VALUES ('intersect',$1,'fixture',$2)`,
      [key.cycle_slug, ballot._id],
    );
    let phase: 'uncertified' | 'mixed' | 'certified' | 'recertified' =
      'uncertified';
    const page = (data: unknown[]) => ({
      data,
      pagination: { page: 1, limit: 100, total: data.length, totalPages: 1 },
    });
    const fetch = vi.fn<typeof globalThis.fetch>(async (url) => {
      const { pathname } = new URL(String(url));
      if (pathname.endsWith(`/ballots/${ballot._id}`))
        return Response.json(ballot);
      if (pathname.endsWith(`/ballots/${ballot._id}/proposals`))
        return Response.json(
          page(
            proposals.data.map((proposal, index) => {
              const result = { ...proposal.result };
              if (phase === 'uncertified') result.certifiedAt = null;
              if (phase === 'mixed' && index)
                result.certifiedSnapshotId = 'other';
              if (phase === 'recertified') result.certifiedVersion += 1;
              return { ...proposal, result };
            }),
          ),
        );
      if (pathname.endsWith('/votes/fixture'))
        return Response.json({
          _id: ballot.proposalSource.externalBallotId,
          slug: 'fixture',
          title: '2026 fixture',
        });
      if (pathname.endsWith('/proposals'))
        return Response.json({
          data: moduleProposals.data,
          meta: {
            page: 1,
            total: moduleProposals.data.length,
            hasNextPage: false,
          },
        });
      if (pathname.endsWith('/voters'))
        return Response.json(
          page([
            {
              userId: voter.userId,
              lastVoteAt: ballot.votePeriodEnd.replace('12:00', '11:00'),
            },
          ]),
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
    const readPowers = vi
      .spyOn(powers, 'read')
      .mockRejectedValue(new Error('gateway down'));
    const freeze = new CertifiedFreezeStore(db, ekklesia, powers);
    const sync = new BudgetUpstreamSyncStore(
      db,
      new ProposalModuleClient(config, fetch),
      ekklesia,
      freeze,
    );
    const voters = new BudgetUpstreamVotersStore(db, ekklesia, freeze);
    await sync.run();
    expect(await freeze.freeze(key)).toBe(false);
    phase = 'mixed';
    await expect(sync.run()).rejects.toThrow('Mixed Ekklesia certification');
    expect(
      await db.query('SELECT last_error FROM budget_upstream_source'),
    ).toEqual([
      { last_error: expect.stringContaining('Mixed Ekklesia certification') },
    ]);
    phase = 'certified';
    await sync.run();
    expect(await freeze.freeze(key)).toBe(false);
    expect(readPowers).not.toHaveBeenCalled();
    // A catalogue import holds the cycle row, then asks for the source row. The freeze
    // must queue behind it in the same lock order rather than deadlock.
    const importer = db.createQueryRunner();
    await importer.connect();
    await importer.startTransaction();
    await importer.query(
      'SELECT 1 FROM funding_cycles WHERE group_slug=$1 AND slug=$2 FOR UPDATE',
      [key.group_slug, key.cycle_slug],
    );
    const freezing = voters.run();
    await vi.waitFor(
      async () =>
        expect(
          await admin.query(
            `SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock'
            AND query LIKE '%FROM funding_cycles WHERE group_slug=$1 AND slug=$2 FOR UPDATE%'`,
          ),
        ).toHaveLength(1),
      { timeout: 5_000, interval: 25 },
    );
    await importer.query(
      'SELECT 1 FROM budget_upstream_source WHERE group_slug=$1 AND cycle_slug=$2 FOR UPDATE',
      [key.group_slug, key.cycle_slug],
    );
    await importer.commitTransaction();
    await importer.release();
    await freezing;
    expect(readPowers).toHaveBeenCalledOnce();
    const [frozen] = await db.query(
      'SELECT frozen_at, certification FROM budget_upstream_source',
    );
    expect(frozen).toMatchObject({
      frozen_at: expect.any(Date),
      certification: {
        fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
        version: 1,
        powers: 'powers_missing',
      },
    });
    const groups = new FundingGroupsService(
      db,
      undefined,
      new CertifiedBudgetSnapshotReader(db),
    );
    expect(
      (await groups.findCycle('intersect', key.cycle_slug)).cycle,
    ).toMatchObject({
      state: 'closed',
      snapshot: {
        source: 'ekklesia',
        fingerprint: frozen.certification.fingerprint,
      },
    });
    const results = new EkklesiaResultsReader(db);
    const tally = await results.tally(proposals.data[0]._id);
    expect(tally.options).toEqual(
      proposals.data[0].result.certifiedResults.map(
        ({ label, count, votingPower }) => ({
          label,
          count,
          votingPower: String(votingPower),
        }),
      ),
    );
    expect(
      await db.query(
        `SELECT options->'results' AS results FROM budget_upstream_result WHERE ballot_proposal_id=$1`,
        [proposals.data[0]._id],
      ),
    ).toEqual([{ results: proposals.data[0].result.certifiedResults }]);
    expect(
      await db.query(
        'SELECT count(*)::int AS count FROM budget_upstream_voter_vote',
      ),
    ).toEqual([{ count: 2 }]);
    for (const table of [
      'budget_upstream_proposal',
      'budget_upstream_result',
      'budget_upstream_voter_vote',
    ]) {
      await expect(
        db.query(`UPDATE ${table} SET read_at=now()`),
      ).rejects.toThrow('immutable');
      await expect(db.query(`DELETE FROM ${table}`)).rejects.toThrow(
        'immutable',
      );
    }
    expect(await freeze.freeze(key)).toBe(false);
    const alerts = new BudgetSyncAlertService(db, alertConfig);
    const logger = vi
      .spyOn(alerts['logger'], 'error')
      .mockImplementation(() => {});
    await alerts.report();
    expect(logger).not.toHaveBeenCalled();
    phase = 'recertified';
    await sync.run();
    await sync.run();
    await Promise.all([alerts.report(), alerts.report()]);
    expect(logger).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('re-certified'),
    );
    expect(
      await db.query(
        `SELECT observed_version FROM budget_upstream_recertification`,
      ),
    ).toEqual([{ observed_version: 2 }]);
    expect(
      await db.query(
        'SELECT frozen_at, certification FROM budget_upstream_source',
      ),
    ).toEqual([frozen]);
    expect(await results.tally(proposals.data[0]._id)).toEqual(tally);
  },
);

it.runIf(Boolean(url))(
  'claims only a four-hour-stale alert, once per cycle per UTC day across replicas',
  async () => {
    await db.query(`INSERT INTO funding_cycles (group_slug,slug,position,start_date,end_date,record)
    SELECT 'intersect', slug, position, DATE '2026-01-01', DATE '2026-12-31', '{}'::jsonb
    FROM (VALUES ('stale',100), ('fresh',101), ('never',102), ('frozen',103)) AS fixtures(slug,position)`);
    await db.query(`INSERT INTO budget_upstream_source (group_slug,cycle_slug,module_vote_slug,last_success_at,frozen_at)
    VALUES ('intersect','stale','stale',now()-interval '4 hours',NULL),
    ('intersect','fresh','fresh',now()-interval '2 hours',NULL),
    ('intersect','frozen','frozen',now()-interval '4 hours',now()),
    ('intersect','never','never',NULL,NULL)`);
    const alerts = new BudgetSyncAlertService(db, alertConfig);
    const logger = vi
      .spyOn(alerts['logger'], 'error')
      .mockImplementation(() => {});
    await Promise.all([alerts.report(), alerts.report()]);
    expect(logger).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('intersect/stale'),
    );
    await db.query(
      `UPDATE budget_upstream_alert SET alert_day = alert_day - 1 WHERE cycle_slug = 'stale'`,
    );
    await alerts.report();
    expect(logger).toHaveBeenCalledTimes(2);

    // The observation committed just before midnight; the first check ran after.
    await db.query(`INSERT INTO budget_upstream_recertification
      (group_slug,cycle_slug,observed_day,observed_version)
      VALUES ('intersect','frozen',(now() AT TIME ZONE 'UTC')::date - 1,7)`);
    await Promise.all([alerts.report(), alerts.report()]);
    expect(logger).toHaveBeenCalledTimes(3);
    expect(logger).toHaveBeenLastCalledWith(
      expect.stringContaining(
        'intersect/frozen: Ekklesia re-certified (version 7)',
      ),
    );
    await alerts.report();
    expect(logger).toHaveBeenCalledTimes(3);
  },
);
