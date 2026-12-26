import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { GuardedUploads1796151000000 } from '../../../backend/src/migrations/1796151000000-GuardedUploads';
import { InteractionRateLimits1796156000000 } from '../../../backend/src/migrations/1796156000000-InteractionRateLimits';
import { BudgetCommentUploads1796320000000 } from '../../../backend/src/migrations/1796320000000-BudgetCommentUploads';
import { BudgetUploadRecovery } from './budget-upload-recovery';
import { InteractionRateCleanup } from './interaction-rate-cleanup';
import type { PrivateUploadStore } from './shared/uploads/private-upload.store';
import { UploadCleanup } from './upload-cleanup';

const url =
  process.env.UPLOADS_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!url)('upload and interaction clean-up in Postgres', () => {
  const schema = `upkeep_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource;
  let db: DataSource;
  const remove = vi.fn<(key: string) => Promise<void>>();
  const cleanup = (on = db) =>
    new UploadCleanup(on, { remove } as unknown as PrivateUploadStore);

  const upload = async (age: string, kind = 'note') => {
    const id = randomUUID();
    const budget = kind === 'budget-comment';
    await db.query(
      `INSERT INTO attachment(name,"originalName","publicId","objectKey","mediaType","sizeBytes",uploader,kind,legacy,
         parententity,"attachmentType","createdAt","budgetSource","intendedProposalId")
       VALUES ($1::text,'a.png',$1::uuid,$2,'image/png',1,'stake1',$3,false,'drep','png',
         clock_timestamp()-$4::interval,$5,$6)`,
      [
        id,
        `uploads/${id}`,
        kind,
        age,
        budget ? 'source' : null,
        budget ? '1' : null,
      ],
    );
    return { id, key: `uploads/${id}` };
  };
  const publication = async (uploadId: string, externalId: string) => {
    const [{ id }] = await db.query<{ id: string }[]>(
      `INSERT INTO budget_comment_publication(source,proposal_id,external_id,stake_key,content_hash,upload_ids)
       VALUES ('source','1',$1,'stake1',repeat('a',64),ARRAY[$2]::uuid[]) RETURNING id`,
      [externalId, uploadId],
    );
    return id;
  };
  const kept = async () =>
    (
      await db.query<{ publicId: string }[]>(
        'SELECT "publicId" FROM attachment ORDER BY id',
      )
    ).map((row) => row.publicId);
  const queued = async () =>
    (
      await db.query<{ object_key: string }[]>(
        'SELECT object_key FROM upload_object_delete ORDER BY object_key',
      )
    ).map((row) => row.object_key);

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.query(`CREATE TABLE drep (id serial PRIMARY KEY,"deletedAt" timestamp);
      CREATE TABLE note (id serial PRIMARY KEY,"drepId" int,"authorId" int,visibility text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp,"deletedAt" timestamp, attachments jsonb DEFAULT '[]');
      CREATE TABLE comment (id serial PRIMARY KEY,"parentId" int,"parentEntity" text,voter text,content text,"createdAt" timestamp DEFAULT now(),"deletedAt" timestamp);
      CREATE TABLE reaction (id serial PRIMARY KEY,"parentId" int,"parentEntity" text,type text,voter text,"createdAt" timestamp DEFAULT now(),"deletedAt" timestamp);
      CREATE TABLE attachment (id serial PRIMARY KEY,name text UNIQUE NOT NULL,url bytea NOT NULL,parententity text,parentid int,"noteId" int,"commentId" int,"drepId" int,"attachmentType" text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);`);
    const runner = db.createQueryRunner();
    await new GuardedUploads1796151000000().up(runner);
    await new InteractionRateLimits1796156000000().up(runner);
    await new BudgetCommentUploads1796320000000().up(runner);
    await runner.release();
  });
  afterAll(async () => {
    await db?.destroy();
    await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin?.destroy();
  });
  beforeEach(async () => {
    remove.mockReset().mockResolvedValue(undefined);
    await db.query('DELETE FROM attachment');
    await db.query(
      'TRUNCATE upload_object_delete, upload_event, budget_comment_publication, interaction_rate_event CASCADE',
    );
  });

  it('succeeds with nothing due', async () => {
    await upload('1 hour');
    await expect(cleanup().process()).resolves.toEqual({
      expired: 0,
      deleted: 0,
    });
    await expect(new BudgetUploadRecovery(db).process()).resolves.toEqual({
      reconciled: 0,
    });
    expect(remove).not.toHaveBeenCalled();
  });

  it('deletes unused uploads after 24 hours, with their files', async () => {
    const old = await upload('25 hours');
    const recent = await upload('23 hours');
    await expect(cleanup().process()).resolves.toEqual({
      expired: 1,
      deleted: 1,
    });
    expect(remove.mock.calls).toEqual([[old.key]]);
    expect(await kept()).toEqual([recent.id]);
    expect(await queued()).toEqual([]);
  });

  it('fails the run for a file it could not delete, after deleting the rest, and tries it again', async () => {
    const files = [await upload('25 hours'), await upload('25 hours')];
    remove.mockImplementation((key) =>
      key === files[0].key
        ? Promise.reject(Object.assign(new Error('no'), { name: 'SlowDown' }))
        : Promise.resolve(),
    );
    await expect(cleanup().process()).rejects.toThrow(
      '1 of 2 files could not be deleted (SlowDown). 2 uploads expired, 1 file deleted.',
    );
    expect(await queued()).toEqual([files[0].key]);
    remove.mockResolvedValue(undefined);
    await expect(cleanup().process()).resolves.toEqual({
      expired: 0,
      deleted: 1,
    });
    expect(await queued()).toEqual([]);
  });

  it('still deletes queued files when expiring uploads fails, then fails the run', async () => {
    await db.query(
      `INSERT INTO upload_object_delete(object_key) VALUES ('uploads/x')`,
    );
    let first = true;
    const flaky = {
      transaction: (work: never) => {
        if (!first) return db.transaction(work);
        first = false;
        return Promise.reject(new Error('lock timeout'));
      },
    } as unknown as DataSource;
    await expect(cleanup(flaky).process()).rejects.toThrow('lock timeout');
    expect(remove.mock.calls).toEqual([['uploads/x']]);
  });

  it('never deletes the file of a live upload, even when it is queued', async () => {
    const live = await upload('1 hour');
    await db.query(`INSERT INTO upload_object_delete(object_key) VALUES ($1)`, [
      live.key,
    ]);
    await cleanup().process();
    expect(remove).not.toHaveBeenCalled();
    expect(await queued()).toEqual([]);
  });

  it('never deletes a file attached while clean-up is running', async () => {
    const file = await upload('25 hours');
    const attaching = db.createQueryRunner();
    await attaching.startTransaction();
    await attaching.query(
      `UPDATE attachment SET "boundAt"=clock_timestamp() WHERE "publicId"=$1`,
      [file.id],
    );
    const run = cleanup().process();
    // The run is now waiting for the row the attach holds.
    await vi.waitFor(async () => {
      const [{ waiting }] = await admin.query<{ waiting: number }[]>(
        `SELECT count(*)::int AS waiting FROM pg_stat_activity
         WHERE wait_event_type='Lock' AND query LIKE 'DELETE FROM attachment%'`,
      );
      expect(waiting).toBe(1);
    });
    await attaching.commitTransaction();
    await attaching.release();
    await expect(run).resolves.toEqual({ expired: 0, deleted: 0 });
    expect(await kept()).toEqual([file.id]);
    expect(remove).not.toHaveBeenCalled();
  });

  it('ties the images of verified comments once across concurrent runs', async () => {
    const image = await upload('1 hour', 'budget-comment');
    const id = await publication(image.id, '10');
    const runs = await Promise.all([
      new BudgetUploadRecovery(db).process(),
      new BudgetUploadRecovery(db).process(),
    ]);
    expect(runs.reduce((sum, run) => sum + run.reconciled, 0)).toBe(1);
    const [row] = await db.query<{ publication: string }[]>(
      'SELECT "budgetPublicationId" AS publication FROM attachment',
    );
    expect(row.publication).toBe(id);
  });

  it('fails the run for a comment it could not tie, after tying the rest', async () => {
    const bad = await upload('1 hour', 'budget-comment');
    const good = await upload('1 hour', 'budget-comment');
    await publication(bad.id, '10');
    await publication(good.id, '11');
    await db.query(`CREATE FUNCTION refuse_bad() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF OLD."publicId"='${bad.id}' THEN RAISE EXCEPTION 'refused'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER refuse_bad BEFORE UPDATE ON attachment FOR EACH ROW EXECUTE FUNCTION refuse_bad()`);
    try {
      await expect(new BudgetUploadRecovery(db).process()).rejects.toThrow(
        '1 of 2 budget comments could not be reconciled (refused)',
      );
    } finally {
      await db.query('DROP FUNCTION refuse_bad CASCADE');
    }
    const bound = await db.query<{ publicId: string }[]>(
      'SELECT "publicId" FROM attachment WHERE "boundAt" IS NOT NULL',
    );
    expect(bound).toEqual([{ publicId: good.id }]);
  });

  it('removes interaction rate events older than a minute', async () => {
    await db.query(`INSERT INTO interaction_rate_event("stakeKey",kind,"createdAt") VALUES
      ('old','reaction',clock_timestamp()-interval '61 seconds'),
      ('new','reaction',clock_timestamp())`);
    const job = new InteractionRateCleanup(db);
    await expect(job.process()).resolves.toEqual({ removed: 1 });
    await expect(job.process()).resolves.toEqual({ removed: 0 });
    expect(
      await db.query('SELECT "stakeKey" FROM interaction_rate_event'),
    ).toEqual([{ stakeKey: 'new' }]);
  });
});
