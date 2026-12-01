import { Readable } from 'node:stream';
import { bindResponseUploads } from '../attachment/upload-bindings';
import { GuardedUploads1796151000000 } from '../migrations/1796151000000-GuardedUploads';
import { GuardedUploadsService } from '../attachment/guarded-uploads.service';
import { UploadAccess } from '../attachment/upload-access';
import { PrivateUploadStore } from '../attachment/private-upload.store';
import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { NoteController } from './note.controller';
import { NoteService } from './note.service';
import { NoteRepository } from '../repository/voltaire/note.repository';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { SESSION_COOKIE } from '../auth/session-cookie';
import { Note } from '../entities/note.entity';
import { Drep } from '../entities/drep.entity';
import { Signature } from '../entities/signatures.entity';
import { Reaction } from '../entities/reaction.entity';
import { Comment } from '../entities/comment.entity';
import { Attachment } from '../entities/attachment.entity';
import { AttachmentController } from '../attachment/attachment.controller';
import { AttachmentService } from '../attachment/attachment.service';
import { NoteDeletionIntegrity1796160000000 } from '../migrations/1796160000000-NoteDeletionIntegrity';
import { createNoteNotification } from '../notifications/note-notification';
import { CommentsService } from '../comments/comments.service';
import { ReactionsService } from '../reactions/reactions.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AttachmentRepository } from '../repository/voltaire/attachment.repository';

const testDatabaseUrl =
  process.env.NOTES_DELETE_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

