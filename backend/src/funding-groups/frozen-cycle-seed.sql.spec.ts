import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FrozenIntersectCycles1797001015000 } from '../migrations/1797001015000-FrozenIntersectCycles';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { FundingGroupsService } from './funding-groups.service';
import { SyncedProposalsReader } from '../actions-proposals/synced-proposals.reader';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { BudgetCycleSnapshots1796217000000 } from '../migrations/1796217000000-BudgetCycleSnapshots';
import { BudgetCloseFromGateway1796425500000 } from '../migrations/1796425500000-BudgetCloseFromGateway';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { BudgetUpstreamFreeze1797001012000 } from '../migrations/1797001012000-BudgetUpstreamFreeze';
import {
  freezeFingerprint,
  renderFrozenCycleSeed,
  type FrozenCycleSeed,
} from './frozen-cycle-seed.contract';
import { loadFrozenCycle, readFrozenCycle } from './frozen-cycle-seed';

const url = process.env.FUNDING_TEST_DATABASE_URL;
describe.skipIf(!url)('frozen cycle seed replay', () => {
  const schema = `frozen_seed_${randomUUID().replaceAll('-', '')}`;
  const at = '2026-06-19T15:47:55.123456Z';
  const seed: FrozenCycleSeed = {
    format: 1,
    group: 'intersect',
    cycle: 'replay-test',
    ballot: 'ballot',
    submittedNotImported: 0,
    certification: {
      basis: 'certified',
      at,
      snapshot: 'snapshot',
      version: 1,
      fingerprint: '',
      powers: 'historical',
    },
    source: {
      module_vote_id: null,
      module_vote_slug: null,
      ballot_voting: {
        status: 'closed',
        start: null,
        end: at,
        proposalCount: 1,
      },
      frozen_at: at,
      last_success_at: at,
    },
    proposals: [
      {
        module_proposal_id: null,
        ballot_proposal_id: 'p',
        payload: {},
        content_hash: null,
        withdrawn: false,
        upstream_updated_at: at,
        read_at: at,
      },
    ],
    results: [
      {
        ballot_proposal_id: 'p',
        options: { count: 1, votingPower: '9007199254740993' },
        participation: {},
        certified_at: at,
        certified_snapshot_id: 'snapshot',
        certified_version: 1,
        read_at: at,
      },
    ],
    votes: [
      {
        drep_id: 'id:drep',
        proposal_id: 'p',
        vote: ['yes'],
        voting_power: '9007199254740993',
        read_at: at,
      },
    ],
  };
  seed.certification.fingerprint = freezeFingerprint(seed);
  let admin: DataSource;
  let db: DataSource;

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      schema,
      extra: { options: `-c search_path=${schema}` },
      migrations: [
        FundingGroups1796175000000,
        CycleProposalLists1796202000000,
        BudgetCycleSnapshots1796217000000,
        BudgetCloseFromGateway1796425500000,
        BudgetUpstreamStorage1797001009000,
        BudgetUpstreamVoterSync1797001010000,
        BudgetUpstreamFreeze1797001012000,
      ],
    }).initialize();
    await db.runMigrations();
    await db.query(
      `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record) VALUES ('intersect','replay-test',0,'2026-01-01','2026-06-19','{"state":"open"}');`,
    );
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('migrates both real artifacts with exact bytes, fingerprints and public projections without powers', async () => {
    const migration = new FrozenIntersectCycles1797001015000();
    const apply = () =>
      db.transaction(async (tx) => migration.up(tx.queryRunner));
    await apply();
    for (const [file, count, matches, votes, fingerprint] of [
      [
        'upstream-intersect-2025-cardano-budget-2025-05-08.json',
        194,
        39,
        25035,
        '7844c66d2be310a74ac26c19dc8fd346765f0c51e63179c151c42826100daa37',
      ],
      [
        'upstream-intersect-cardano-budget-2026-2026-06-19.json',
        69,
        11,
        6244,
        'cd124e2eb7630f4972a6938fc67f85925e8517ec73ac31169bc581bf754e64f8',
      ],
    ] as const) {
      const bytes = readFileSync(join(__dirname, 'data', file), 'utf8');
      const artifact = JSON.parse(bytes) as FrozenCycleSeed;
      const replay = await readFrozenCycle(
        db,
        artifact.group,
        artifact.cycle,
        0,
      );
      expect(renderFrozenCycleSeed(replay)).toBe(bytes);
      expect(replay.certification.fingerprint).toBe(fingerprint);
      expect(replay.proposals).toHaveLength(count);
      expect(replay.results).toHaveLength(count);
      expect(replay.votes).toHaveLength(votes);
      expect(replay.certification.powers).toBe('historical');
      const { cycle } = await new FundingGroupsService(db).findCycle(
        artifact.group,
        artifact.cycle,
      );
      const projection = await new SyncedProposalsReader(db).read(
        artifact.group,
        cycle,
        cycle.proposalList.rows,
      );
      expect(projection.rows).toHaveLength(count);
      expect(projection.rows.filter((row) => row.action !== null)).toHaveLength(
        matches,
      );
      expect(projection.skipped).toBe(0);
    }
    const before: unknown = await db.query(
      'SELECT * FROM budget_upstream_source ORDER BY cycle_slug',
    );
    await migration.down();
    await apply();
    expect(
      await db.query(
        'SELECT * FROM budget_upstream_source ORDER BY cycle_slug',
      ),
    ).toEqual(before);
    expect(await db.query('SELECT * FROM budget_cycle_close')).toEqual([]);
  }, 60_000);

  it('refuses tampering and pre-existing live rows, then replays exact bytes only once', async () => {
    const apply = (input: unknown) =>
      db.transaction((tx) => loadFrozenCycle(tx, input));
    const tampered = structuredClone(seed);
    tampered.results[0].options = { count: 2, votingPower: '9007199254740993' };
    await expect(apply(tampered)).rejects.toThrow(/fingerprint/i);
    expect(
      await db.query(
        "SELECT * FROM budget_upstream_source WHERE cycle_slug='replay-test'",
      ),
    ).toEqual([]);
    await db.query(`INSERT INTO budget_upstream_source(group_slug,cycle_slug,ballot_id) VALUES ('intersect','replay-test','ballot');
      INSERT INTO budget_upstream_proposal(group_slug,cycle_slug,ballot_proposal_id,payload,read_at) VALUES ('intersect','replay-test','p','{}',now());`);
    await expect(apply(seed)).rejects.toThrow(/unfrozen rows/i);
    await db.query(
      "DELETE FROM budget_upstream_proposal WHERE cycle_slug='replay-test'",
    );
    expect(await apply(seed)).toBe(true);
    const replay = await readFrozenCycle(db, seed.group, seed.cycle, 0);
    expect(renderFrozenCycleSeed(replay)).toBe(renderFrozenCycleSeed(seed));
    expect(await apply(seed)).toBe(false);
    tampered.certification.fingerprint = freezeFingerprint(tampered);
    await expect(apply(tampered)).rejects.toThrow(/fingerprint/i);
    expect(await db.query('SELECT * FROM budget_cycle_close')).toEqual([]);
    await expect(
      db.query('DELETE FROM budget_upstream_proposal'),
    ).rejects.toThrow(/immutable/);
  });
});
