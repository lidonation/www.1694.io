import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import details from '../funding-groups/data/proposal-details-2026-11-19.json';
import { TreasuryActionMatches1798380000000 } from '../migrations/1798380000000-TreasuryActionMatches';
import { readActionTracking } from './action-tracking.reader';
import enacted from './data/enacted-withdrawals-2026-12-27.fixture.json';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const intersect2025 =
  '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619';
const intersect2026 =
  '51486a2f1496d4d3a688a9b111971aa9b731ed045d900b601345ca4e';
const unseen = `${'f'.repeat(64)}#0`;
const idOf = (title: string) =>
  enacted.find((action) => action.title.startsWith(title)).actionId;

describe.skipIf(!url)('treasury action matches (#866, Postgres)', () => {
  const schema = `treasury_matches_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  const tracking = (ref: string, network = 'mainnet') =>
    readActionTracking(db, network, ref);
  const insert = async (row: Record<string, string | null>) => {
    const full = {
      network: 'mainnet',
      action_ref: unseen,
      tracking: 'project',
      instance_id: intersect2026,
      project_id: 'CTW-26-0099',
      evidence: 'Titles match.',
      reviewer: 'Reviewer',
      reviewed_on: '2026-12-28',
      ...row,
    };
    await db.query(
      `INSERT INTO treasury_action_matches(${Object.keys(full).join(',')})
       VALUES(${Object.keys(full)
         .map((_, n) => `$${n + 1}`)
         .join(',')})`,
      Object.values(full),
    );
  };

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    // The full migration chain, with the real registry, runs in cms-app-models.sql.spec.ts.
    await db.query(`CREATE TABLE entities(id text PRIMARY KEY, slug text NOT NULL);
      CREATE TABLE entity_details(entity_id text, field text, value jsonb);
      INSERT INTO entities VALUES('ent_input_output','input-output'),('ent_tweag','tweag');
      INSERT INTO entity_details VALUES('ent_input_output','name','"Input Output"'),('ent_tweag','name','"Tweag"')`);
    await new TreasuryActionMatches1798380000000().up(db.createQueryRunner());
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.destroy();
  });

  it('gives all 70 enacted withdrawals exactly one kind of tracking', async () => {
    expect(enacted).toHaveLength(70);
    const states: Record<string, number> = {};
    for (const { actionId } of enacted) {
      const { state } = await tracking(actionId);
      states[state] = (states[state] ?? 0) + 1;
    }
    expect(states).toEqual({ project: 60, contract: 8, wallet: 2 });
  });

  it('keeps the 52 projects matched before the table, on the same actions', async () => {
    const before = details.flatMap(({ id, cycle, detail }) =>
      detail.contracts.map((contract: { id: string }) => [
        id,
        cycle === 'cardano-budget-2026' ? intersect2026 : intersect2025,
        contract.id,
      ]),
    );
    const moved = await db.query<
      { action_ref: string; instance_id: string; project_id: string }[]
    >(
      `SELECT action_ref,instance_id,project_id FROM treasury_action_matches WHERE reviewer='1694.io research'`,
    );
    const keys = (rows: string[][]) => rows.map((r) => r.join('|')).sort();
    expect(
      keys(moved.map((m) => [m.action_ref, m.instance_id, m.project_id])),
    ).toEqual(keys(before));
    expect(new Set(moved.map((m) => m.project_id)).size).toBe(52);
  });

  it('reads one action with several projects, and one project shared by several actions', async () => {
    const vendor = { slug: 'input-output', name: 'Input Output' };
    expect(
      await tracking(idOf('IO: Cardano High Assurance Technical')),
    ).toEqual({
      state: 'project',
      matches: ['CTW-26-0005', 'CTW-26-0005-2of2'].map((projectId) => ({
        instanceId: intersect2026,
        projectId,
        vendor,
      })),
    });
    const shared = await db.query<unknown[]>(
      `SELECT DISTINCT action_ref FROM treasury_action_matches WHERE project_id=$1`,
      ['EC-0006-25,EC-0007-25,EC-0010-25'],
    );
    expect(shared).toHaveLength(3);
  });

  it('marks contract-level and ordinary-wallet withdrawals without a project', async () => {
    const amaru = await tracking(idOf('Amaru Treasury Withdrawal 2026'));
    expect(amaru.state).toBe('contract');
    expect(amaru.matches).toHaveLength(5);
    expect(amaru.matches.every((m) => m.projectId === null)).toBe(true);
    expect(await tracking(idOf("Withdraw ₳11,070,323 for TWEAG's"))).toEqual({
      state: 'contract',
      matches: [
        {
          instanceId: intersect2025,
          projectId: null,
          vendor: { slug: 'tweag', name: 'Tweag' },
        },
      ],
    });
    for (const title of ['Cardano x Draper Dragon', 'Eternl: Path to'])
      expect(await tracking(idOf(title))).toEqual({
        state: 'wallet',
        matches: [{ instanceId: null, projectId: null, vendor: null }],
      });
  });

  it('shows a withdrawal nobody reviewed, or only suggested, as unmatched', async () => {
    const unmatched = { state: 'unmatched', matches: [] };
    expect(await tracking(unseen)).toEqual(unmatched);
    await insert({ reviewer: null, reviewed_on: null });
    expect(await tracking(unseen)).toEqual(unmatched);
    await db.query(
      `UPDATE treasury_action_matches SET reviewer='Reviewer',reviewed_on='2026-12-28' WHERE action_ref=$1`,
      [unseen],
    );
    expect((await tracking(unseen)).state).toBe('project');
    expect(await tracking(unseen, 'preview')).toEqual(unmatched);
  });

  it.each(['EX-000-01', 'EX-000-02', '12345'])(
    'refuses the test project %s, even as a suggestion',
    async (project_id) => {
      await expect(
        insert({ project_id, reviewer: null, reviewed_on: null }),
      ).rejects.toThrow('treasury_match_not_a_test');
    },
  );

  it('refuses a second kind of tracking, a duplicate, and a half-recorded review', async () => {
    const action_ref = idOf('IO: Hydra');
    await expect(
      insert({ action_ref, tracking: 'contract', project_id: null }),
    ).rejects.toThrow('one reviewed kind of tracking');
    await expect(
      insert({ action_ref, project_id: 'CTW-26-0023' }),
    ).rejects.toThrow('treasury_match_once');
    await expect(insert({ action_ref, reviewed_on: null })).rejects.toThrow(
      'check constraint',
    );
  });
});