const unavailable = {
  statusCode: 404,
  error: 'Not Found',
  message: 'This note is not available.',
  delegationCheckFailed: false,
};
describe.skipIf(!testDatabaseUrl)(
  'owner note deletion: HTTP and PostgreSQL',
  () => {
    let db: DataSource, admin: DataSource, app: INestApplication;
    const schema = `delete_${randomUUID().replaceAll('-', '')}`;
    const objects = new Map<string, Buffer>();
    const store = {
      put: (key: string, bytes: Buffer) => {
        objects.set(key, bytes);
        return Promise.resolve();
      },
      get: (key: string) => Promise.resolve(Readable.from(objects.get(key))),
      remove: (key: string) => {
        objects.delete(key);
        return Promise.resolve();
      },
    };
    const access = {
      reader: (stake?: string) =>
        Promise.resolve({
          ownedDrepIds:
            stake === 'stake1' ? [1] : stake === 'stake2' ? [2] : [],
          delegatedDrepIds: [],
          delegationCheckFailed: false,
        }),
    };
    const jwt = new JwtService({ secret: 'delete-test-only' });
    const cookie = (id: number) =>
      `${SESSION_COOKIE}=${jwt.sign({ sub: id, stakeKey: `stake${id}`, loginMethod: 'hot_wallet' }, { expiresIn: '1h' })}`;
    const http = () => request(app.getHttpServer() as Server);
    const remove = (id = 1, actor?: number) => {
      const req = http().delete(`/notes/${id}`);
      return actor ? req.set('Cookie', cookie(actor)) : req;
    };
    const snapshot = async () => {
      const result: Record<string, unknown> = {};
      for (const table of [
        'note',
        'comment',
        'reaction',
        'attachment',
        'notification',
        'note_publish_request',
      ])
        result[table] = await db.query(`SELECT * FROM ${table} ORDER BY 1`);
      return result;
    };
    beforeAll(async () => {
      const url = testDatabaseUrl;
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url,
        entities: [Note, Drep, Signature, Reaction, Comment, Attachment],
        extra: { options: `-c search_path=${schema}`, max: 8 },
      }).initialize();
      await db.query(`CREATE TABLE drep (id serial PRIMARY KEY,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
      CREATE TABLE signature (id int PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,signature text,"signatureKey" text,"lastSignedIn" timestamp,type text);
      CREATE TABLE note (id serial PRIMARY KEY,title text,content text,tag text,visibility text,"drepId" int,"authorId" int,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp,version int DEFAULT 1,"editedAt" timestamp,"publishedAt" timestamp,links jsonb DEFAULT '[]',attachments jsonb DEFAULT '[]');
      CREATE TABLE comment (id serial PRIMARY KEY,"parentEntity" text,"parentId" int,"noteId" int REFERENCES note,"commentId" int REFERENCES comment,content text,voter text,"deletedAt" timestamp,"createdAt" timestamp DEFAULT now());
      CREATE TABLE reaction (id serial PRIMARY KEY,"parentEntity" text,"parentId" int,"commentId" int REFERENCES comment);
      CREATE TABLE attachment (id serial PRIMARY KEY,parententity text,parentid int,"noteId" int REFERENCES note,"commentId" int REFERENCES comment,"drepId" int,name text,"url" bytea,"attachmentType" text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
      CREATE TABLE notification (id serial PRIMARY KEY,title text,message text,type text,recipient text,"createdAt" timestamp DEFAULT now());
      CREATE TABLE drep_delegators (drep_id text,stake_address text);
      CREATE TABLE note_publish_request (drep_id int,key text,note_id int,PRIMARY KEY(drep_id,key));`);
      const runner = db.createQueryRunner();
      await runner.connect();
      await new GuardedUploads1796151000000().up(runner);
      await new NoteDeletionIntegrity1796160000000().up(runner);
      await runner.release();
      const service = new NoteService(new NoteRepository(db), null!, null!, {
        getStakeAddressInfo: () => Promise.resolve({ drep_id: null }),
      } as never);
      const module = await Test.createTestingModule({
        controllers: [NoteController, AttachmentController],
        providers: [
          {
            provide: GuardedUploadsService,
            useValue: new GuardedUploadsService(
              db,
              store as unknown as PrivateUploadStore,
              access as UploadAccess,
            ),
          },
          JwtStrategy,
          {
            provide: ConfigService,
            useValue: { get: () => 'delete-test-only' },
          },
          { provide: getDataSourceToken(), useValue: db },
          { provide: NoteService, useValue: service },
          {
            provide: AttachmentService,
            useValue: new AttachmentService(
              new AttachmentRepository(db),
              null!,
            ),
          },
        ],
      }).compile();
      app = module.createNestApplication({ logger: false });
      await app.init();
    });
    beforeEach(async () => {
      objects.clear();
      await db.query(`TRUNCATE upload_event,upload_object_delete, notification,attachment,reaction,comment,note,signature,drep,note_publish_request RESTART IDENTITY CASCADE;
      INSERT INTO drep(id) VALUES(1),(2);
      INSERT INTO signature(id,"drepId","voterId",drep_bech32,"stakeKey") VALUES(1,1,'voter1','drep1','stake1'),(2,2,'voter2','drep2','stake2'),(3,NULL,NULL,NULL,'stake3');
      INSERT INTO note(id,title,content,visibility,"drepId","authorId",attachments) VALUES(1,'Private','Secret','myself',1,99,'[1]'),(2,'Other','Keep','everyone',1,1,'[]');
      INSERT INTO comment(id,"parentEntity","parentId") VALUES(10,'note',1),(11,'note',1),(12,'note',1),(13,'comment',10),(14,'comment',13),(20,'note',2);
      INSERT INTO reaction(id,"parentEntity","parentId") VALUES(1,'note',1),(2,'comment',10),(3,'comment',14),(4,'note',2);
      INSERT INTO attachment(id,parententity,parentid,name,url,"attachmentType") VALUES(1,'note',1,'one',decode('1234','hex'),'pdf'),(2,'drep',1,'two',decode('5678','hex'),'pdf'),(3,'comment',14,'reply',decode('abcd','hex'),'pdf'),(4,'note',2,'keep',decode('efab','hex'),'pdf');
      UPDATE attachment SET "originalName"=name,"mediaType"='application/pdf',"sizeBytes"=2,
       "noteId"=CASE WHEN parententity='note' THEN parentid END,
       "commentId"=CASE WHEN parententity='comment' THEN parentid END,
       "intendedNoteId"=CASE WHEN parententity='comment' THEN 1 END,
       "boundAt"=CASE WHEN parententity IN ('note','comment') THEN now() END;
      INSERT INTO notification(id,title,message,type,recipient,"sourceNoteId") VALUES(1,'New Note','private','info','2',1),(2,'New Reply','reply','info','1',1),(3,'New Note','other','info','2',2),(4,'Proposal Vote','vote','info','1',NULL);
      INSERT INTO note_publish_request VALUES(1,'original-key',1);
      SELECT setval(pg_get_serial_sequence('notification','id'),4);
      SELECT setval(pg_get_serial_sequence('note','id'),2);
      SELECT setval(pg_get_serial_sequence('attachment','id'),4);
      UPDATE note SET "createdAt"='2026-11-30 12:00:00'::timestamp+id*interval '1 second';`);
    });
    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      if (admin) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    it('only profile owner deletes, including recursive children, bytes and notifications; unrelated data and receipts remain', async () => {
      await http().get('/attachments/one').expect(404);
      await http().get('/attachments/one').set('Cookie', cookie(1)).expect(200);
      await remove(1, 1).expect(204);
      for (const table of ['note', 'comment', 'reaction'])
        expect(await db.query(`SELECT id FROM ${table}`)).toHaveLength(1);
      // Legacy profile-only orphans stay stored but cannot be rendered or served.
      expect(await db.query('SELECT id FROM attachment ORDER BY id')).toEqual([
        { id: 2 },
        { id: 4 },
      ]);
      expect(await db.query('SELECT id FROM notification ORDER BY id')).toEqual(
        [{ id: 3 }, { id: 4 }],
      );
      expect(await db.query('SELECT * FROM note_publish_request')).toHaveLength(
        1,
      );
      for (const name of ['one', 'two', 'reply'])
        await http().get(`/attachments/${name}`).expect(404);
      await http().get('/attachments/keep').expect(200);
      await remove(1, 1).expect(404).expect(unavailable);
      for (const actor of [undefined, 1, 2, 3]) {
        const req = http().get('/notes/1/single');
        if (actor) req.set('Cookie', cookie(actor));
        await req.expect(404).expect(unavailable);
      }
    });
    it.each([undefined, 2, 3, 99])(
      'same unavailable response for existing private and absent note, actor %s',
      async (actor) => {
        const before = await snapshot();
        await remove(1, actor).expect(404).expect(unavailable);
        await remove(999, actor).expect(404).expect(unavailable);
        expect(await snapshot()).toEqual(before);
      },
    );
    it('ignores forged identity and rejects an expired session', async () => {
      await remove(1, 2)
        .send({ drep: 1, author: 1, stakeKey: 'stake1' })
        .expect(404)
        .expect(unavailable);
      await http()
        .delete('/notes/1')
        .set(
          'Cookie',
          `${SESSION_COOKIE}=${jwt.sign({ sub: 1, stakeKey: 'stake1', loginMethod: 'hot_wallet' }, { expiresIn: -1 })}`,
        )
        .expect(404)
        .expect(unavailable);
    });
    it('rechecks revoked claims and deleted profiles', async () => {
      await db.query('UPDATE signature SET "voterId"=NULL WHERE id=1');
      await remove(1, 1).expect(404).expect(unavailable);
      await db.query(
        `UPDATE signature SET "voterId"='voter1' WHERE id=1; UPDATE drep SET "deletedAt"=now() WHERE id=1`,
      );
      await remove(1, 1).expect(404).expect(unavailable);
      expect(await db.query('SELECT id FROM note WHERE id=1')).toHaveLength(1);
    });
    it('rolls every child and notification deletion back on failure at the final note', async () => {
      const before = await snapshot();
      await db.query(
        `CREATE FUNCTION fail_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected'; END $$; CREATE TRIGGER fail_delete BEFORE DELETE ON note FOR EACH ROW EXECUTE FUNCTION fail_delete()`,
      );
      try {
        await remove(1, 1).expect(500);
        expect(await snapshot()).toEqual(before);
      } finally {
        await db.query(
          'DROP TRIGGER fail_delete ON note; DROP FUNCTION fail_delete()',
        );
      }
    });
    it('Cancel/no request and GET do not delete; edits and Only me keep children', async () => {
      const before = await snapshot();
      expect(await snapshot()).toEqual(before);
      await http().get('/notes/1').expect(404);
      expect(await snapshot()).toEqual(before);
      for (const body of [
        { version: 1, title: 'Edited' },
        { version: 2, visibility: 'myself' },
      ])
        await http()
          .post('/notes/1/update')
          .set('Cookie', cookie(1))
          .send(body)
          .expect(201);
      await http()
        .post('/notes/new')
        .set('Cookie', cookie(1))
        .send({
          title: 'New private note',
          content: 'Long enough content',
          visibility: 'myself',
          idempotencyKey: 'another-key-341',
        })
        .expect(201);
      const after = await snapshot();
      for (const table of ['comment', 'reaction', 'attachment', 'notification'])
        expect(after[table]).toEqual(before[table]);
      expect(await db.query('SELECT id FROM note')).toHaveLength(3);
    });
    it('validates a single id, never a bulk request', async () => {
      for (const path of ['/notes/1,2', '/notes/0', '/notes/2147483648'])
        await http().delete(path).set('Cookie', cookie(1)).expect(400);
      await http().delete('/notes').set('Cookie', cookie(1)).expect(404);
      expect(await db.query('SELECT id FROM note')).toHaveLength(2);
    });
    it('records notifications from the real note/reply ancestry and never delivers after deletion', async () => {
      await createNoteNotification(
        db,
        { title: 'Comment Reaction', message: 'reaction', type: 'info' },
        1,
        14,
        'comment',
      );
      expect(
        await db.query(
          `SELECT "sourceNoteId" FROM notification WHERE title='Comment Reaction'`,
        ),
      ).toEqual([{ sourceNoteId: 1 }]);
      await remove(1, 1).expect(204);
      await createNoteNotification(
        db,
        { title: 'New Reply', message: 'late', type: 'info' },
        1,
        14,
        'comment',
      );
      await createNoteNotification(
        db,
        { title: 'New Note', message: 'late', type: 'info' },
        1,
        1,
        'note',
      );
      expect(
        await db.query("SELECT id FROM notification WHERE message='late'"),
      ).toHaveLength(0);
    });
    it('rejects new child writes after deletion, and serializes repeated requests', async () => {
      const results = await Promise.all([remove(1, 1), remove(1, 1)]);
      expect(results.map((x) => x.status).sort()).toEqual([204, 404]);
      for (const sql of [
        `INSERT INTO comment ("parentEntity","parentId") VALUES('note',1)`,
        `INSERT INTO comment ("parentEntity","parentId") VALUES('comment',14)`,
        `INSERT INTO reaction ("parentEntity","parentId") VALUES('note',1)`,
        `INSERT INTO attachment (parententity,parentid,name,url) VALUES('note',1,'late',decode('1234','hex'))`,
        `INSERT INTO notification ("sourceNoteId") VALUES(1)`,
      ])
        await expect(db.query(sql)).rejects.toMatchObject({ code: '23503' });
    });
    it('waits for in-flight child insertion and then deletes that child too', async () => {
      const writer = db.createQueryRunner();
      await writer.connect();
      await writer.startTransaction();
      try {
        await writer.query(
          `INSERT INTO comment (id,"parentEntity","parentId") VALUES(30,'comment',14)`,
        );
        let finished = false;
        const deletion = remove(1, 1).then((response) => {
          finished = true;
          return response;
        });
        const [pid] = await writer.manager.query<{ pid: number }[]>(
          'SELECT pg_backend_pid() AS pid',
        );
        let blocked = false;
        for (let attempt = 0; attempt < 100; attempt++) {
          const [row] = await db.query<{ blocked: boolean }[]>(
            `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))) AS blocked`,
            [pid.pid],
          );
          if (row.blocked) {
            blocked = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        expect(blocked).toBe(true);
        expect(finished).toBe(false);
        await writer.commitTransaction();
        expect((await deletion).status).toBe(204);
        expect(
          await db.query('SELECT id FROM comment WHERE id=30'),
        ).toHaveLength(0);
      } finally {
        if (writer.isTransactionActive) await writer.rollbackTransaction();
        await writer.release();
      }
    });
    it('roundtrips migration and backfills only an unambiguous exact historical note link', async () => {
      const migration = new NoteDeletionIntegrity1796160000000();
      const runner = db.createQueryRunner();
      await runner.connect();
      try {
        await migration.down(runner);
        const [{ stamp }] = await db.query<{ stamp: string }[]>(
          `SELECT floor(extract(epoch FROM "createdAt")*1000)::bigint::text AS stamp FROM note WHERE id=1`,
        );
        const link = `(/dreps/drep1?start=${Number(stamp) - 432000000}&end=${stamp})`;
        await db.query(
          `UPDATE notification SET title='New Note',message=$1 WHERE id=1;`,
          ['Go ' + link],
        );
        await migration.up(runner);
        expect(
          await db.query(
            'SELECT id,"sourceNoteId" FROM notification ORDER BY id',
          ),
        ).toEqual([
          { id: 1, sourceNoteId: 1 },
          { id: 2, sourceNoteId: null },
          { id: 3, sourceNoteId: null },
          { id: 4, sourceNoteId: null },
        ]);
        expect(await db.query('SELECT id FROM note')).toHaveLength(2);
        await migration.down(runner);
        await db.query(
          'UPDATE note SET "createdAt"=(SELECT "createdAt" FROM note WHERE id=1) WHERE id=2',
        );
        await migration.up(runner);
        expect(
          await db.query('SELECT "sourceNoteId" FROM notification WHERE id=1'),
        ).toEqual([{ sourceNoteId: null }]);
      } finally {
        await runner.release();
      }
    });

    it('response, reply and both reaction producers associate the actual note', async () => {
      await db.query("UPDATE note SET visibility='everyone' WHERE id=1");
      const notifications = new NotificationsService(null!, null!, null!, db);
      const note = {
        id: 1,
        createdAt: new Date(),
        author: { id: 1, stakeKey: 'stake1', voterId: 'voter1' },
      };
      const notes = {
        findWithAuthor: () => Promise.resolve(note),
        updateTimestamp: () => Promise.resolve(),
      };
      const comments = {
        findById: () => Promise.resolve({ id: 14, voter: 'stake1' }),
      };
      const signatures = { findByStakeKey: () => Promise.resolve({ id: 1 }) };
      const responses = new CommentsService(
        comments as never,
        notes as never,
        signatures as never,
        notifications,
        db,
        access as UploadAccess,
        new ConfigService({}),
      );
      await responses.insertComment(1, 'note', 'Response', 'stake2', 'note', 1);
      await responses.insertComment(
        14,
        'comment',
        'Reply',
        'stake2',
        'note',
        999,
      );
      const reactions = new ReactionsService(
        { createReaction: () => Promise.resolve({ type: 'like' }) } as never,
        signatures as never,
        notes as never,
        comments as never,
        notifications,
      );
      await reactions.insertReaction(1, 'note', 'like', 'stake2');
      await reactions.insertReaction(14, 'comment', 'like', 'stake2');
      expect(
        await db.query(
          `SELECT title,"sourceNoteId" FROM notification WHERE id>4 ORDER BY id`,
        ),
      ).toEqual([
        { title: 'New Comment', sourceNoteId: 1 },
        { title: 'New Reply', sourceNoteId: 1 },
        { title: 'Note Reaction', sourceNoteId: 1 },
        { title: 'Comment Reaction', sourceNoteId: 1 },
      ]);
      await remove(1, 1).expect(204);
      expect(await db.query('SELECT id FROM notification ORDER BY id')).toEqual(
        [{ id: 3 }, { id: 4 }],
      );
    });
    it('answers child writes under a removed note with the unavailable 404', async () => {
      await remove(1, 1).expect(204);
      const notes = {
        findWithAuthor: () => Promise.resolve(null),
        updateTimestamp: () => Promise.resolve(),
      };
      const insert = (sql: string) => () =>
        db.query(sql).then(() => ({ id: 0, createdAt: new Date() }));
      const responses = new CommentsService(
        null!,
        notes as never,
        null!,
        null!,
        db,
        access as UploadAccess,
        new ConfigService({}),
      );
      await expect(
        responses.insertComment(14, 'comment', 'Late', 'stake2', 'note', 1),
      ).rejects.toMatchObject({ response: unavailable });
      const reactions = new ReactionsService(
        {
          createReaction: insert(
            `INSERT INTO reaction ("parentEntity","parentId") VALUES('note',1)`,
          ),
        } as never,
        null!,
        notes as never,
        null!,
        null!,
      );
      await expect(
        reactions.insertReaction(1, 'note', 'like', 'stake2'),
      ).rejects.toMatchObject({ response: unavailable });
    });

    it('delivers note notifications only to an existing recipient', async () => {
      const content = { title: 'New Comment', message: 'm', type: 'info' };
      await createNoteNotification(db, content as never, undefined!, 2, 'note');
      await createNoteNotification(db, content as never, 777, 2, 'note');
      await createNoteNotification(db, content as never, 1, 2, 'note');
      expect(
        await db.query('SELECT recipient FROM notification WHERE id>4'),
      ).toEqual([{ recipient: '1' }]);
    });

    it('keeps a staged profile upload used by another note without touching that note', async () => {
      await db.query(`UPDATE note SET attachments='[2]' WHERE id=2`);
      await remove(1, 1).expect(204);
      expect(await db.query('SELECT id FROM attachment ORDER BY id')).toEqual([
        { id: 2 },
        { id: 4 },
      ]);
      // An old profile-only row is retained but never made readable by a URL in another note.
      await http().get('/attachments/two').set('Cookie', cookie(1)).expect(404);
    });

    it.each(['everyone', 'delegators', 'myself'])(
      'non-owner cannot delete %s notes',
      async (visibility) => {
        await db.query('UPDATE note SET visibility=$1 WHERE id=1', [
          visibility,
        ]);
        await remove(1, 2).expect(404).expect(unavailable);
        expect(await db.query('SELECT id FROM note WHERE id=1')).toHaveLength(
          1,
        );
      },
    );
    it('already unavailable notes are not partly deleted', async () => {
      await db.query('UPDATE note SET "deletedAt"=now() WHERE id=1');
      const before = await snapshot();
      await remove(1, 1).expect(404).expect(unavailable);
      expect(await snapshot()).toEqual(before);
    });
    it('accepts guarded pending uploads under the integrity trigger and removes bound/pending RustFS objects with the note', async () => {
      await db.query("UPDATE note SET visibility='everyone' WHERE id=1");
      const png = Buffer.from(
        '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082',
        'hex',
      );
      const upload = await http()
        .post('/attachments/add')
        .set('Cookie', cookie(1))
        .attach('attachment', png, 'a.png')
        .field('parentEntity', 'note')
        .field('parentId', '1')
        .expect(201);
      const image = await http()
        .post('/attachments/responses/1')
        .set('Cookie', cookie(3))
        .attach('attachment', png, 'a.png')
        .expect(201);
      await http()
        .post('/notes/1/update')
        .set('Cookie', cookie(1))
        .send({ version: 1, attachments: [Number(upload.body.id)] })
        .expect(201);
      await db.query(
        `INSERT INTO comment(id,"parentId","parentEntity",content,voter) VALUES(41,1,'note',$1,'stake3')`,
        [image.body.url],
      );
      await db.transaction((manager) =>
        bindResponseUploads(
          manager,
          41,
          1,
          'stake3',
          String(image.body.url),
          'https://api.1694.io',
        ),
      );
      expect(objects.size).toBe(2);
      await remove(1, 1).expect(204);
      expect(
        await db.query('SELECT id FROM attachment WHERE NOT legacy'),
      ).toEqual([]);
      const moduleUploads = new GuardedUploadsService(
        db,
        store as unknown as PrivateUploadStore,
        access as UploadAccess,
      );
      await moduleUploads.cleanup();
      expect(objects.size).toBe(0);
    });
  },
);
