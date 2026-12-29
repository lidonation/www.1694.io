import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppLeaderboard1798570800000 } from '../migrations/1798570800000-AppLeaderboard';
import { readEntityApps } from './entity-apps';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!url)("an entity's leaderboard apps (PostgreSQL)", () => {
  const schema = `apps_${randomUUID().replaceAll('-', '')}`;
  const readAt = new Date('2026-12-29T04:35:00Z');
  let admin: DataSource, db: DataSource;

  const hold = (entityId: string, ref: string, kind = 'leaderboard_app') =>
    db.query('INSERT INTO entity_work_items VALUES($1,$2,$3,false)', [
      entityId,
      kind,
      ref,
    ]);
  const publish = async (
    days: number,
    on: string,
    apps: [string, number, number][],
  ) => {
    await db.query(
      `INSERT INTO app_leaderboard_snapshots VALUES($1,$2,'cardano.org',$3)`,
      [days, on, readAt],
    );
    for (const [label, transactions, rank] of apps)
      await db.query(
        'INSERT INTO app_leaderboard_figures VALUES($1,$2,$3,$4,$5,$6)',
        [days, on, label, label.toUpperCase(), transactions, rank],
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
    await db.query(
      'CREATE TABLE entity_work_items(entity_id text,kind text,ref text,shared boolean)',
    );
    await db.transaction(({ queryRunner }) =>
      new AppLeaderboard1798570800000().up(queryRunner),
    );
  });
  beforeEach(async () => {
    await db.query('TRUNCATE entity_work_items');
    await db.query('TRUNCATE app_leaderboard_snapshots CASCADE');
    await publish(30, '2026-12-15', [['swap', 90, 1]]);
    await publish(30, '2026-12-20', [
      ['swap', 100, 1],
      ['lend', 40, 2],
    ]);
    await publish(365, '2026-12-15', [['swap', 900, 1]]);
    await publish(365, '2026-12-20', [
      ['swap', 1000, 1],
      ['old', 300, 3],
      ['lend', 200, 4],
    ]);
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('returns both apps of one entity with the latest figures, not a sum', async () => {
    await hold('a', 'swap');
    await hold('a', 'lend');
    await hold('b', 'old');
    const found = await readEntityApps(db, 'a');
    const read = { generatedOn: '2026-12-20', source: 'cardano.org', readAt };
    expect(found).toEqual({
      last30Days: read,
      last365Days: read,
      apps: [
        {
          label: 'lend',
          name: 'LEND',
          shared: false,
          status: 'tracked',
          last30Days: { transactions: 40, rank: 2 },
          last365Days: { transactions: 200, rank: 4 },
          trend: [
            { on: '2026-12-15', transactions: null },
            { on: '2026-12-20', transactions: 40 },
          ],
        },
        {
          label: 'swap',
          name: 'SWAP',
          shared: false,
          status: 'tracked',
          last30Days: { transactions: 100, rank: 1 },
          last365Days: { transactions: 1000, rank: 1 },
          trend: [
            { on: '2026-12-15', transactions: 90 },
            { on: '2026-12-20', transactions: 100 },
          ],
        },
      ],
    });
  });

  it('says an app that is in neither file is not tracked, never that it has zero', async () => {
    await hold('a', 'unknown');
    // Matched by label only: neither the name nor a repository counts.
    await hold('a', 'SWAP');
    await hold('a', 'swap', 'github_organisation');
    const { apps } = await readEntityApps(db, 'a');
    expect(apps.map(({ label }) => label).sort()).toEqual(['SWAP', 'unknown']);
    for (const app of apps)
      expect(app).toMatchObject({
        status: 'not_tracked',
        name: null,
        last30Days: null,
        last365Days: null,
      });
  });

  it('keeps an app tracked when only the 365-day file lists it', async () => {
    await hold('a', 'old');
    const { apps } = await readEntityApps(db, 'a');
    expect(apps[0]).toMatchObject({
      status: 'tracked',
      last30Days: null,
      last365Days: { transactions: 300, rank: 3 },
    });
  });

  it('does not say "not tracked" before both files were read', async () => {
    await db.query('DELETE FROM app_leaderboard_snapshots WHERE days=365');
    await hold('a', 'old');
    const { last365Days, apps } = await readEntityApps(db, 'a');
    expect(last365Days).toBeNull();
    expect(apps[0].status).toBe('not_read');
  });

  it('never puts the figures of a newer snapshot under an older date', async () => {
    await hold('a', 'swap');
    let saved = false;
    const { last30Days, apps } = await readEntityApps(
      {
        // The daily job saves the next snapshot right after the first statement.
        query: async (sql: string, values?: unknown[]) => {
          const rows: unknown = await db.query(sql, values);
          if (!saved) await publish(30, '2026-12-25', [['swap', 7, 9]]);
          saved = true;
          return rows as never;
        },
      },
      'a',
    );
    expect(last30Days.generatedOn).toBe('2026-12-20');
    expect(apps[0].last30Days).toEqual({ transactions: 100, rank: 1 });
    expect(apps[0].trend.at(-1).on).toBe('2026-12-20');
  });

  it('returns no apps for an entity without any', async () => {
    expect((await readEntityApps(db, 'nobody')).apps).toEqual([]);
  });
});
