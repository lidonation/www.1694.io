import 'reflect-metadata';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { InteractionService } from './interactions.service';
import { ConfigService } from '@nestjs/config';
import { InteractionRateLimits1796156000000 } from '../migrations/1796156000000-InteractionRateLimits';
import { GuardedUploads1796151000000 } from '../migrations/1796151000000-GuardedUploads';
import { NoteDeletionIntegrity1796160000000 } from '../migrations/1796160000000-NoteDeletionIntegrity';
import { deleteNote } from '../note/note-deleter';
import { CommentRepository } from '../repository/voltaire/comment.repository';
import { ReactionRepository } from '../repository/voltaire/reactions.repository';
import { Comment } from '../entities/comment.entity';
import { Reaction } from '../entities/reaction.entity';
import { Note } from '../entities/note.entity';
import { Drep } from '../entities/drep.entity';
import { Signature } from '../entities/signatures.entity';
import { NoteService } from '../note/note.service';
import { NoteRepository } from '../repository/voltaire/note.repository';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';

describe.skipIf(!process.env.INTERACTIONS_TEST_DATABASE_URL)(
  'guarded interactions on PostgreSQL',
  () => {
    let db: DataSource,
      admin: DataSource,
      service: InteractionService,
      notes: NoteService;
    const schema = `interaction_${randomUUID().replaceAll('-', '')}`;
    const chain = vi.fn(async (key: string) => ({
      drep_id: key === 'stake2' ? 'drep1' : null,
    }));
    const config = new ConfigService({
      PUBLIC_API_ORIGIN: 'https://api.1694.io',
    });
    const rows = <T>(sql: string, params: unknown[] = []) =>
      db.query<T[]>(sql, params);
    const add = (
      parent = 1,
      entity = 'note',
      text = 'source',
      actor = 'stake1',
    ) => service.addComment(parent, entity, text, actor);
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: process.env.INTERACTIONS_TEST_DATABASE_URL,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: process.env.INTERACTIONS_TEST_DATABASE_URL,
        entities: [Note, Drep, Signature, Comment, Reaction],
        extra: { options: `-c search_path=${schema}`, max: 8 },
      }).initialize();
      await db.query(`CREATE TABLE drep (id serial PRIMARY KEY,"deletedAt" timestamp);
    CREATE TABLE signature (id int PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text);
    CREATE TABLE dreps (drep_id text,hex text);
    CREATE TABLE note (id serial PRIMARY KEY,visibility text,"drepId" int,"authorId" int,"createdAt" timestamp DEFAULT now(),"deletedAt" timestamp,"updatedAt" timestamp,attachments jsonb DEFAULT '[]');
    CREATE TABLE comment (id serial PRIMARY KEY,content text,"parentId" int,"parentEntity" text,"noteId" int,"commentId" int,voter text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
    CREATE TABLE reaction (id serial PRIMARY KEY,"parentId" int,"parentEntity" text,type text,voter text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp,"commentId" int,UNIQUE(voter,type,"parentId","parentEntity"));
    CREATE TABLE notification (id serial PRIMARY KEY,title text,message text,type text,recipient text,content jsonb);
    CREATE TABLE attachment (id serial PRIMARY KEY,name text UNIQUE NOT NULL,url bytea NOT NULL,parententity text,parentid int,"noteId" int,"commentId" int,"drepId" int,"attachmentType" text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);`);
      const runner = db.createQueryRunner();
      await runner.connect();
      // The #343 upload and #341 note-integrity migrations run first, as on release/2.0.0.
      await new GuardedUploads1796151000000().up(runner);
      await new NoteDeletionIntegrity1796160000000().up(runner);
      await new InteractionRateLimits1796156000000().up(runner);
      await runner.release();
      notes = new NoteService(new NoteRepository(db), null!, null!, {
        getStakeAddressInfo: chain,
      } as unknown as BlockfrostService);
      service = new InteractionService(db, notes, config);
    });
    beforeEach(async () => {
      chain.mockReset().mockImplementation(async (key) => ({
        drep_id: key === 'stake2' ? 'drep1' : null,
      }));
      await db.query(`TRUNCATE comment,reaction,note,signature,drep,dreps,notification,attachment,upload_event,upload_object_delete,interaction_rate_event RESTART IDENTITY CASCADE;
    INSERT INTO drep VALUES (1,NULL),(2,NULL);
    INSERT INTO signature VALUES (1,1,'voter1','drep1','stake1'),(2,NULL,NULL,NULL,'stake2'),(3,NULL,NULL,NULL,'stake3');
    INSERT INTO note (id,visibility,"drepId","authorId") VALUES (1,'everyone',1,1),(2,'delegators',1,1),(3,'myself',1,1);`);
    });
    afterAll(async () => {
      await db?.destroy();
      if (admin) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    it('hydrates authoritative author and live completed profile claims for roots and replies', async () => {
      const root = await add(1, 'note', 'Author response', 'stake1');
      await add(root.id, 'comment', 'Reader reply', 'stake2');
      const page = await service.comments(1, 'note', 'stake3');
      expect(page.comments[0]).toMatchObject({
        identity: {
          isAuthor: true,
          claimedProfile: { id: 1, voterId: 'voter1' },
        },
      });
      expect(page.comments[0].comments[0]).toMatchObject({
        identity: { isAuthor: false, claimedProfile: null },
      });
      await db.query(
        `UPDATE signature SET "drepId"=2,"voterId"='uncompleted' WHERE "stakeKey"='stake2'`,
      );
      let changed = await service.comments(1, 'note');
      expect(changed.comments[0].comments[0]).toMatchObject({
        identity: { claimedProfile: null },
      });
      await db.query(
        `UPDATE signature SET drep_bech32='drep2' WHERE "stakeKey"='stake2'`,
      );
      changed = await service.comments(1, 'note');
      expect(changed.comments[0].comments[0]).toMatchObject({
        identity: {
          isAuthor: false,
          claimedProfile: { id: 2, voterId: 'uncompleted' },
        },
      });
      await db.query(`UPDATE drep SET "deletedAt"=now() WHERE id=2`);
      changed = await service.comments(1, 'note');
      expect(changed.comments[0].comments[0]).toMatchObject({
        identity: { claimedProfile: null },
      });
    });
    it('uses the shared live audience decision including delegation failure', async () => {
      await add(2, 'note', 'private', 'stake2');
      await expect(service.comments(2, 'note', 'stake3')).rejects.toMatchObject(
        { status: 404 },
      );
      await expect(
        service.comments(999, 'note', 'stake3'),
      ).rejects.toMatchObject({ status: 404 });
      await expect(add(2, 'note', 'x', 'stake3')).rejects.toMatchObject({
        status: 404,
      });
      chain.mockRejectedValue(new Error('offline'));
      await expect(service.comments(2, 'note', 'stake2')).rejects.toMatchObject(
        { status: 404 },
      );
      await expect(service.comments(1, 'note')).resolves.toMatchObject({
        total: 0,
      });
    });
    it('does not disclose hidden content through a reply id or counts', async () => {
      const parent = await add(2, 'note', 'secret', 'stake1');
      await expect(
        service.comments(parent.id, 'comment', 'stake3'),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        service.reactions(parent.id, 'comment', 'stake3'),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        service.addReaction(parent.id, 'comment', 'like', 'stake3'),
      ).rejects.toMatchObject({ status: 404 });
    });
    it('only-you notes have no responses or reactions, even for the owner', async () => {
      expect(await service.comments(3, 'note', 'stake1')).toMatchObject({
        comments: [],
        total: 0,
      });
      expect(await service.reactions(3, 'note', 'stake1')).toEqual([]);
      await expect(add(3)).rejects.toMatchObject({ status: 403 });
      await expect(
        service.addReaction(3, 'note', 'like', 'stake1'),
      ).rejects.toMatchObject({ status: 403 });
      await expect(service.comments(3, 'note', 'stake3')).rejects.toMatchObject(
        { status: 404 },
      );
    });
    it('stores replies one level deep and removes by author/id with descendants and reactions', async () => {
      const top = await add();
      const child = await add(top.id, 'comment', 'reply', 'stake2');
      const grandchild = await add(
        child.id,
        'comment',
        'reply again',
        'stake3',
      );
      expect(grandchild.parentId).toBe(top.id);
      await service.addReaction(child.id, 'comment', 'rocket', 'stake1');
      await expect(
        service.removeComment(1, 'note', top.id, 'stake2'),
      ).rejects.toMatchObject({ status: 403 });
      await service.removeComment(1, 'note', top.id, 'stake1');
      expect(await rows('SELECT * FROM comment')).toEqual([]);
      expect(await rows('SELECT * FROM reaction')).toEqual([]);
    });
    it('removes an own reply only through its own stored parent route', async () => {
      const top = await add();
      const reply = await add(top.id, 'comment', 'reply', 'stake2');
      await expect(
        service.removeComment(1, 'note', reply.id, 'stake2'),
      ).rejects.toMatchObject({ status: 404 });
      await service.removeComment(
        reply.parentId,
        reply.parentEntity,
        reply.id,
        'stake2',
      );
      expect(await rows('SELECT id FROM comment')).toEqual([{ id: top.id }]);
    });
    it('flattens historical deep trees without changing stored parents, counts and pages', async () => {
      const a = await add();
      const b = await add();
      const c = await add(a.id, 'comment');
      await db.query(
        `INSERT INTO comment ("parentId","parentEntity",content,voter) VALUES ($1,'comment','legacy','stake1')`,
        [c.id],
      );
      const page = await service.comments(1, 'note', undefined, {
        offset: 0,
        limit: 1,
      });
      expect(page.total).toBe(4);
      expect(page.nextOffset).toBe(1);
      expect(page.comments[0].id).toBe(b.id);
      const next = await service.comments(1, 'note', undefined, {
        offset: 1,
        limit: 1,
      });
      expect(next.comments[0].comments).toHaveLength(2);
      expect(
        next.comments[0].comments.every((r) => r.comments.length === 0),
      ).toBe(true);
      expect(
        (
          await rows<{ parentId: number }>(
            `SELECT "parentId" FROM comment WHERE content='legacy'`,
          )
        )[0].parentId,
      ).toBe(c.id);
    });
    it('serializes concurrent duplicate reaction adds and makes missing removal harmless', async () => {
      await Promise.all(
        Array.from({ length: 8 }, () =>
          service.addReaction(1, 'note', 'like', 'stake2'),
        ),
      );
      for (const kind of ['thumbsup', 'thumbsdown', 'rocket'])
        await service.addReaction(1, 'note', kind, 'stake2');
      expect(await rows('SELECT * FROM reaction')).toHaveLength(4);
      expect(await rows('SELECT * FROM notification')).toHaveLength(4);
      await service.removeReaction(1, 'note', 'like', 'stake2');
      await service.removeReaction(1, 'note', 'like', 'stake2');
      expect(await rows('SELECT * FROM reaction')).toHaveLength(3);
    });
    it('keeps source exact without fetching images or tying foreign addresses', async () => {
      const outbound = vi.spyOn(globalThis, 'fetch');
      const content =
        ' # Heading\n![image](https://example.org/a.png)\n<script>x</script>\n<img onerror="x">';
      try {
        const saved = await add(1, 'note', content);
        expect(saved.content).toBe(content);
        expect(saved.attachments).toEqual([]);
        expect(outbound).not.toHaveBeenCalled();
      } finally {
        outbound.mockRestore();
      }
    });
    it('shares rolling response quotas across instances, rolls back denied work, expires and separates people', async () => {
      await db.query(
        `INSERT INTO note (id,visibility,"drepId","authorId") VALUES (4,'everyone',1,1)`,
      );
      const other = new InteractionService(db, notes, config);
      await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          i % 2 ? other.addComment(4, 'note', 'source', 'stake1') : add(),
        ),
      );
      await expect(add()).rejects.toMatchObject({ status: 429 });
      expect(await rows('SELECT * FROM comment')).toHaveLength(10);
      await add(1, 'note', 'other', 'stake2');
      await db.query(
        `UPDATE interaction_rate_event SET "createdAt"=clock_timestamp()-interval '61 seconds'`,
      );
      await add();
      expect(await rows('SELECT * FROM comment')).toHaveLength(12);
    });
    it('counts reaction mutations, including removals and repeated adds, independently', async () => {
      for (let i = 0; i < 60; i++)
        await service.removeReaction(1, 'note', 'like', 'stake1');
      await expect(
        service.addReaction(1, 'note', 'like', 'stake1'),
      ).rejects.toMatchObject({ status: 429 });
      await service.addReaction(1, 'note', 'like', 'stake2');
      await add();
    });
    it('does not notify a response author who has lost note access and never includes response text', async () => {
      const top = await add(2, 'note', 'hidden text', 'stake2');
      await db.query('TRUNCATE notification');
      chain.mockResolvedValue({ drep_id: null });
      await add(top.id, 'comment', 'private body', 'stake1');
      expect(await rows('SELECT * FROM notification')).toEqual([]);
      await add(1, 'note', 'secret body', 'stake2');
      const notifications = await rows<{
        title: string;
        message: string;
        sourceNoteId: number;
        content: object;
      }>('SELECT title,message,content,"sourceNoteId" FROM notification');
      expect(notifications).toHaveLength(1);
      expect(notifications[0]).toMatchObject({
        title: 'New Comment',
        sourceNoteId: 1,
      });
      expect(notifications[0].message).toContain('[voter](/voters/stake2)');
      expect(notifications[0].message).toContain('[note](/dreps/voter1?');
      expect(notifications[0].content).toMatchObject({
        kind: 'noteComment',
        links: { voter: '/voters/stake2' },
      });
      expect(notifications[0].message).not.toContain('secret body');
    });
    it('records the source note on every interaction notification so note deletion removes them', async () => {
      const top = await add(1, 'note', 'response', 'stake2');
      await add(top.id, 'comment', 'reply', 'stake1');
      await service.addReaction(1, 'note', 'rocket', 'stake2');
      await service.addReaction(top.id, 'comment', 'like', 'stake1');
      expect(
        await rows('SELECT title,"sourceNoteId" FROM notification ORDER BY id'),
      ).toEqual([
        { title: 'New Comment', sourceNoteId: 1 },
        { title: 'New Reply', sourceNoteId: 1 },
        { title: 'Note Reaction', sourceNoteId: 1 },
        { title: 'Comment Reaction', sourceNoteId: 1 },
      ]);
      await deleteNote(db, 1, { id: 1, stakeKey: 'stake1' });
      expect(await rows('SELECT * FROM notification')).toEqual([]);
    });
    it('ties only pending response uploads by the writer for this note, returns it and removes it with the response', async () => {
      const upload = async (name: string, uploader: string, note = 1) =>
        (
          await rows<{ id: number; publicId: string }>(
            `INSERT INTO attachment (name,kind,uploader,"intendedNoteId",legacy,"objectKey","originalName","mediaType",parententity) VALUES ($1,'response',$2,$3,false,$1,$1,'image/png','drep') RETURNING id,"publicId"`,
            [name, uploader, note],
          )
        )[0];
      const own = await upload('own', 'stake2');
      const foreign = await upload('foreign', 'stake3');
      const elsewhere = await upload('elsewhere', 'stake2', 2);
      const saved = await add(
        1,
        'note',
        [own, foreign, elsewhere]
          .map(
            (u) => `![x](https://api.1694.io/attachments/files/${u.publicId})`,
          )
          .join('\n'),
        'stake2',
      );
      expect(saved.attachments).toEqual([own.id]);
      expect(saved.uploads).toMatchObject([
        { id: own.id, url: `/attachments/files/${own.publicId}` },
      ]);
      const page = await service.comments(1, 'note', 'stake2');
      expect(page.comments[0]).toMatchObject({
        attachments: [own.id],
        uploads: [{ id: own.id }],
      });
      await service.removeComment(1, 'note', saved.id, 'stake2');
      expect(await rows('SELECT name FROM attachment ORDER BY id')).toEqual([
        { name: 'foreign' },
        { name: 'elsewhere' },
      ]);
      expect(await rows('SELECT object_key FROM upload_object_delete')).toEqual(
        [{ object_key: 'own' }],
      );
    });
    it('suppresses legacy only-you interactions in embedded reads and flattens legacy arrays', async () => {
      await db.query(`INSERT INTO comment ("parentId","parentEntity",content,voter) VALUES (3,'note','old private','stake1');
      INSERT INTO reaction ("parentId","parentEntity",type,voter) VALUES (3,'note','like','stake1')`);
      expect(
        await new CommentRepository(db).getCommentsWithReactionsAndReplies(
          3,
          'note',
        ),
      ).toEqual([]);
      expect(await new ReactionRepository(db).findByParent(3, 'note')).toEqual(
        [],
      );
      const root = await add();
      await add(root.id, 'comment', 'child');
      const embedded = await new CommentRepository(
        db,
      ).getCommentsWithReactionsAndReplies(1, 'note');
      expect(embedded[0].comments).toHaveLength(1);
    });
    it('terminates corrupt historical cycles and does not change foreign routes', async () => {
      const root = await add();
      await db.query(
        `UPDATE comment SET "parentId"=id,"parentEntity"='comment' WHERE id=$1`,
        [root.id],
      );
      await expect(
        service.comments(root.id, 'comment', 'stake1'),
      ).rejects.toMatchObject({ status: 404 });
      const other = await add();
      await expect(
        service.removeComment(2, 'note', other.id, 'stake1'),
      ).rejects.toMatchObject({ status: 404 });
      expect(await rows('SELECT * FROM comment')).toHaveLength(2);
    });
    it('revives a soft-removed reaction and expires stale quota events', async () => {
      await service.addReaction(1, 'note', 'like', 'stake2');
      await db.query(`UPDATE reaction SET "deletedAt"=now()`);
      await service.addReaction(1, 'note', 'like', 'stake2');
      expect(
        await rows('SELECT * FROM reaction WHERE "deletedAt" IS NULL'),
      ).toHaveLength(1);
      await db.query(
        `UPDATE interaction_rate_event SET "createdAt"=clock_timestamp()-interval '61 seconds'`,
      );
      await service.expireRateEvents();
      expect(await rows('SELECT * FROM interaction_rate_event')).toEqual([]);
    });
    it('migration rolls down and up', async () => {
      const runner = db.createQueryRunner();
      await runner.connect();
      try {
        const migration = new InteractionRateLimits1796156000000();
        await migration.down(runner);
        await migration.up(runner);
      } finally {
        await runner.release();
      }
    });
  },
);
