import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import details from '../funding-groups/data/proposal-details-2026-11-19.json';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { TreasuryActionMatches1798380000000 } from '../migrations/1798380000000-TreasuryActionMatches';
import { TreasuryVendorReview1798856400000 } from '../migrations/1798856400000-TreasuryVendorReview';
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
    await db.query(`CREATE TABLE entities(id text PRIMARY KEY, slug text NOT NULL,
        approved_claim_count int NOT NULL DEFAULT 0, active_wallet_link_count int NOT NULL DEFAULT 0);
      CREATE TABLE entity_details(entity_id text, field text, value jsonb);
      INSERT INTO entities VALUES('ent_input_output','input-output'),('ent_tweag','tweag');
      INSERT INTO entity_details VALUES('ent_input_output','name','"Input Output"'),('ent_tweag','name','"Tweag"')`);
    // What the real merge migration builds on, so a merged vendor is followed as in the registry.
    await db.query(`CREATE TABLE entity_records(id bigint PRIMARY KEY,entity_id text);
      CREATE TABLE entity_slugs(slug text PRIMARY KEY,entity_id text);
      CREATE FUNCTION entity_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'append-only'; END $$`);
    await new EntityMerges1796425500000().up(db.createQueryRunner());
    await new TreasuryActionMatches1798380000000().up(db.createQueryRunner());
    await new TreasuryVendorReview1798856400000().up(db.createQueryRunner());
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
  });

  it('names a vendor only once the vendor itself is reviewed', async () => {
    const ref = `${'e'.repeat(64)}#0`;
    const vendors = async () =>
      (await tracking(ref)).matches.map((m) => m.vendor?.slug ?? null);
    const set = (values: string) =>
      db.query(
        `UPDATE treasury_action_matches SET ${values} WHERE action_ref=$1`,
        [ref],
      );
    await insert({ action_ref: ref, vendor_entity_id: 'ent_input_output' });
    expect(await vendors()).toEqual([null]);
    await set(
      `vendor_evidence='Signed form.',vendor_reviewer='Reviewer',vendor_reviewed_on='2027-01-02'`,
    );
    expect(await vendors()).toEqual(['input-output']);
    await set('vendor_entity_id=NULL');
    expect(await vendors()).toEqual([null]);
  });

  it.each([
    { vendor_entity_id: 'ent_tweag', vendor_reviewer: 'Reviewer' },
    {
      vendor_entity_id: 'ent_tweag',
      vendor_reviewer: 'Reviewer',
      vendor_reviewed_on: '2027-01-02',
    },
    { vendor_evidence: 'The titles match.' },
  ])('refuses the vendor review %o', async (row) => {
    await expect(insert({ project_id: 'CTW-26-0098', ...row })).rejects.toThrow(
      'treasury_vendor_',
    );
  });

  it('gives the older code no suggested vendor to publish when it is reverted', async () => {
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    try {
      await runner.query(
        `UPDATE treasury_action_matches SET vendor_reviewer=NULL,vendor_reviewed_on=NULL WHERE vendor_entity_id='ent_tweag'`,
      );
      await new TreasuryVendorReview1798856400000().down(runner);
      const rows = (await runner.query(
        `SELECT DISTINCT vendor_entity_id AS id FROM treasury_action_matches WHERE vendor_entity_id IS NOT NULL`,
      )) as { id: string }[];
      expect(rows).toEqual([{ id: 'ent_input_output' }]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('gives no tracking off Mainnet, where no contract is read', async () => {
    for (const network of ['preview', 'preprod', undefined])
      expect(await readActionTracking(db, network, unseen)).toBeNull();
  });

  it('names the entry a merged vendor became', async () => {
    await db.query(`INSERT INTO entities VALUES('ent_modus','modus-create');
      INSERT INTO entity_details VALUES('ent_modus','name','"Modus Create"');
      INSERT INTO entity_records VALUES(1,'ent_modus');
      INSERT INTO entity_merges(entity_id,into_entity_id,record_id) VALUES('ent_tweag','ent_modus',1)`);
    const { matches } = await tracking(
      idOf("Withdraw ₳11,070,323 for TWEAG's"),
    );
    expect(matches.map((m) => m.vendor)).toEqual([
      { slug: 'modus-create', name: 'Modus Create' },
    ]);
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
