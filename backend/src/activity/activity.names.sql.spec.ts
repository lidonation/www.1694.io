import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { activityDrepJoinSql } from './activity.sql';

const url =
  process.env.ACTIVITY_TEST_DATABASE_URL ??
  process.env.METRICS_TEST_DATABASE_URL ??
  process.env.QUOTA_TEST_DB_URL;
const credential = 'cd'.repeat(28);
const named = (name: string) =>
  JSON.stringify({ json_metadata: { body: { givenName: name } } });

describe.skipIf(!url)('activity DRep names on PostgreSQL', () => {
  let db: DataSource;
  let q: QueryRunner;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    q = db.createQueryRunner();
    await q.connect();
    await q.query(
      `CREATE TEMP TABLE dreps(drep_id text,hex text,metadata jsonb)`,
    );
    await q.query(
      `INSERT INTO dreps VALUES('drep_stored',$1,$2::jsonb),('drep_note',NULL,$3::jsonb)`,
      [`22${credential}`, named('Lovelace'), named('Noted')],
    );
  });
  afterAll(async () => {
    await q?.release();
    await db?.destroy();
  });

  const names = async (
    rows: Array<{ kind: string; drep_id: string | null }>,
    hashes: Record<string, string>,
  ) =>
    (
      (await q.query(
        `SELECT d.metadata->'json_metadata'->'body'->>'givenName' AS name
         FROM jsonb_to_recordset($1::jsonb) AS r(n integer,kind text,drep_id text)
         ${activityDrepJoinSql('r', '$2::jsonb')} ORDER BY r.n`,
        [
          JSON.stringify(rows.map((row, n) => ({ ...row, n }))),
          JSON.stringify(hashes),
        ],
      )) as Array<{ name: string | null }>
    ).map((row) => row.name);

  it('names a gateway vote whose voter ID is spelled differently from the stored one', async () => {
    expect(
      await names([{ kind: 'vote', drep_id: 'drep1gateway' }], {
        drep1gateway: credential,
      }),
    ).toEqual(['Lovelace']);
  });

  it('keeps the stored-ID match for every kind and never matches other kinds by hash', async () => {
    expect(
      await names(
        [
          { kind: 'note', drep_id: 'drep_note' },
          { kind: 'note', drep_id: 'drep1gateway' },
          { kind: 'vote', drep_id: 'drep1unknown' },
          { kind: 'delegation_group', drep_id: null },
        ],
        { drep1gateway: credential },
      ),
    ).toEqual(['Noted', null, null, null]);
  });
});
