import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { SurveyAnswerProgress1797001106000 } from '../migrations/1797001106000-SurveyAnswerProgress';
import {
  SURVEY_PROGRESS_PER_IDENTITY,
  SurveyAnswerProgressService,
} from './survey-answer-progress.service';

const url = process.env.SURVEY_PROGRESS_TEST_DB_URL;
const schema = `survey_progress_${randomUUID().replaceAll('-', '')}`;
let admin: DataSource, db: DataSource;
const tx = 'b'.repeat(64);
const drep = { role: 'drep', credential: 'drep1' };
const progress = {
  drafts: { '0': { choices: [2, 0] }, '1': { skipped: true } },
  position: 1,
  rationale: 'Because',
};

beforeAll(async () => {
  if (!url) return;
  admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query(`CREATE SCHEMA ${schema}`);
  db = await new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  }).initialize();
  const runner = db.createQueryRunner();
  try {
    await new SurveyAnswerProgress1797001106000().up(runner);
  } finally {
    await runner.release();
  }
});
afterAll(async () => {
  if (db?.isInitialized) await db.destroy();
  if (admin?.isInitialized) {
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.destroy();
  }
});

test.skipIf(!url)(
  'progress survives new service instances, stays with its identity and survey, and is removed on demand',
  async () => {
    await new SurveyAnswerProgressService(db).save(drep, tx, 0, progress);
    const fresh = new SurveyAnswerProgressService(db);
    expect((await fresh.read(drep, tx, 0))?.progress).toEqual(progress);
    expect(await fresh.read({ ...drep, role: 'spo' }, tx, 0)).toBeNull();
    expect(
      await fresh.read({ ...drep, credential: 'drep2' }, tx, 0),
    ).toBeNull();
    expect(await fresh.read(drep, tx, 1)).toBeNull();
    const next = { ...progress, position: 0, rationale: null };
    expect((await fresh.save(drep, tx, 0, next))?.progress).toEqual(next);
    await fresh.remove(drep, tx, 0);
    expect(await fresh.read(drep, tx, 0)).toBeNull();
  },
);

test.skipIf(!url)(
  'each identity keeps only its most recent surveys',
  async () => {
    const service = new SurveyAnswerProgressService(db);
    const voter = { role: 'delegator', credential: 'stake1' };
    for (let index = 0; index <= SURVEY_PROGRESS_PER_IDENTITY; index++)
      await service.save(voter, tx, index, progress);
    const [{ count }]: { count: string }[] = await db.query(
      'SELECT count(*) FROM survey_answer_progress WHERE credential=$1',
      ['stake1'],
    );
    expect(Number(count)).toBe(SURVEY_PROGRESS_PER_IDENTITY);
    expect(await service.read(voter, tx, 0)).toBeNull();
    expect(
      await service.read(voter, tx, SURVEY_PROGRESS_PER_IDENTITY),
    ).not.toBeNull();
  },
);
