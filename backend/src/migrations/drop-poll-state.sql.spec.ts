import { randomUUID } from 'node:crypto';
import { DataSource, type QueryRunner } from 'typeorm';
import { expect, test } from 'vitest';
import { Cip179Surveys1796425200000 } from './1796425200000-Cip179Surveys';
import { ActionSurveys1796425400000 } from './1796425400000-ActionSurveys';
import { SurveyActionsOffChainTables1796425700000 } from './1796425700000-SurveyActionsOffChainTables';
import { RoleSurveyDefinitions1796426300000 } from './1796426300000-RoleSurveyDefinitions';
import { DropPollState1797000500000 } from './1797000500000-DropPollState';

const url = process.env.VOTING_FEE_TEST_DATABASE_URL;
const pollTable = `(table_name LIKE 'cip179\\_%' OR table_name LIKE 'voting\\_center\\_survey\\_%')`;

/** Columns, constraints and indexes of every poll table, comparable across runs. */
async function pollSchema(runner: QueryRunner, schema: string) {
  const columns: unknown[] = await runner.query(
    `SELECT table_name, column_name, data_type, is_nullable, column_default
      FROM information_schema.columns WHERE table_schema = $1 AND ${pollTable}
      ORDER BY table_name, column_name`,
    [schema],
  );
  const constraints: unknown[] = await runner.query(
    `SELECT c.conrelid::regclass::text AS table_name, c.conname, pg_get_constraintdef(c.oid) AS definition
      FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE n.nspname = $1 AND (c.conrelid::regclass::text LIKE 'cip179\\_%'
        OR c.conrelid::regclass::text LIKE 'voting\\_center\\_survey\\_%')
      ORDER BY 1, 2`,
    [schema],
  );
  const indexes: unknown[] = await runner.query(
    `SELECT tablename, indexname, indexdef FROM pg_indexes
      WHERE schemaname = $1 AND (tablename LIKE 'cip179\\_%' OR tablename LIKE 'voting\\_center\\_survey\\_%')
      ORDER BY 1, 2`,
    [schema],
  );
  return { columns, constraints, indexes };
}

test.skipIf(!url)(
  'drops every app-owned poll table, and down restores them empty in the same shape',
  async () => {
    const schema = `test_poll_state_${randomUUID().replaceAll('-', '')}`;
    const db = new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    });
    await db.initialize();
    const runner = db.createQueryRunner();
    const drop = new DropPollState1797000500000();
    try {
      await runner.query(`CREATE SCHEMA ${schema}`);
      await runner.query('CREATE TABLE proposals (id text PRIMARY KEY)');
      await new Cip179Surveys1796425200000().up(runner);
      await new ActionSurveys1796425400000().up(runner);
      await new SurveyActionsOffChainTables1796425700000().up(runner);
      await new RoleSurveyDefinitions1796426300000().up(runner);
      const before = await pollSchema(runner, schema);
      expect(before.columns.length).toBeGreaterThan(0);
      expect(before.constraints.length).toBeGreaterThan(0);
      expect(before.indexes.length).toBeGreaterThan(0);

      await drop.up(runner);
      expect(await pollSchema(runner, schema)).toEqual({
        columns: [],
        constraints: [],
        indexes: [],
      });

      await drop.down(runner);
      expect(await pollSchema(runner, schema)).toEqual(before);
      const rows: { n: number }[] = await runner.query(
        'SELECT (SELECT count(*) FROM cip179_surveys) + (SELECT count(*) FROM voting_center_survey_definition) AS n',
      );
      expect(Number(rows[0].n)).toBe(0);

      await drop.up(runner);
      expect((await pollSchema(runner, schema)).columns).toEqual([]);
    } finally {
      await runner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await runner.release();
      await db.destroy();
    }
  },
);
