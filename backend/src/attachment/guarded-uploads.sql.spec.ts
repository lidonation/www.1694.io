import { ActionsProposalsController } from '../actions-proposals/actions-proposals.controller';
import { ActionsProposalsService } from '../actions-proposals/actions-proposals.service';
import { BudgetCommentUploads1796320000000 } from '../migrations/1796320000000-BudgetCommentUploads';
import {
  BudgetCommentUploads,
  verifyBudgetComment,
} from './budget-comment-uploads';
import { BudgetInteractionService } from '../actions-proposals/budget-interaction.service';
import type { BudgetPollRegistry } from '../actions-proposals/budget-registry.contract';
import type { Signature } from '../entities/signatures.entity';
import { of, throwError } from 'rxjs';
import { Test } from '@nestjs/testing';
import {
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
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
import { reconcileBudgetPublications } from '../upkeep/shared/uploads/budget-publications';
import {
  deleteQueuedFiles,
  removeExpiredUploads,
} from '../upkeep/shared/uploads/upload-cleanup';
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
    let budgetUploads: BudgetCommentUploads;
    let budget: BudgetInteractionService;
    let cycleOpen = true;
    let mutationRefused = false;
    const source = 'https://govtool.test/api';
    const budgetTarget = { source, proposalId: '1' };
    let published: { id: string; attributes: object };
    const relay = {
      post: vi.fn((_url: string, body: { data: object }) => {
        published = { id: '10', attributes: body.data };
        return of({ data: { data: published } });
      }),
      get: vi.fn(() => of({ data: { data: published } })),
    };
    const session = { id: 2, stakeKey: 'stake2' } as Signature;
    const image = (stake = 'stake2', proposalId = '1') =>
      uploads.upload(file(), stake, {
        kind: 'budget-comment',
        budget: { source, proposalId },
      });
    const publish = async (
      content: string,
      externalId = '10',
      stake = 'stake2',
      proposalId = '1',
    ) => {
      const verified = verifyBudgetComment(
        {
          data: {
            id: externalId,
            attributes: { bd_proposal_id: proposalId, comment_text: content },
          },
        },
        { source, proposalId, parentId: null, content },
      );
      const id = await budgetUploads.remember(
        verified,
        stake,
        'https://api.1694.io',
      );
      await db.transaction((manager) => budgetUploads.bind(manager, id));
      return id;
    };
    const jwt = new JwtService({ secret: 'upload-boundary-test' });
    const cookie = (actor = 1) =>
      `__Host-session1694=${jwt.sign({ sub: actor, stakeKey: `stake${actor}`, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`;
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
    /** What the queue's clean-up job runs every minute (#814). */
    const cleanup = async () => {
      await removeExpiredUploads(db);
      return deleteQueuedFiles(db, store);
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
      await new BudgetCommentUploads1796320000000().up(runner);
      await runner.release();
      budgetUploads = new BudgetCommentUploads(db, true);
      uploads = new GuardedUploadsService(
        db,
        store as unknown as PrivateUploadStore,
        access as unknown as UploadAccess,
        budgetUploads,
      );
      const registry: BudgetPollRegistry = {
        withCurrent: (_id, operation) =>
          db.transaction((manager) =>
            operation(
              { proposalId: '1', pollId: '2', open: true, responses: [] },
              manager,
              async () => {
                if (mutationRefused)
                  throw new ServiceUnavailableException(
                    'A mutation is already in progress.',
                  );
              },
            ),
          ),
      };
      budget = new BudgetInteractionService(
        db,
        relay as never,
        new ConfigService({ PDF_BASE_URL: source }),
        {
          resolve: async () => ({
            ownedDrepId: null,
            govTool: {
              stakeKey: 'stake2',
              drepId: null,
              accessToken: 'fixture',
              expiresAt: new Date(Date.now() + 60000),
            },
          }),
        },
        { isOpen: async () => cycleOpen },
        undefined,
        registry,
        budgetUploads,
        uploads,
      );
      const module = await Test.createTestingModule({
        controllers: [
          AttachmentController,
          CommentsController,
          ActionsProposalsController,
        ],
        providers: [
          { provide: AttachmentService, useValue: {} },
          {
            provide: ActionsProposalsService,
            useValue: {
              uploadCommentImage: budget.uploadCommentImage.bind(budget),
              createComment: budget.createComment.bind(budget),
            },
          },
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
      cycleOpen = true;
      mutationRefused = false;
      await db.query(
        'TRUNCATE budget_comment_publication,budget_comment_attempt CASCADE',
      );
      objects.clear();
      vi.clearAllMocks();
      access.reader.mockImplementation(accessReader);
      await db.query(`TRUNCATE attachment,upload_event,upload_object_delete,comment,reaction,notification,interaction_rate_event,note,signature,drep RESTART IDENTITY;
  INSERT INTO drep VALUES (1,NULL),(2,NULL);
  INSERT INTO signature VALUES (1,1,'voter1','drep1','stake1'),(4,2,'voter4','drep2','stake4'),(2,NULL,NULL,NULL,'stake2'),(3,NULL,NULL,NULL,'stake3');
  INSERT INTO note (id,"drepId",visibility) VALUES (10,1,'delegators'),(11,1,'everyone'),(12,1,'myself'),(13,2,'everyone');`);
    });
    it('uses the real cookie session and policy through the budget upload route', async () => {
      await http()
        .post('/actions-proposals/1/comments/images')
        .attach('attachment', png, 'chart.png')
        .expect(401);
      cycleOpen = false;
      await postFile('/actions-proposals/1/comments/images', 2).expect(403);
      expect(store.put).not.toHaveBeenCalled();
      cycleOpen = true;
      await postFile('/actions-proposals/1/comments/images', 3).expect(403);
      const uploaded = await postFile(
        '/actions-proposals/1/comments/images',
        2,
      ).expect(201);
      const saved = uploaded.body as {
        publicId: string;
        url: string;
        id: number;
      };
      await http().get(saved.url).expect(404);
      const result = await http()
        .post('/actions-proposals/1/comments')
        .set('Cookie', cookie(2))
        .send({
          data: {
            comment_text: `![x](${saved.url})`,
            stakeKey: 'stake3',
            externalId: '900',
          },
        })
        .expect(201);
      expect(result.body).toMatchObject({
        data: { id: '10', attributes: { tiedUploadIds: [saved.id] } },
      });
      await http()
        .get(saved.url)
        .expect(200)
        .expect('Content-Type', /image\/png/);
    });
    it('keeps the production purpose held and refuses closed-cycle uploads before storage', async () => {
      const held = new GuardedUploadsService(
        db,
        store as never,
        access as never,
        new BudgetCommentUploads(db),
      );
      await expect(
        held.upload(file(), 'stake2', {
          kind: 'budget-comment',
          budget: budgetTarget,
        }),
      ).rejects.toMatchObject({ status: 503 });
      cycleOpen = false;
      await expect(
        budget.uploadCommentImage('1', file(), session),
      ).rejects.toMatchObject({ status: 403 });
      expect(store.put).not.toHaveBeenCalled();
      expect(await rows('SELECT * FROM attachment')).toEqual([]);
      expect(await rows('SELECT * FROM upload_object_delete')).toEqual([]);
    });
    it('shares pending privacy, validated publication and every-read receipts', async () => {
      const saved = await budget.uploadCommentImage('1', file(), session);
      await expect(uploads.read(saved.publicId)).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        uploads.read(saved.publicId, 'stake3'),
      ).rejects.toMatchObject({ status: 404 });
      expect((await uploads.read(saved.publicId, 'stake2')).url).toBe(
        saved.url,
      );
      const content = `# Source\n![chart](${saved.url})`;
      const result = await budget.createComment(
        '1',
        { data: { comment_text: content } },
        session,
      );
      expect(result).toMatchObject({
        data: {
          attributes: { comment_text: content, tiedUploadIds: [saved.id] },
        },
      });
      expect((await uploads.read(saved.publicId)).url).toBe(saved.url);
      const rowsToRead = [
        {
          id: '10',
          attributes: { bd_proposal_id: '1', comment_text: content },
        },
        {
          id: '11',
          attributes: { bd_proposal_id: '1', comment_text: content },
        },
      ];
      const read = await budgetUploads.decorate(source, '1', rowsToRead);
      expect(read.map((r) => r.attributes.tiedUploadIds)).toEqual([
        [saved.id],
        [],
      ]);
      expect(read[0].attributes.uploads[0]).toEqual(saved);
      expect(
        (await budgetUploads.decorate(source + '/other', '1', rowsToRead))[0]
          .attributes.uploads,
      ).toEqual([]);
      expect(
        (await budgetUploads.decorate(source, '2', rowsToRead))[0].attributes
          .uploads,
      ).toEqual([]);
      expect(
        (
          await budgetUploads.decorate(source, '1', [
            {
              ...rowsToRead[0],
              attributes: {
                ...rowsToRead[0].attributes,
                comment_text: 'edited',
              },
            },
          ])
        )[0].attributes.uploads,
      ).toEqual([]);
    });
    it('refuses ambiguous repeated and competing publication attempts independently of the poll registry', async () => {
      const expected = {
        ...budgetTarget,
        parentId: null,
        content: 'uncertain',
      };
      const claims = await Promise.allSettled([
        budgetUploads.claim(expected, 'stake2'),
        budgetUploads.claim(expected, 'stake2'),
      ]);
      expect(claims.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      await expect(
        budgetUploads.claim(expected, 'stake2'),
      ).rejects.toMatchObject({ status: 503 });
      await budgetUploads.refused(expected, 'stake2');
      expect(await budgetUploads.claim(expected, 'stake2')).toBeNull();
      await publish('uncertain');
      expect(await budgetUploads.claim(expected, 'stake2')).toBe('10');
    });
    it('returns a verified identical retry without another remote POST', async () => {
      const saved = await image();
      const input = { data: { comment_text: `![x](${saved.url})` } };
      await budget.createComment('1', input, session);
      await expect(
        budget.createComment('1', input, session),
      ).resolves.toMatchObject({
        data: { id: '10', attributes: { tiedUploadIds: [saved.id] } },
      });
      expect(relay.post).toHaveBeenCalledTimes(1);
      expect(relay.get).toHaveBeenCalledTimes(1);
    });
    it('does not republish ambiguous or invalid success but permits definitive refusal retries', async () => {
      const saved = await image();
      const input = { data: { comment_text: `![x](${saved.url})` } };
      relay.post.mockImplementationOnce(() =>
        throwError(() => new Error('timeout')),
      );
      await expect(
        budget.createComment('1', input, session),
      ).rejects.toMatchObject({ status: 503 });
      await expect(
        budget.createComment('1', input, session),
      ).rejects.toMatchObject({ status: 503 });
      expect(relay.post).toHaveBeenCalledTimes(1);
      expect(await rows('SELECT * FROM budget_comment_publication')).toEqual(
        [],
      );
      await expect(uploads.read(saved.publicId)).rejects.toMatchObject({
        status: 404,
      });
      const other = { data: { comment_text: 'definitive refusal' } };
      relay.post.mockImplementationOnce(() =>
        throwError(() => ({ response: { status: 403 } })),
      );
      await expect(
        budget.createComment('1', other, session),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        budget.createComment('1', other, session),
      ).resolves.toMatchObject({ data: { id: '10' } });
      relay.post.mockReturnValueOnce(
        of({
          data: {
            data: {
              id: '11',
              attributes: {
                bd_proposal_id: '999',
                comment_text: 'bad success',
              },
            },
          },
        }),
      );
      await expect(
        budget.createComment(
          '1',
          { data: { comment_text: 'bad success' } },
          session,
        ),
      ).rejects.toMatchObject({ status: 502 });
      await expect(
        budget.createComment(
          '1',
          { data: { comment_text: 'bad success' } },
          session,
        ),
      ).rejects.toMatchObject({ status: 503 });
    });
    it('releases the attempt fence when the local mutation guard refuses before any POST', async () => {
      const input = { data: { comment_text: 'guard refused first' } };
      mutationRefused = true;
      await expect(
        budget.createComment('1', input, session),
      ).rejects.toMatchObject({ status: 503 });
      expect(relay.post).not.toHaveBeenCalled();
      expect(await rows('SELECT * FROM budget_comment_attempt')).toEqual([]);
      mutationRefused = false;
      await expect(
        budget.createComment('1', input, session),
      ).resolves.toMatchObject({ data: { id: '10' } });
      expect(relay.post).toHaveBeenCalledTimes(1);
    });
    it('refuses an unconfigured proposal service before fencing a publication attempt', async () => {
      const unconfigured = new BudgetInteractionService(
        db,
        relay as never,
        new ConfigService({}),
        {
          resolve: async () => ({
            ownedDrepId: null,
            govTool: {
              stakeKey: 'stake2',
              drepId: null,
              accessToken: 'fixture',
              expiresAt: new Date(Date.now() + 60000),
            },
          }),
        },
        { isOpen: async () => true },
        undefined,
        {
          withCurrent: (_id, operation) =>
            db.transaction((manager) =>
              operation(
                { proposalId: '1', pollId: '2', open: true, responses: [] },
                manager,
                async () => {},
              ),
            ),
        },
        budgetUploads,
        uploads,
      );
      await expect(
        unconfigured.createComment(
          '1',
          { data: { comment_text: 'no source yet' } },
          session,
        ),
      ).rejects.toMatchObject({ status: 503 });
      expect(relay.post).not.toHaveBeenCalled();
      expect(await rows('SELECT * FROM budget_comment_attempt')).toEqual([]);
    });
    it('never transfers another purpose, uploader, proposal or bound image', async () => {
      const own = await image();
      const wrongProposal = await image('stake2', '2');
      const wrongUploader = await image('stake3');
      const response = await upload('stake2', { kind: 'response', noteId: 11 });
      const note = await upload('stake1', { parentId: 11 });
      const content = [own, wrongProposal, wrongUploader, response, note]
        .map((u) => `![x](${u.url})`)
        .join(' ');
      await publish(content);
      const result = await rows<{ id: number; boundAt: Date | null }>(
        'SELECT id,"boundAt" FROM attachment ORDER BY id',
      );
      expect(result.filter((r) => r.boundAt).map((r) => r.id)).toEqual([
        own.id,
      ]);
      await publish(content, '11');
      const read = await budgetUploads.decorate(source, '1', [
        {
          id: '11',
          attributes: { bd_proposal_id: '1', comment_text: content },
        },
      ]);
      expect(read[0].attributes.uploads).toEqual([]);
      await expect(publish('different', '10')).rejects.toMatchObject({
        status: 502,
      });
    });
    it('reconciles an independently saved verified receipt after transaction rollback, without publishing twice', async () => {
      const saved = await image();
      const content = `![x](${saved.url})`;
      const verified = verifyBudgetComment(
        {
          data: {
            id: '10',
            attributes: { bd_proposal_id: '1', comment_text: content },
          },
        },
        { ...budgetTarget, parentId: null, content },
      );
      const id = await budgetUploads.remember(
        verified,
        'stake2',
        'https://api.1694.io',
      );
      await expect(
        db.transaction(async (manager) => {
          await budgetUploads.bind(manager, id);
          throw new Error('lost local commit');
        }),
      ).rejects.toThrow();
      await expect(uploads.read(saved.publicId)).rejects.toMatchObject({
        status: 404,
      });
      await Promise.all([
        reconcileBudgetPublications(db),
        reconcileBudgetPublications(db),
      ]);
      expect((await uploads.read(saved.publicId)).id).toBe(saved.id);
      expect(
        await budgetUploads.remember(verified, 'stake2', 'https://api.1694.io'),
      ).toBe(id);
    });
    it('expires wrong and untied references at 24h but preserves the intended publication', async () => {
      const bound = await image(),
        old = await image();
      await publish(`![x](${bound.url})`);
      await db.query(
        `UPDATE attachment SET "createdAt"=clock_timestamp()-interval '23 hours'`,
      );
      await cleanup();
      expect(await rows('SELECT id FROM attachment')).toHaveLength(2);
      await db.query(
        `UPDATE attachment SET "createdAt"=clock_timestamp()-interval '24 hours'`,
      );
      await publish(`![x](${old.url})`, '11');
      await cleanup();
      expect(await rows('SELECT id FROM attachment')).toEqual([
        { id: bound.id },
      ]);
    });
    it('serializes one shared hourly quota across concurrent mixed purposes', async () => {
      await db.query(
        `INSERT INTO upload_event(stake_key) SELECT 'stake1' FROM generate_series(1,18)`,
      );
      const results = await Promise.allSettled([
        image('stake1'),
        upload(),
        upload('stake1', { kind: 'response', noteId: 11 }),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
      const failure = results.find(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      );
      expect(failure?.reason).toMatchObject({ status: 429 });
      expect(store.put).toHaveBeenCalledTimes(2);
      expect(await rows('SELECT id FROM attachment')).toHaveLength(2);
    });
    it('shares unused-byte accounting and refuses disguised/nonimage/oversized budget files', async () => {
      const saved = await upload('stake1');
      await db.query(
        'UPDATE attachment SET "sizeBytes"=100000000 WHERE id=$1',
        [saved.id],
      );
      await expect(image('stake1')).rejects.toMatchObject({ status: 429 });
      for (const bytes of [
        Buffer.from('%PDF-1.7\n'),
        Buffer.from('<svg></svg>'),
        Buffer.from('<html>bad</html>'),
        Buffer.alloc(10000001),
      ])
        await expect(
          uploads.upload(file(bytes), 'stake2', {
            kind: 'budget-comment',
            budget: budgetTarget,
          }),
        ).rejects.toHaveProperty('status');
      expect(store.put).toHaveBeenCalledTimes(1);
    });
    it('accepts a content-sniffed 10,000,000-byte budget image and guards rollback state', async () => {
      const exact = Buffer.concat([png, Buffer.alloc(10000000 - png.length)]);
      const saved = await uploads.upload(file(exact), 'stake2', {
        kind: 'budget-comment',
        budget: budgetTarget,
      });
      expect(saved.sizeBytes).toBe(10000000);
      const runner = db.createQueryRunner();
      await runner.connect();
      const migration = new BudgetCommentUploads1796320000000();
      try {
        await expect(migration.down(runner)).rejects.toThrow(
          'guarded lifecycle',
        );
        await db.query('DELETE FROM attachment');
        const expected = {
          ...budgetTarget,
          content: 'ambiguous',
          parentId: null,
        };
        await budgetUploads.claim(expected, 'stake2');
        await expect(migration.down(runner)).rejects.toThrow('ambiguous');
        await budgetUploads.refused(expected, 'stake2');
        await migration.down(runner);
        await migration.up(runner);
      } finally {
        await runner.release();
      }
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
      await cleanup();
      expect((await rows('SELECT * FROM attachment')).length).toBe(1);
      await db.query(
        `UPDATE attachment SET "createdAt"=now()-interval '24 hours'`,
      );
      store.remove.mockRejectedValueOnce(new Error('offline'));
      await cleanup();
      expect((await rows('SELECT * FROM attachment')).length).toBe(0);
      expect(objects.size).toBe(1);
      expect((await rows('SELECT * FROM upload_object_delete')).length).toBe(1);
      await cleanup();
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
      await cleanup();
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
      await cleanup();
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
      await cleanup();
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
      await cleanup();
      expect((await uploads.read(a.publicId, 'stake1')).id).toBe(a.id);
      await expect(uploads.read(a.publicId, 'stake3')).rejects.toMatchObject({
        status: 404,
      });
      await db.query('DELETE FROM comment WHERE id=3');
      await cleanup();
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
      await cleanup();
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
      await cleanup();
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
      await cleanup();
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
