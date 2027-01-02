import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migratedDatabase } from '../../test/migrated-database';
import { ACTION_WORK_LINKS_SQL } from '../governance-core/treasury/action-work';
import { ProjectVendors1798857000000 } from '../migrations/1798857000000-ProjectVendors';
import matches from './data/action-matches-2026-12-27.json';
import vendors from './data/project-vendors-2027-01-02.json';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const key = (row: { instanceId: string; projectId: string | null }) =>
  `${row.instanceId}/${row.projectId}`;
/** Blink Labs' own contract: its one project has no ID on Sundae's site. */
const blinkLabs = 'd161c89f1123fac8043df44aeec0ca36b2a76e84df47592fe92980ac';

describe('the vendors of 2 January 2027 (#940)', () => {
  it('answers for each of the 68 tracked projects once, and for no test project', () => {
    const tracked = new Set(
      matches
        .filter((m) => m.tracking === 'project' || m.instanceId === blinkLabs)
        .map(key),
    );
    expect(tracked.size).toBe(68);
    expect(vendors.map(key).sort()).toEqual([...tracked].sort());
    for (const { projectId } of vendors)
      expect(['EX-000-01', 'EX-000-02', '12345']).not.toContain(projectId);
  });

  it('gives each a public source, and a reviewer or the reason why not', () => {
    for (const row of vendors) {
      expect(row.evidence, key(row)).toMatch(/https:\/\/.*read 2027-01-02\.$/);
      if (row.reviewer) expect(row.reviewedOn).toBe('2027-01-02');
      else
        expect(row.evidence).toMatch(
          /^Suggested only\. .*no public source says who .* We looked in/,
        );
    }
    expect(
      vendors.filter((row) => !row.reviewer).map((row) => row.projectId),
    ).toEqual(['EMI-0001a-25', 'EMI-0004-25']);
  });
});

describe.skipIf(!url)('the vendors in a migrated database (Postgres)', () => {
  let app: Awaited<ReturnType<typeof migratedDatabase>>;
  const query = <T>(sql: string, values?: unknown[]) =>
    app.db.query<T[]>(sql, values);
  beforeAll(async () => {
    app = await migratedDatabase(url, 'project_vendors');
  }, 120_000);
  afterAll(() => app?.drop());

  it('has a reviewed vendor for 66 of the 68 projects, the same under every withdrawal', async () => {
    const rows = await query<{ vendors: number; reviewed: boolean }>(
      `SELECT count(DISTINCT vendor_entity_id)::int AS vendors,bool_and(vendor_reviewer IS NOT NULL) AS reviewed
      FROM treasury_action_matches WHERE project_id IS NOT NULL OR instance_id=$1 GROUP BY instance_id,project_id`,
      [blinkLabs],
    );
    expect(rows).toHaveLength(68);
    expect(rows.every((row) => row.vendors === 1)).toBe(true);
    expect(rows.filter((row) => row.reviewed)).toHaveLength(66);
  });

  it('holds what the file says for each project, also where the vendor came with its match', async () => {
    const rows = await query<{ instanceId: string; projectId: string | null }>(
      `SELECT DISTINCT instance_id AS "instanceId",project_id AS "projectId",vendor_entity_id AS "vendorEntityId",
        vendor_evidence AS evidence,vendor_reviewer AS reviewer,vendor_reviewed_on::text AS "reviewedOn"
      FROM treasury_action_matches WHERE project_id IS NOT NULL OR instance_id=$1`,
      [blinkLabs],
    );
    expect(new Map(rows.map((row) => [key(row), row]))).toEqual(
      new Map(
        vendors.map((vendor) => [
          key(vendor),
          {
            instanceId: vendor.instanceId,
            projectId: vendor.projectId,
            vendorEntityId: vendor.vendorEntityId,
            evidence: vendor.evidence,
            reviewer: vendor.reviewer ?? null,
            reviewedOn: vendor.reviewedOn ?? null,
          },
        ]),
      ),
    );
    expect(rows).toHaveLength(vendors.length);
  });

  it('has linked work, or the reason why not, for every tracked project', async () => {
    const linked = new Set(
      (
        await query<{ ref: string }>(
          `SELECT DISTINCT action_ref AS ref FROM (${ACTION_WORK_LINKS_SQL}) l
          UNION SELECT award_id FROM entity_work_links WHERE award_source='cardano_treasury'`,
          ['mainnet'],
        )
      ).map((row) => row.ref),
    );
    for (const vendor of vendors) {
      const actions = matches.filter((m) => key(m) === key(vendor));
      expect(
        actions.some((m) => linked.has(m.actionId)),
        key(vendor),
      ).toBe(!vendor.noWork);
    }
  });

  it('links work to a treasury award only with a source, and confirms it only with a reviewer', async () => {
    const links = await query<{
      status: string;
      reviewer: string | null;
      sourced: boolean;
      count: number;
    }>(
      `SELECT status,reviewer,bool_and(evidence ~ 'https://') AS sourced,count(*)::int FROM entity_work_links
      WHERE award_source='cardano_treasury' GROUP BY 1,2 ORDER BY 1,2`,
    );
    expect(links).toEqual([
      {
        status: 'confirmed',
        reviewer: '1694.io research',
        sourced: true,
        count: 1,
      },
      {
        status: 'confirmed',
        reviewer: 'Darlington',
        sourced: true,
        count: 56,
      },
      { status: 'suggested', reviewer: null, sourced: true, count: 3 },
    ]);
  });

  it('never replaces a vendor that a reviewer decided, and can run again', async () => {
    const migration = new ProjectVendors1798857000000();
    const runner = app.db.createQueryRunner();
    await runner.startTransaction();
    try {
      const row = async () =>
        (await runner.query(
          `SELECT vendor_entity_id AS vendor,vendor_reviewer AS reviewer FROM treasury_action_matches WHERE project_id='EC-0009-25'`,
        )) as unknown;
      await runner.query(
        `UPDATE treasury_action_matches SET vendor_entity_id=NULL,vendor_evidence='Looked again.',vendor_reviewer='stake1reviewer' WHERE project_id='EC-0009-25'`,
      );
      await migration.down(runner);
      await migration.up(runner);
      expect(await row()).toEqual([
        { vendor: null, reviewer: 'stake1reviewer' },
      ]);
      await runner.query(
        `UPDATE treasury_action_matches SET vendor_evidence=NULL,vendor_reviewer=NULL,vendor_reviewed_on=NULL WHERE project_id='EC-0009-25'`,
      );
      await migration.down(runner);
      await migration.up(runner);
      expect(await row()).toEqual([
        { vendor: 'ent_zkfold', reviewer: '1694.io research' },
      ]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
});
