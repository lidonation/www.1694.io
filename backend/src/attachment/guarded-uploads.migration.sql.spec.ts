import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { GuardedUploads1796151000000 } from '../migrations/1796151000000-GuardedUploads';
import { NoteDeletionIntegrity1796160000000 } from '../migrations/1796160000000-NoteDeletionIntegrity';

describe.skipIf(!process.env.UPLOADS_TEST_DATABASE_URL)(
  'guarded uploads migration after note deletion integrity',
  () => {
    const schema = `uploads_order_${randomUUID().replaceAll('-', '')}`;
    let admin: DataSource;
    let db: DataSource;
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: process.env.UPLOADS_TEST_DATABASE_URL,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: process.env.UPLOADS_TEST_DATABASE_URL,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      await db.query(`CREATE TABLE signature (id int PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text);
  CREATE TABLE note (id serial PRIMARY KEY,"drepId" int,visibility text,"createdAt" timestamp DEFAULT now(),"deletedAt" timestamp,attachments jsonb DEFAULT '[]');
  CREATE TABLE notification (id serial PRIMARY KEY,title text,message text);
  CREATE TABLE comment (id serial PRIMARY KEY,"parentId" int,"parentEntity" text,voter text,content text,"deletedAt" timestamp);
  CREATE TABLE reaction (id serial PRIMARY KEY,"parentId" int,"parentEntity" text);
  CREATE TABLE attachment (id serial PRIMARY KEY,name text UNIQUE NOT NULL,url bytea NOT NULL,parententity text,parentid int,"noteId" int,"commentId" int,"attachmentType" text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
  INSERT INTO note (id,"drepId",visibility,"deletedAt") VALUES (10,1,'everyone',NULL),(11,1,'everyone',now());
  INSERT INTO attachment (name,url,parententity,parentid,"attachmentType") VALUES
    ('live.png',decode('89504e47','hex'),'note',10,'png'),
    ('removed-note.png',decode('89504e47','hex'),'note',11,'png'),
    ('missing-note.png',decode('89504e47','hex'),'note',99,'png');`);
    });
    afterAll(async () => {
      await db?.destroy();
      await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin?.destroy();
    });
    it('backfills and rolls back legacy rows whose note is gone, keeping the note guard enabled', async () => {
      const runner = db.createQueryRunner();
      await runner.connect();
      try {
        await new NoteDeletionIntegrity1796160000000().up(runner);
        await new GuardedUploads1796151000000().up(runner);
      } finally {
        await runner.release();
      }
      expect(
        await db.query(
          `SELECT name,"noteId","sizeBytes" FROM attachment ORDER BY name`,
        ),
      ).toEqual([
        { name: 'live.png', noteId: 10, sizeBytes: 4 },
        { name: 'missing-note.png', noteId: null, sizeBytes: 4 },
        { name: 'removed-note.png', noteId: 11, sizeBytes: 4 },
      ]);
      const guardRejects = () =>
        expect(
          db.query(
            `UPDATE attachment SET "updatedAt"=now() WHERE name='removed-note.png'`,
          ),
        ).rejects.toThrow('This note is not available.');
      await guardRejects();
      const rollback = db.createQueryRunner();
      await rollback.connect();
      try {
        await new GuardedUploads1796151000000().down(rollback);
      } finally {
        await rollback.release();
      }
      expect(
        await db.query(`SELECT name,"noteId" FROM attachment ORDER BY name`),
      ).toEqual([
        { name: 'live.png', noteId: null },
        { name: 'missing-note.png', noteId: null },
        { name: 'removed-note.png', noteId: null },
      ]);
      await guardRejects();
    });
  },
);
