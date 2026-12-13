import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { expect, test } from 'vitest';
import { Cip179Surveys1796425200000 } from './1796425200000-Cip179Surveys';
import { ActionSurveys1796425400000 } from './1796425400000-ActionSurveys';
import { DropPollState1797000500000 } from './1797000500000-DropPollState';

const url = process.env.VOTING_FEE_TEST_DATABASE_URL;

test.skipIf(!url)('drops every app-owned poll table', async () => {
  const schema = `test_poll_state_${randomUUID().replaceAll('-', '')}`;
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  await db.initialize();
  const runner = db.createQueryRunner();
  try {
    await runner.query(`CREATE SCHEMA ${schema}`);
    await runner.query('CREATE TABLE proposals (id text PRIMARY KEY)');
    await new Cip179Surveys1796425200000().up(runner);
    await new ActionSurveys1796425400000().up(runner);
    await new DropPollState1797000500000().up(runner);
    const left: { table_name: string }[] = await runner.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = $1
        AND (table_name LIKE 'cip179\\_%' OR table_name LIKE 'voting\\_center\\_survey\\_%')`,
      [schema],
    );
    expect(left).toEqual([]);
  } finally {
    await runner.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await runner.release();
    await db.destroy();
  }
});
