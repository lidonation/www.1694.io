import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { bech32 } from 'bech32';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { readBudgetBallotActivity } from './budget-ballot-activity';

const url = process.env.FUNDING_TEST_DATABASE_URL;
describe.skipIf(!url)('Ekklesia ballot activity', () => {
  const schema = `ballot_activity_${randomUUID().replaceAll('-', '')}`;
  const hash = 'ab'.repeat(28);
  const other = 'cd'.repeat(28);
  const drep = bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`22${hash}`, 'hex')),
  );
  let admin: DataSource, db: DataSource;

  const seed = async (
    cycle: string,
    ballotId: string,
    year: number,
    proposals: { id: string; draft?: boolean }[],
    votes: [string, string][],
    frozen: boolean,
  ) => {
    await db.query(
      `INSERT INTO budget_upstream_source (group_slug,cycle_slug,ballot_id,ballot_voting,etags)
      VALUES ('intersect',$1,$2,$3,$4)`,
      [
        cycle,
        ballotId,
        {
          start: `${year}-05-26T12:00:00.000Z`,
          end: `${year}-06-12T12:00:00.000Z`,
        },
        {
          ballot: {
            f: { data: { _id: ballotId, title: `Budget ballot ${year}` } },
          },
        },
      ],
    );
    for (const { id, draft } of proposals)
      await db.query(
        `INSERT INTO budget_upstream_proposal (group_slug,cycle_slug,ballot_proposal_id,payload,read_at)
        VALUES ('intersect',$1,$2,$3,now())`,
        [
          cycle,
          id,
          draft ? { draft: true } : { ballot: { title: id, status: 'active' } },
        ],
      );
    for (const [key, proposal] of votes)
      await db.query(
        `INSERT INTO budget_upstream_voter_vote (group_slug,cycle_slug,ballot_id,drep_id,proposal_id,vote,voting_power,read_at)
        VALUES ('intersect',$1,$2,$3,$4,$5,1,now())`,
        [
          cycle,
          ballotId,
          key,
          proposal,
          JSON.stringify([{ id: 'yes', label: 'Yes' }]),
        ],
      );
    if (frozen)
      await db.query(
        `UPDATE budget_upstream_source SET frozen_at = now() WHERE cycle_slug = $1`,
        [cycle],
      );
  };

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    try {
      await new FundingGroups1796175000000().up(runner);
      await new BudgetUpstreamStorage1797001009000().up(runner);
      await new BudgetUpstreamVoterSync1797001010000().up(runner);
    } finally {
      await runner.release();
    }
    const ids = ['a', 'b', 'c', 'd'].map((c) => c.repeat(24));
    await seed(
      '2025-cardano-budget',
      'ballot2025',
      2025,
      [...ids.slice(0, 3).map((id) => ({ id })), { id: ids[3], draft: true }],
      [
        [`hex:${hash}`, ids[0]],
        [`hex:${hash}`, ids[1]],
        [`hex:${other}`, ids[0]],
        ['id:some-alias', ids[0]],
      ],
      true,
    );
    await seed(
      'cardano-budget-2026',
      'ballot2026',
      2026,
      [{ id: 'e'.repeat(24) }],
      [[`hex:${hash}`, 'e'.repeat(24)]],
      false,
    );
  });

  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  test('one entry per DRep per frozen ballot, dated at close, counting published proposals', async () => {
    const rows = await readBudgetBallotActivity(db, drep, 100);
    expect(rows).toEqual([
      {
        id: `ballot2025:hex:${hash}`,
        drepId: drep,
        ballotId: 'ballot2025',
        title: 'Budget ballot 2025',
        closesAt: '2025-06-12T12:00:00.000Z',
        voted: 2,
        total: 3,
        cycleHref:
          '/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget',
      },
    ]);
  });

  test('the unfiltered read leaves out undecodable aliases and unfrozen seasons', async () => {
    const rows = await readBudgetBallotActivity(db, undefined, 100);
    expect(rows.map((row) => [row.id, row.voted])).toEqual([
      [`ballot2025:hex:${hash}`, 2],
      [`ballot2025:hex:${other}`, 1],
    ]);
  });

  test('honours the row limit', async () => {
    expect(await readBudgetBallotActivity(db, undefined, 1)).toHaveLength(1);
  });

  test('reads a full season without grouping every vote by the ballot documents', async () => {
    const cycle = 'scale-budget';
    const proposals = 60;
    const voters = 800;
    const document = 'x'.repeat(2048);
    await db.query(
      `INSERT INTO funding_cycles (group_slug, slug, position, start_date, end_date, record)
      SELECT 'intersect', $1, 99, '2027-01-01', '2027-12-31',
        jsonb_build_object('label', 'Scale', 'notes', jsonb_agg($2::text))
      FROM generate_series(1, 64)`,
      [cycle, document],
    );
    await db.query(
      `INSERT INTO budget_upstream_source (group_slug,cycle_slug,ballot_id,ballot_voting,etags)
      SELECT 'intersect', $1, 'ballot-scale', '{"end":"2027-06-12T12:00:00Z"}'::jsonb,
        jsonb_build_object('ballot', jsonb_object_agg('e' || n, jsonb_build_object('data',
          jsonb_build_object('_id', CASE WHEN n = 1 THEN 'ballot-scale' ELSE 'other' || n END,
            'title', 'Scale ballot', 'body', $2::text))))
      FROM generate_series(1, 256) n`,
      [cycle, document],
    );
    await db.query(
      `INSERT INTO budget_upstream_proposal (group_slug,cycle_slug,ballot_proposal_id,payload,read_at)
      SELECT 'intersect', $1, lpad(n::text, 24, '0'),
        jsonb_build_object('ballot', jsonb_build_object('status', 'active', 'body', $2::text)), now()
      FROM generate_series(1, $3::int) n`,
      [cycle, document, proposals],
    );
    await db.query(
      `INSERT INTO budget_upstream_voter_vote (group_slug,cycle_slug,ballot_id,drep_id,proposal_id,vote,voting_power,read_at)
      SELECT 'intersect', $1, 'ballot-scale', 'hex:' || lpad(to_hex(d), 56, '0'), lpad(p::text, 24, '0'),
        '[{"id":"yes"}]'::jsonb, 1, now()
      FROM generate_series(1, $2::int) d, generate_series(1, $3::int) p`,
      [cycle, voters, proposals],
    );
    await db.query(
      `UPDATE budget_upstream_source SET frozen_at = now() WHERE cycle_slug = $1`,
      [cycle],
    );
    await db.query('ANALYZE');

    const started = performance.now();
    const rows = await readBudgetBallotActivity(db, undefined, voters + 10);
    const elapsed = performance.now() - started;

    expect(rows.filter((row) => row.ballotId === 'ballot-scale')).toHaveLength(
      voters,
    );
    expect(rows[0]).toMatchObject({
      title: 'Scale ballot',
      voted: proposals,
      total: proposals,
    });
    expect(elapsed).toBeLessThan(1500);
  }, 120_000);
});
