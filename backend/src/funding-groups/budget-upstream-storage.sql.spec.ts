import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { budgetDrepKey } from '../actions-proposals/budget-identity';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';

const url = process.env.FUNDING_TEST_DATABASE_URL;
describe.skipIf(!url)('budget upstream PostgreSQL storage', () => {
  const schema = `upstream_${randomUUID().replaceAll('-', '')}`;
  const migration = new BudgetUpstreamStorage1797001009000();
  const key = ['intersect', '2025-cardano-budget'];
  let admin: DataSource, db: DataSource;
  const proposal = `INSERT INTO budget_upstream_proposal(group_slug,cycle_slug,module_proposal_id,ballot_proposal_id,payload,read_at)
    VALUES ($1,$2,$3,$4,'{}',now())`;
  const result = `INSERT INTO budget_upstream_result(group_slug,cycle_slug,ballot_proposal_id,state,options,participation,read_at)
    VALUES ($1,$2,$3,$4,'[]','{}',now())`;
  const vote = `INSERT INTO budget_upstream_voter_vote(group_slug,cycle_slug,ballot_id,drep_id,proposal_id,vote,voting_power,read_at)
    VALUES ($1,$2,$3,$4,$5,'"1"',9007199254740993,now())`;
  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const r = db.createQueryRunner();
    try {
      await new FundingGroups1796175000000().up(r);
      await migration.up(r);
    } finally {
      await r.release();
    }
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });
  it('round-trips the migration without inserting any sources or changing the catalogue', async () => {
    const r = db.createQueryRunner();
    try {
      const read = () =>
        r.query('SELECT * FROM funding_cycles ORDER BY group_slug,slug');
      const before: unknown = await read();
      await migration.down(r);
      expect(
        await r.query(
          `SELECT to_regclass('budget_upstream_source') AS table_name`,
        ),
      ).toEqual([{ table_name: null }]);
      await migration.up(r);
      expect(await read()).toEqual(before);
      expect(await r.query('SELECT * FROM budget_upstream_source')).toEqual([]);
    } finally {
      await r.release();
    }
  });
  it('attaches ballot IDs once, keeps legacy proposals and votes distinct, and seals all data on freeze', async () => {
    const source = `INSERT INTO budget_upstream_source(group_slug,cycle_slug,module_vote_slug,ballot_id) VALUES ($1,$2,'test-budget','ballot')`;
    await expect(
      db.query(source, ['intersect', 'not-a-cycle']),
    ).rejects.toThrow(/foreign key/);
    await db.query(source, key);
    await expect(db.query(proposal, [...key, null, null])).rejects.toThrow(
      /check constraint/,
    );
    await db.query(proposal, [...key, 'module', null]);
    await db.query(
      `${proposal}
      ON CONFLICT (group_slug,cycle_slug,COALESCE(module_proposal_id,ballot_proposal_id))
      DO UPDATE SET ballot_proposal_id=EXCLUDED.ballot_proposal_id`,
      [...key, 'module', 'ballot-proposal'],
    );
    expect(
      await db.query(
        'SELECT module_proposal_id,ballot_proposal_id FROM budget_upstream_proposal',
      ),
    ).toEqual([
      { module_proposal_id: 'module', ballot_proposal_id: 'ballot-proposal' },
    ]);
    await expect(
      db.query(proposal, [...key, 'different-module', 'ballot-proposal']),
    ).rejects.toThrow(/unique constraint/);
    await db.query(proposal, [...key, null, 'legacy']);
    await expect(db.query(proposal, [...key, null, 'legacy'])).rejects.toThrow(
      /unique constraint/,
    );
    await expect(db.query(result, [...key, 'missing', 'live'])).rejects.toThrow(
      /foreign key/,
    );
    await expect(
      db.query(result, [...key, 'ballot-proposal', 'certified']),
    ).rejects.toThrow(/check constraint/);
    await db.query(result, [...key, 'ballot-proposal', 'live']);
    const hex = 'a'.repeat(56);
    await expect(
      db.query(vote, [...key, 'ballot', hex, 'ballot-proposal']),
    ).rejects.toThrow(/check constraint/);
    await expect(
      db.query(vote, [
        ...key,
        'wrong-ballot',
        budgetDrepKey(hex),
        'ballot-proposal',
      ]),
    ).rejects.toThrow(/foreign key/);
    await db.query(vote, [
      ...key,
      'ballot',
      budgetDrepKey(hex),
      'ballot-proposal',
    ]);
    await expect(
      db.query(vote, [
        ...key,
        'ballot',
        budgetDrepKey(`22${hex.toUpperCase()}`),
        'ballot-proposal',
      ]),
    ).rejects.toThrow(/unique constraint/);
    expect(
      await db.query(
        'SELECT voting_power::text AS power FROM budget_upstream_voter_vote',
      ),
    ).toEqual([{ power: '9007199254740993' }]);
    await expect(
      db.query(
        'UPDATE budget_upstream_voter_vote SET voting_power=voting_power + 0.5',
      ),
    ).rejects.toThrow(/check constraint/);

    const r = db.createQueryRunner();
    await r.startTransaction();
    try {
      await r.query('UPDATE budget_upstream_source SET frozen_at=now()');
      const writer = db.createQueryRunner();
      try {
        await writer.query("SET lock_timeout='100ms'");
        await expect(
          writer.query(proposal, [...key, 'new-module', null]),
        ).rejects.toThrow(/lock timeout/);
      } finally {
        await writer.query('RESET lock_timeout');
        await writer.release();
      }
      await r.commitTransaction();
    } finally {
      await r.release();
    }
    await expect(
      db.query(proposal, [...key, 'new-module', null]),
    ).rejects.toThrow(/immutable/);
    for (const [table, column] of [
      ['budget_upstream_voter_vote', 'read_at'],
      ['budget_upstream_result', 'read_at'],
      ['budget_upstream_proposal', 'read_at'],
      ['budget_upstream_source', 'frozen_at'],
    ]) {
      await expect(
        db.query(`UPDATE ${table} SET ${column}=now()`),
      ).rejects.toThrow(/immutable/);
      await expect(db.query(`DELETE FROM ${table}`)).rejects.toThrow(
        /immutable/,
      );
    }
  });
});
