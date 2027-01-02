import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { KindsOfWork1798855200000 } from '../migrations/1798855200000-KindsOfWork';
import matches from '../treasury-matches/data/action-matches-2026-12-27.json';
import record from './data/kinds-of-work-2027-01-01.json';
import { KINDS_OF_WORK } from './kinds-of-work';
import { kindFileSchema } from './kinds-of-work.contract';
import { loadKindsOfWork } from './kinds-of-work.loader';
import { readKindOfWork } from './kinds-of-work.reader';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const file = 'kinds-of-work-2027-01-01';
const dingo = record.entries.find(({ reviewer }) => reviewer === null);
const mithril = record.entries.find(({ subject }) => subject === 'action');

describe('the first kinds of work (#941)', () => {
  it('has every matched project, the one without an ID and the open request', () => {
    const key = (instanceId: string, ref: string) => `${instanceId}/${ref}`;
    const matched = new Set(
      matches
        .filter(({ tracking }) => tracking === 'project')
        .map(({ instanceId, projectId }) => key(instanceId, projectId)),
    );
    const projects = record.entries.filter((e) => e.subject === 'project');
    expect(matched.size).toBe(67);
    expect(
      new Set(
        projects
          .filter((e) => e !== dingo)
          .map((e) => key(e.instanceId, e.ref)),
      ),
    ).toEqual(matched);
    expect(projects).toHaveLength(68);
    expect(record.entries).toHaveLength(69);
    expect(mithril.reviewer).toBe('Darlington');
  });

  it.each([
    ['a kind that is not on the list', { kind: 'marketing' }],
    ['a review without a day', { reviewedOn: null }],
    ['a project without a contract', { instanceId: null }],
    ['a request with a contract', { subject: 'action' }],
  ])('refuses a file with %s', (_, change) => {
    const [first, ...rest] = record.entries;
    expect(kindFileSchema.safeParse(record).success).toBe(true);
    expect(
      kindFileSchema.safeParse({
        ...record,
        entries: [{ ...first, ...change }, ...rest],
      }).success,
    ).toBe(false);
  });

  it('refuses the same project twice', () => {
    const entries = [...record.entries, record.entries[0]];
    expect(kindFileSchema.safeParse({ ...record, entries }).success).toBe(
      false,
    );
  });
});

describe.skipIf(!url)('kinds of work (#941, Postgres)', () => {
  const schema = `kinds_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  const run = async (direction: 'up' | 'down') => {
    const runner = db.createQueryRunner();
    await new KindsOfWork1798855200000()[direction](runner);
    await runner.release();
  };
  const count = async () =>
    (
      await db.query<{ n: number }[]>(
        'SELECT count(*)::int AS n FROM treasury_kinds_of_work',
      )
    )[0].n;
  const project = {
    subject: 'project' as const,
    instanceId: record.entries[0].instanceId,
    ref: record.entries[0].ref,
  };
  const insert = (row: Record<string, unknown>) => {
    const full = {
      network: 'mainnet',
      subject: 'project',
      instance_id: project.instanceId,
      ref: project.ref,
      kind: 'research',
      note: 'Read again.',
      reviewer: 'Second Reader',
      reviewed_on: '2027-01-03',
      ...row,
    };
    return db.query(
      `INSERT INTO treasury_kinds_of_work(${Object.keys(full).join(',')})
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
    // The full migration chain runs in cms-app-models.sql.spec.ts.
    await db.query(`CREATE FUNCTION entity_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'append-only'; END $$`);
  });
  beforeEach(async () => {
    await db.query('DROP TABLE IF EXISTS treasury_kinds_of_work');
    await run('up');
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.destroy();
  });

  it('changes nothing when the file is loaded twice, and refuses an edited one', async () => {
    expect(await count()).toBe(69);
    expect(await loadKindsOfWork(db, file, record)).toBe(0);
    expect(await count()).toBe(69);
    const [first, ...rest] = record.entries;
    await expect(
      loadKindsOfWork(db, file, {
        ...record,
        entries: [{ ...first, kind: 'other' }, ...rest],
      }),
    ).rejects.toThrow(/new dated file/);
    await run('down');
    await run('up');
    expect(await count()).toBe(69);
  });

  it('never returns a suggestion', async () => {
    const read = (entry: typeof dingo) =>
      readKindOfWork(db, 'mainnet', {
        subject: entry.subject as 'project',
        instanceId: entry.instanceId,
        ref: entry.ref,
      });
    expect(await read(dingo)).toBeNull();
    expect(await read(mithril)).toBe('core-protocol');
    await insert({ kind: 'other', reviewer: null, reviewed_on: null });
    expect(await readKindOfWork(db, 'mainnet', project)).toBe(
      record.entries[0].kind,
    );
  });

  it('returns the newest confirmed kind, and keeps the earlier one', async () => {
    await insert({ kind: 'research' });
    expect(await readKindOfWork(db, 'mainnet', project)).toBe('research');
    expect(
      await db.query(
        'SELECT kind FROM treasury_kinds_of_work WHERE ref=$1 ORDER BY id',
        [project.ref],
      ),
    ).toEqual([{ kind: record.entries[0].kind }, { kind: 'research' }]);
    for (const sql of [
      `UPDATE treasury_kinds_of_work SET kind='other'`,
      'DELETE FROM treasury_kinds_of_work',
    ])
      await expect(db.query(sql)).rejects.toThrow('append-only');
  });

  it('keeps contracts and networks apart', async () => {
    expect(await readKindOfWork(db, 'preview', project)).toBeNull();
    expect(await readKindOfWork(db, undefined, project)).toBeNull();
    expect(
      await readKindOfWork(db, 'mainnet', {
        ...project,
        instanceId: '0'.repeat(56),
      }),
    ).toBeNull();
  });

  it('takes every kind of the list and refuses what the file check refuses', async () => {
    for (const kind of KINDS_OF_WORK) await insert({ kind });
    for (const wrong of [
      { kind: 'marketing' },
      { reviewer: null },
      { reviewed_on: null },
      { instance_id: null },
      { subject: 'action', ref: `${'a'.repeat(64)}#0` },
      { subject: 'action', instance_id: null, ref: 'not-an-action' },
      { ref: '12345' },
      { note: ' ' },
    ])
      await expect(insert(wrong)).rejects.toThrow(/violates check constraint/);
  });
});
