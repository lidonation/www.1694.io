import { TimelineSourceCoverage1796030000000 } from '../../src/migrations/1796030000000-TimelineSourceCoverage';
import { DelegatorStakeEpochs1795995000000 } from '../../src/migrations/1795995000000-DelegatorStakeEpochs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { DataSource } from 'typeorm';
import { TimelineFiguresRevision1796013000000 } from '../../src/migrations/1796013000000-TimelineFiguresRevision';

// Dedicated test URL and a one-connection pool are required by the callers.
export async function prepareTimelineDatabase(db: DataSource) {
  const schema = `timeline_${randomUUID().replaceAll('-', '')}`;
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`SET search_path TO ${schema}`);
  await db.query(
    readFileSync(resolve(__dirname, 'timeline.sql'), 'utf8').replaceAll(
      'CREATE TEMP TABLE',
      'CREATE TABLE',
    ),
  );
  const runner = db.createQueryRunner();
  try {
    await new DelegatorStakeEpochs1795995000000().up(runner);
    await new TimelineFiguresRevision1796013000000().up(runner);
    await new TimelineSourceCoverage1796030000000().up(runner);
  } finally {
    await runner.release();
  }
  return async () => {
    await db.query(`DROP SCHEMA ${schema} CASCADE`);
  };
}
