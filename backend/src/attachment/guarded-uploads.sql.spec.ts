import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { AttachmentController } from './attachment.controller';
import { AttachmentService } from './attachment.service';
import { CommentsController } from '../comments/comments.controller';
import { CommentsService } from '../comments/comments.service';
import { InteractionService } from '../interactions/interactions.service';
import { InteractionRateLimits1796156000000 } from '../migrations/1796156000000-InteractionRateLimits';
import {
  checkNoteUploads,
  bindNoteUploads,
  bindResponseUploads,
  responseUploadIds,
  referencedUploadIds,
  uploadReceiptsByText,
} from './upload-bindings';
import 'reflect-metadata';
import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource } from 'typeorm';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { GuardedUploadsService } from './guarded-uploads.service';
import { PrivateUploadStore } from './private-upload.store';
import { UploadAccess } from './upload-access';
import { GuardedUploads1796151000000 } from '../migrations/1796151000000-GuardedUploads';
import { UPLOAD_MAX_BYTES, UPLOAD_QUOTA_MESSAGE } from './upload-contract';

describe.skipIf(!process.env.UPLOADS_TEST_DATABASE_URL)(
  'guarded uploads with PostgreSQL',
  () => {
    let db: DataSource;
    let admin: DataSource;
    let uploads: GuardedUploadsService;
    let app: INestApplication;
    const jwt = new JwtService({ secret: 'upload-boundary-test' });
    const cookie = (actor = 1) =>
      `__Host-session1694=${jwt.sign({ sub: actor, stakeKey: `stake${actor}`, loginMethod: 'hot_wallet' }, { expiresIn: '1h' })}`;
    const http = () => request(app.getHttpServer() as Server);
    const postFile = (path: string, actor = 1, bytes = png) =>
      http()
        .post(path)
        .set('Cookie', cookie(actor))
        .attach('attachment', bytes, {
          filename: 'chart.png',
          contentType: 'text/html',
        });
    const commentsService = () =>
      new CommentsService(
        new InteractionService(
          db,
          { resolveReader: (stake?: string) => access.reader(stake) } as never,
          new ConfigService({ PUBLIC_API_ORIGIN: 'https://api.1694.io' }),
        ),
      );
    const schema = `uploads_${randomUUID().replaceAll('-', '')}`;
    const objects = new Map<string, Buffer>();
    const store = {
      put: vi.fn(async (key: string, bytes: Buffer) => {
        objects.set(key, bytes);
      }),
      get: vi.fn(async (key: string) => {
        if (!objects.has(key)) throw new Error('missing');
        return Readable.from(objects.get(key));
      }),
      remove: vi.fn(async (key: string) => {
        objects.delete(key);
      }),
    };
    const accessReader = (stake?: string) =>
      Promise.resolve({
        ownedDrepIds: stake === 'stake1' ? [1] : stake === 'stake4' ? [2] : [],
        delegatedDrepIds: stake === 'stake2' ? [1] : [],
        delegationCheckFailed: false,
      });
    const access = { reader: vi.fn(accessReader) };
    const png = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082',
      'hex',
    );
    const file = (bytes = png, name = 'chart.png') =>
      ({
        buffer: bytes,
        size: bytes.length,
        originalname: name,
        mimetype: 'text/plain',
      }) as Express.Multer.File;
    const upload = (stake = 'stake1', patch: object = {}, bytes = png) =>
      uploads.upload(file(bytes), stake, { parentEntity: 'note', ...patch });
    const rows = <T>(sql: string, params: unknown[] = []) =>
      db.query<T[]>(sql, params);
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: process.env.UPLOADS_TEST_DATABASE_URL,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: process.env.UPLOADS_TEST_DATABASE_URL,
        extra: { options: `-c search_path=${schema}`, max: 8 },
      }).initialize();
      await db.query(`CREATE TABLE drep (id serial PRIMARY KEY,"deletedAt" timestamp);
  CREATE TABLE signature (id int PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text);
  CREATE TABLE note (id serial PRIMARY KEY,"drepId" int,"authorId" int,visibility text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp,"deletedAt" timestamp, attachments jsonb DEFAULT '[]');
  CREATE TABLE comment (id serial PRIMARY KEY,"parentId" int,"parentEntity" text,voter text,content text,"createdAt" timestamp DEFAULT now(),"deletedAt" timestamp);
  CREATE TABLE reaction (id serial PRIMARY KEY,"parentId" int,"parentEntity" text,type text,voter text,"createdAt" timestamp DEFAULT now(),"deletedAt" timestamp,UNIQUE(voter,type,"parentId","parentEntity"));
  CREATE TABLE notification (id serial PRIMARY KEY,title text,message text,type text,recipient text,"sourceNoteId" int);
  CREATE TABLE attachment (id serial PRIMARY KEY,name text UNIQUE NOT NULL,url bytea NOT NULL,parententity text,parentid int,"noteId" int,"commentId" int,"drepId" int,"attachmentType" text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
  INSERT INTO note (id,"drepId",visibility) VALUES (10,1,'delegators');
  INSERT INTO attachment (name,url,parententity,parentid,"attachmentType") VALUES ('old.png',decode('89504e470d0a1a0a','hex'),'note',10,'png'),('orphan.png',decode('89504e470d0a1a0a','hex'),'drep',1,'png');`);
      const runner = db.createQueryRunner();
      await runner.connect();
      const migration = new GuardedUploads1796151000000();
      await migration.up(runner);
      expect(
        await rows<{ noteId: number }>(
          `SELECT "noteId" FROM attachment WHERE name='old.png'`,
        ),
      ).toEqual([{ noteId: 10 }]);
      await migration.down(runner);
      expect(
        await rows<{ noteId: number }>(
          `SELECT "noteId" FROM attachment WHERE name='old.png'`,
        ),
      ).toEqual([{ noteId: null }]);
      expect(
        (
          await rows<{ attachments: number[] }>(
            'SELECT attachments FROM note WHERE id=10',
          )
        )[0].attachments,
      ).toEqual([]);
      await migration.up(runner);
      await new InteractionRateLimits1796156000000().up(runner);
      await runner.release();
      uploads = new GuardedUploadsService(
        db,
        store as unknown as PrivateUploadStore,
        access as unknown as UploadAccess,
      );
      const module = await Test.createTestingModule({
        controllers: [AttachmentController, CommentsController],
        providers: [
          { provide: AttachmentService, useValue: {} },
          { provide: GuardedUploadsService, useValue: uploads },
          { provide: CommentsService, useValue: commentsService() },
          JwtStrategy,
          {
            provide: ConfigService,
            useValue: new ConfigService({ JWT_SECRET: 'upload-boundary-test' }),
          },
          {
            provide: getDataSourceToken(),
            useValue: {
              getRepository: () => ({
                findOne: async ({ where }: { where: { id: number } }) =>
                  (
                    await rows<{ id: number; stakeKey: string }>(
                      'SELECT id,"stakeKey" FROM signature WHERE id=$1',
                      [where.id],
                    )
                  )[0],
              }),
            },
          },
        ],
      }).compile();
      app = module.createNestApplication({ logger: false });
      await app.init();
    });
    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      if (admin) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    beforeEach(async () => {
      objects.clear();
      vi.clearAllMocks();
      access.reader.mockImplementation(accessReader);
      await db.query(`TRUNCATE attachment,upload_event,upload_object_delete,comment,reaction,notification,interaction_rate_event,note,signature,drep RESTART IDENTITY;
  INSERT INTO drep VALUES (1,NULL),(2,NULL);
  INSERT INTO signature VALUES (1,1,'voter1','drep1','stake1'),(4,2,'voter4','drep2','stake4'),(2,NULL,NULL,NULL,'stake2'),(3,NULL,NULL,NULL,'stake3');
  INSERT INTO note (id,"drepId",visibility) VALUES (10,1,'delegators'),(11,1,'everyone'),(12,1,'myself'),(13,2,'everyone');`);
    });
    it('requires a claimed owner for note uploads and derives the uploader', async () => {
      await expect(upload('')).rejects.toMatchObject({ status: 401 });
      await expect(upload('stake2')).rejects.toMatchObject({ status: 403 });
      await expect(upload('stake1', { parentId: 13 })).rejects.toMatchObject({
        status: 404,
      });
      const receipt = await upload('stake1', {
        voter: 'stake4',
        stakeKey: 'stake4',
      });
      expect(receipt.url).toMatch(/^\/attachments\/files\/[0-9a-f-]{36}$/);
      expect(receipt.name).toBe('chart.png');
      expect(receipt.mediaType).toBe('image/png');
      const [stored] = await rows<{
        uploader: string;
        url: null;
        objectKey: string;
      }>('SELECT * FROM attachment');
      expect(stored.uploader).toBe('stake1');
      expect(stored.url).toBeNull();
      expect(objects.get(stored.objectKey)).toEqual(png);
      expect(JSON.stringify(receipt)).not.toContain('bucket');
      expect(JSON.stringify(receipt)).not.toContain('objectKey');
    });
    it('accepts same-name files independently and serves untied files to their uploader only', async () => {
      const a = await upload();
      const b = await upload('stake4');
      expect(a.publicId).not.toBe(b.publicId);
      await expect(uploads.read(a.publicId, undefined)).rejects.toMatchObject({
        status: 404,
      });
      await expect(uploads.read(a.publicId, 'stake4')).rejects.toMatchObject({
        status: 404,
      });
      expect((await uploads.read(a.publicId, 'stake1')).mediaType).toBe(
        'image/png',
      );
    });
    it('applies the 10 MB content limit and rejects forbidden/disguised types', async () => {
      const boundary = Buffer.alloc(UPLOAD_MAX_BYTES);
      png.copy(boundary);
      await expect(upload('stake1', {}, boundary)).resolves.toMatchObject({
        sizeBytes: UPLOAD_MAX_BYTES,
      });
      await expect(
        upload('stake1', {}, Buffer.concat([boundary, Buffer.from('x')])),
      ).rejects.toMatchObject({
        status: 413,
        response: {
          sizeBytes: UPLOAD_MAX_BYTES + 1,
          limitBytes: UPLOAD_MAX_BYTES,
        },
      });
      for (const bytes of [
        Buffer.from('<html>bad</html>'),
        Buffer.from('<svg></svg>'),
        Buffer.from('a movie'),
      ])
        await expect(upload('stake1', {}, bytes)).rejects.toMatchObject({
          status: 400,
        });
    });
    it('permits a non-owner response image only for a readable non-only-me note', async () => {
      await expect(
        upload('stake2', { kind: 'response', noteId: 10 }),
      ).resolves.toMatchObject({ mediaType: 'image/png' });
      await expect(
        upload('stake3', { kind: 'response', noteId: 10 }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        upload('stake1', { kind: 'response', noteId: 12 }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        upload(
          'stake2',
          { kind: 'response', noteId: 11 },
          Buffer.from('%PDF-1.7\n'),
        ),
      ).rejects.toMatchObject({ status: 400 });
    });
    it('serializes combined response and note hourly admissions, isolates stake keys', async () => {
      await Promise.all(Array.from({ length: 19 }, () => upload()));
      const results = await Promise.allSettled([
        upload(),
        upload('stake1', { kind: 'response', noteId: 11 }),
      ]);
      expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      const failed = results.find((x) => x.status === 'rejected');
      if (!failed || failed.status !== 'rejected')
        throw new Error('Expected quota rejection');
      expect(failed.reason).toMatchObject({
        status: 429,
        response: { message: UPLOAD_QUOTA_MESSAGE },
      });
      expect(objects.size).toBe(20);
      await expect(upload('stake4')).resolves.toHaveProperty('id');
      await db.query(
        `UPDATE upload_event SET created_at=now()-interval '61 minutes'`,
      );
      await expect(upload()).resolves.toHaveProperty('id');
    });
    it('enforces unused bytes inclusively and releases only after an actual tie or expiry', async () => {
      const a = await upload();
      await db.query('UPDATE attachment SET "sizeBytes"=95000000 WHERE id=$1', [
        a.id,
      ]);
      const six = Buffer.alloc(6_000_000);
      png.copy(six);
      const five = six.subarray(0, 5_000_000);
      await expect(upload('stake1', {}, six)).rejects.toMatchObject({
        status: 429,
      });
      await expect(upload('stake1', {}, five)).resolves.toHaveProperty('id');
      expect(store.put).toHaveBeenCalledTimes(2);
    });
    it('expires only unused new uploads at 24 hours and retries object deletion failures', async () => {
      const a = await upload();
      await db.query(
        `UPDATE attachment SET "createdAt"=now()-interval '23 hours'`,
      );
      await uploads.cleanup();
      expect((await rows('SELECT * FROM attachment')).length).toBe(1);
      await db.query(
        `UPDATE attachment SET "createdAt"=now()-interval '24 hours'`,
      );
      store.remove.mockRejectedValueOnce(new Error('offline'));
      await uploads.cleanup();
      expect((await rows('SELECT * FROM attachment')).length).toBe(0);
      expect(objects.size).toBe(1);
      expect((await rows('SELECT * FROM upload_object_delete')).length).toBe(1);
      await uploads.cleanup();
      expect(objects.size).toBe(0);
      expect(await rows('SELECT * FROM upload_object_delete')).toEqual([]);
      await expect(uploads.read(a.publicId, 'stake1')).rejects.toMatchObject({
        status: 404,
      });
    });
    it('preserves legacy bytes, old addresses and orphan rows without guessing from text', async () => {
      await db.query(
        `INSERT INTO attachment(name,url,parententity,parentid,"noteId","attachmentType","legacy", "publicId", "mediaType","sizeBytes","boundAt") VALUES
  ('old.png',$1,'note',10,10,'png',true,$2,'image/png',68,now()),
  ('orphan.png',$1,'drep',1,NULL,'png',true,$3,'image/png',68,NULL)`,
        [png, randomUUID(), randomUUID()],
      );
      expect((await uploads.read('old.png', 'stake2')).mediaType).toBe(
        'image/png',
      );
      await expect(uploads.read('old.png', undefined)).rejects.toMatchObject({
        status: 404,
      });
      await expect(uploads.read('orphan.png', 'stake1')).rejects.toMatchObject({
        status: 404,
      });
      const receipts = await uploadReceiptsByText(db.manager, [10, 11], 'note');
      expect(receipts.get(10)).toEqual([
        expect.objectContaining({ legacyUrl: '/attachments/old.png' }),
      ]);
      expect(receipts.get(11)).toEqual([]);
      await db.query(
        `UPDATE attachment SET "createdAt"=now()-interval '48 hours'`,
      );
      await uploads.cleanup();
      expect((await rows('SELECT * FROM attachment')).length).toBe(2);
    });
    it('authenticates both upload routes before reading multipart bytes; expired/forged sessions cannot upload', async () => {
      for (const path of ['/attachments/add', '/attachments/responses/11']) {
        await http()
          .post(path)
          .attach('attachment', png, 'chart.png')
          .expect(401);
        await http()
          .post(path)
          .set('Cookie', '__Host-session1694=forged')
          .attach('attachment', png, 'chart.png')
          .expect(401);
        await postFile(path, 2).expect(path.endsWith('/add') ? 403 : 201);
      }
      await db.query('DELETE FROM signature WHERE id=2');
      await postFile('/attachments/responses/11', 2).expect(401);
    });
    it('caps multipart uploads with structured lower-bound size errors before storing an object', async () => {
      const boundary = Buffer.alloc(UPLOAD_MAX_BYTES);
      png.copy(boundary);
      await postFile('/attachments/add', 1, boundary).expect(201);
      const result = await postFile(
        '/attachments/add',
        1,
        Buffer.concat([boundary, Buffer.from('x')]),
      ).expect(413);
      expect(result.body).toMatchObject({
        limitBytes: UPLOAD_MAX_BYTES,
        sizeIsLowerBound: true,
      });
      expect(objects.size).toBe(1);
    });
    it('streams through the API with MIME,nosniff,no-store and never redirects or leaks storage details', async () => {
      const a = await upload();
      const result = await http()
        .get(a.url)
        .set('Cookie', cookie())
        .expect(200);
      expect(result.headers['content-type']).toBe('image/png');
      expect(result.headers['x-content-type-options']).toBe('nosniff');
      expect(result.headers['cache-control']).toBe('private, no-store');
      expect(result.headers.location).toBeUndefined();
      expect(result.body).toEqual(png);
      const missing = await http()
        .get('/attachments/files/' + randomUUID())
        .expect(404);
      const denied = await http().get(a.url).expect(404);
      expect(denied.body).toEqual(missing.body);
      expect(store.get).toHaveBeenCalledTimes(1);
    });
    it('binds note uploads atomically only to their own note, not another owner or a second note', async () => {
      const a = await upload();
      await db.transaction(async (manager) => {
        await checkNoteUploads(manager, [a.id], 1, 'stake1', 10);
        await bindNoteUploads(manager, [a.id], 10);
      });
      await expect(
        db.transaction((manager) =>
          checkNoteUploads(manager, [a.id], 1, 'stake1', 11),
        ),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        db.transaction((manager) =>
          checkNoteUploads(manager, [a.id], 2, 'stake4', 13),
        ),
      ).rejects.toMatchObject({ status: 400 });
      await expect(uploads.read(a.publicId, undefined)).rejects.toMatchObject({
        status: 404,
      });
      await expect(uploads.read(a.publicId, 'stake3')).rejects.toMatchObject({
        status: 404,
      });
      expect((await uploads.read(a.publicId, 'stake2')).id).toBe(a.id);
      expect((await uploads.read(a.publicId, 'stake1')).id).toBe(a.id);
      await db.query(`UPDATE note SET visibility='myself' WHERE id=10`);
      await expect(uploads.read(a.publicId, 'stake2')).rejects.toMatchObject({
        status: 404,
      });
      expect((await uploads.read(a.publicId, 'stake1')).id).toBe(a.id);
      await db.query(
        `UPDATE attachment SET "createdAt"=now()-interval '48 hours'`,
      );
      await uploads.cleanup();
      expect(await rows('SELECT id FROM attachment')).toHaveLength(1);
    });
    it('keeps a restricted note file tied to its source when public responses quote its address', async () => {
      const a = await upload();
      await db.transaction(async (m) => {
        await checkNoteUploads(m, [a.id], 1, 'stake1', 10);
        await bindNoteUploads(m, [a.id], 10);
      });
      const [response] = await rows<{ id: number }>(
        `INSERT INTO comment("parentId","parentEntity",content,voter) VALUES(11,'note',$1,'stake1') RETURNING id`,
        [a.url],
      );
      expect(
        await db.transaction((m) =>
          bindResponseUploads(
            m,
            response.id,
            11,
            'stake1',
            a.url,
            'https://api.1694.io',
          ),
        ),
      ).toEqual([]);
      await http()
        .get(a.url + '?noteId=11')
        .set('Referer', 'https://1694.io/notes/11')
        .expect(404);
      await db.query('DELETE FROM comment WHERE id=$1', [response.id]);
      await uploads.cleanup();
      expect((await uploads.read(a.publicId, 'stake2')).id).toBe(a.id);
    });
    it('ties a response image once to its uploader and target note and returns only its tied ids', async () => {
      const a = await upload('stake2', { kind: 'response', noteId: 10 });
      await db.query(
        `INSERT INTO comment(id,"parentId","parentEntity",content,voter) VALUES (1,10,'note',$1,'stake3'),(2,11,'note',$1,'stake2'),(3,10,'note',$1,'stake2'),(4,10,'note',$1,'stake2')`,
        [a.url],
      );
      const bind = (id: number, note: number, stake: string) =>
        db.transaction((m) =>
          bindResponseUploads(
            m,
            id,
            note,
            stake,
            `![pic](${a.url})`,
            'https://api.1694.io',
          ),
        );
      expect(await bind(1, 10, 'stake3')).toEqual([]);
      expect(await bind(2, 11, 'stake2')).toEqual([]);
      expect(await bind(3, 10, 'stake2')).toEqual([a.id]);
      expect(await bind(4, 10, 'stake2')).toEqual([]);
      expect(await responseUploadIds(db.manager, 3)).toEqual([a.id]);
      expect(await responseUploadIds(db.manager, 4)).toEqual([]);
      const listed = await uploadReceiptsByText(db.manager, [3, 4], 'response');
      expect([...listed.entries()]).toEqual([
        [
          3,
          [
            {
              id: a.id,
              publicId: a.publicId,
              name: a.name,
              mediaType: a.mediaType,
              sizeBytes: a.sizeBytes,
              url: a.url,
            },
          ],
        ],
        [4, []],
      ]);
      await db.query('DELETE FROM comment WHERE id=4');
      await uploads.cleanup();
      expect((await uploads.read(a.publicId, 'stake1')).id).toBe(a.id);
      await expect(uploads.read(a.publicId, 'stake3')).rejects.toMatchObject({
        status: 404,
      });
      await db.query('DELETE FROM comment WHERE id=3');
      await uploads.cleanup();
      expect(objects.size).toBe(0);
    });
    it('does not retain an untied upload just because another response quotes it', async () => {
      const a = await upload('stake2', { kind: 'response', noteId: 10 });
      await db.query(
        `INSERT INTO comment(id,"parentId","parentEntity",content,voter) VALUES(1,10,'note',$1,'stake3')`,
        [a.url],
      );
      await db.transaction((m) =>
        bindResponseUploads(m, 1, 10, 'stake3', a.url, 'https://api.1694.io'),
      );
      await db.query(
        `UPDATE attachment SET "createdAt"=now()-interval '24 hours'`,
      );
      await uploads.cleanup();
      expect(objects.size).toBe(0);
    });
    it('releases the unused-byte quota after a valid response tie and removes objects with the note', async () => {
      const a = await upload('stake2', { kind: 'response', noteId: 11 });
      await db.query('UPDATE attachment SET "sizeBytes"=95000000 WHERE id=$1', [
        a.id,
      ]);
      await db.query(
        `INSERT INTO comment(id,"parentId","parentEntity",content,voter) VALUES(1,11,'note',$1,'stake2')`,
        [a.url],
      );
      await db.transaction((m) =>
        bindResponseUploads(m, 1, 11, 'stake2', a.url, 'https://api.1694.io'),
      );
      const six = Buffer.alloc(6_000_000);
      png.copy(six);
      await expect(
        upload('stake2', { kind: 'response', noteId: 11 }, six),
      ).resolves.toHaveProperty('id');
      await db.query('DELETE FROM note WHERE id=11');
      await uploads.cleanup();
      expect(objects.size).toBe(0);
    });
    it('moves legacy bytes idempotently without rewriting addresses or deleting orphan files', async () => {
      await db.query(
        `INSERT INTO attachment(name,url,parententity,parentid,"noteId","attachmentType",legacy,"originalName","publicId","mediaType","sizeBytes","boundAt") VALUES
       ('old.png',$1,'note',10,10,'png',true,'old.png',$2,'image/png',68,now()),('orphan.png',$1,'drep',1,NULL,'png',true,'orphan.png',$3,'image/png',68,NULL)`,
        [png, randomUUID(), randomUUID()],
      );
      expect(await uploads.migrateLegacy()).toEqual({
        oldAddresses: '2',
        unrecorded: '1',
        moved: 2,
      });
      expect(await uploads.migrateLegacy()).toEqual({
        oldAddresses: '2',
        unrecorded: '1',
        moved: 0,
      });
      const result = await http()
        .get('/attachments/old.png')
        .set('Cookie', cookie(2))
        .expect(200);
      expect(result.body).toEqual(png);
      await http().get('/attachments/old.png').expect(404);
      await http()
        .get('/attachments/orphan.png')
        .set('Cookie', cookie())
        .expect(404);
      expect(objects.size).toBe(2);
      expect(
        await rows('SELECT id FROM attachment WHERE url IS NOT NULL'),
      ).toEqual([]);
    });
    it('rolls back failed storage writes without keeping bytes or quota admissions', async () => {
      store.put.mockRejectedValueOnce(
        new Error('private storage host/bucket failed'),
      );
      await expect(upload()).rejects.toMatchObject({ status: 503 });
      expect(await rows('SELECT id FROM attachment')).toEqual([]);
      expect(await rows('SELECT id FROM upload_event')).toEqual([]);
    });
    it('extracts only exact API addresses, not another host, path or query', () => {
      const id = randomUUID();
      expect(
        referencedUploadIds(
          `![a](/attachments/files/${id}) ![b](https://evil.test/attachments/files/${id}) ![c](https://api.1694.io/attachments/files/${id}?x=1)`,
          'https://api.1694.io',
        ),
      ).toEqual([id]);
    });
    it('stores response ties through the real authenticated route and ignores the body voter and root', async () => {
      const a = await upload('stake2', { kind: 'response', noteId: 10 });
      const result = await http()
        .post('/comments/10/note/add')
        .set('Cookie', cookie(2))
        .send({
          comment: `![own](${a.url})`,
          voter: 'stake1',
          rootEntity: 'note',
          rootEntityId: 11,
        })
        .expect(201);
      expect(result.body).toMatchObject({
        voter: 'stake2',
        attachments: [a.id],
        uploads: [{ id: a.id, publicId: a.publicId, url: a.url }],
      });
      expect(
        await rows(
          'SELECT id FROM note WHERE id=10 AND "updatedAt" IS NOT NULL',
        ),
      ).toHaveLength(1);
      const responseId = Number(result.body.id);
      await http()
        .post('/comments/10/note/remove')
        .set('Cookie', cookie(3))
        .send({ id: responseId, voter: 'stake2' })
        .expect(404);
      expect(await responseUploadIds(db.manager, responseId)).toEqual([a.id]);
      await http()
        .post('/comments/10/note/remove')
        .set('Cookie', cookie(2))
        .send({ id: responseId, voter: 'stake3' })
        .expect(201);
      await uploads.cleanup();
      expect(objects.size).toBe(0);
    });
    it('reports the legacy migration counts including zero and never infers ties from text', async () => {
      expect(await uploads.migrateLegacy()).toEqual({
        oldAddresses: '0',
        unrecorded: '0',
        moved: 0,
      });
    });
    it('refuses rollback after a new upload rather than losing private objects', async () => {
      await upload();
      const runner = db.createQueryRunner();
      await runner.connect();
      try {
        await expect(
          new GuardedUploads1796151000000().down(runner),
        ).rejects.toThrow('Restore database bytes');
      } finally {
        await runner.release();
      }
      expect(objects.size).toBe(1);
      expect(await rows('SELECT id FROM attachment')).toHaveLength(1);
    });
    it('rejects out-of-range note and parent ids before any storage write', async () => {
      await postFile('/attachments/responses/2147483648').expect(400);
      await postFile('/attachments/add')
        .field('parentEntity', 'note')
        .field('parentId', '2147483648')
        .expect(400);
      expect(objects.size).toBe(0);
      expect(await rows('SELECT id FROM upload_event')).toEqual([]);
    });
  },
);
