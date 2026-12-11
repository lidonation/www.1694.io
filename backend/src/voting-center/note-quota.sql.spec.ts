import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { VotingCenterNoteQuota1796425900000 } from '../migrations/1796425900000-VotingCenterNoteQuota';
import { NOTE_QUOTA_WINDOW_MS } from './note-quota.contract';
import { withVotingCenterQuota } from './note-quota';

const url = process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!url)('Voting Center quotas on PostgreSQL', () => {
  const schema = `note_quota_${randomUUID().replaceAll('-', '')}`;
  const migration = new VotingCenterNoteQuota1796425900000();
  let admin: DataSource;
  let db: DataSource;
  const write = () => Promise.resolve('saved');
  const notes = (actions: string[], actor = 'stake') =>
    withVotingCenterQuota(db, { kind: 'note', actor, actions }, write);
  const report = (actor = 'account') =>
    withVotingCenterQuota(db, { kind: 'report', actor }, write);

  const refused = async (result: Promise<unknown>, code: string) => {
    const exception: unknown = await result.catch((error: unknown) => error);
    expect(exception).toBeInstanceOf(HttpException);
    const http = exception as HttpException;
    expect(http.getStatus()).toBe(429);
    const body = http.getResponse() as { code: string; retryAt: string };
    expect(body.code).toBe(code);
    expect(new Date(body.retryAt).toISOString()).toBe(body.retryAt);
    return Date.parse(body.retryAt);
  };

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    try {
      await migration.up(runner);
    } finally {
      await runner.release();
    }
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.destroy();
    }
  });

  beforeEach(async () => {
    await db.query('TRUNCATE voting_center_note_quota');
  });

  it('counts changed notes on the same action, but not note-free answers or other credentials', async () => {
    await notes(['action']);
    await notes(['action']);
    await notes(['action']);
    await refused(notes(['action']), 'NOTE_LIMIT_ACTION');
    await expect(notes([])).resolves.toBe('saved');
    await expect(notes(['action'], 'another-stake')).resolves.toBe('saved');
  });

  it('refuses the whole batch when it would exceed the credential daily limit', async () => {
    await notes(Array.from({ length: 19 }, (_, i) => `action-${i}`));
    await refused(notes(['new', 'other']), 'NOTE_LIMIT_DAY');
    await expect(notes(['new'])).resolves.toBe('saved');
    await refused(notes(['other']), 'NOTE_LIMIT_DAY');
  });

  it('allows ten reports per account independently of note writes', async () => {
    for (let i = 0; i < 10; i++) await report();
    await refused(report(), 'REPORT_LIMIT_DAY');
    await expect(report('another-account')).resolves.toBe('saved');
    await expect(notes(['action'], 'account')).resolves.toBe('saved');
  });

  it('returns when enough slots open for the entire batch in the rolling window', async () => {
    const [times] = await db.query<{ oldest: Date; middle: Date }[]>(`
      WITH events(action_ref, created_at) AS (VALUES
        ('action', date_trunc('milliseconds', clock_timestamp()) - interval '23 hours'),
        ('action', date_trunc('milliseconds', clock_timestamp()) - interval '12 hours'),
        ('action', date_trunc('milliseconds', clock_timestamp()) - interval '1 hour'),
        ('action', date_trunc('milliseconds', clock_timestamp()) - interval '25 hours')
      ), saved AS (
        INSERT INTO voting_center_note_quota(kind, actor, action_ref, created_at)
        SELECT 'note', 'stake', action_ref, created_at FROM events RETURNING created_at
      ) SELECT (array_agg(created_at ORDER BY created_at))[2] AS oldest,
               (array_agg(created_at ORDER BY created_at))[3] AS middle FROM saved
    `);
    expect(await refused(notes(['action']), 'NOTE_LIMIT_ACTION')).toBe(
      times.oldest.getTime() + NOTE_QUOTA_WINDOW_MS,
    );
    expect(
      await refused(notes(['action', 'action']), 'NOTE_LIMIT_ACTION'),
    ).toBe(times.middle.getTime() + NOTE_QUOTA_WINDOW_MS);
  });

  it('serializes competing writes instead of admitting both to the last slot', async () => {
    await notes(['action', 'action']);
    const outcomes = await Promise.allSettled([
      notes(['action']),
      notes(['action']),
    ]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    const rejected = outcomes.find((outcome) => outcome.status === 'rejected');
    if (!(rejected?.reason instanceof Error))
      throw new Error('Missing refusal');
    await refused(Promise.reject(rejected.reason), 'NOTE_LIMIT_ACTION');
  });

  it('does not charge a failed business write', async () => {
    await notes(['action', 'action']);
    await expect(
      withVotingCenterQuota(
        db,
        { kind: 'note', actor: 'stake', actions: ['action'] },
        () => Promise.reject(new Error('write failed')),
      ),
    ).rejects.toThrow('write failed');
    await expect(notes(['action'])).resolves.toBe('saved');
  });

  it('rejects a batch that can never fit without returning a retry time', async () => {
    await expect(notes(['a', 'a', 'a', 'a'])).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      notes(Array.from({ length: 21 }, (_, i) => `a-${i}`)),
    ).rejects.toMatchObject({ status: 400 });
    await expect(notes(['a', 'a', 'a'])).resolves.toBe('saved');
  });
});
