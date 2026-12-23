import { GuardedUploads1796151000000 } from '../migrations/1796151000000-GuardedUploads';
import { AddSiteEventHistory1795991400000 } from '../migrations/1795991400000-AddSiteEventHistory';
import { ClaimChallenge1795710000000 } from '../migrations/1795710000000-ClaimChallenge';
import { ClaimService } from '../drep/claim.service';
import { claimSigner } from '../../test/fixtures/claim-proof';
import { DRep as ChainDRep } from '@emurgo/cardano-serialization-lib-nodejs';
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
import type { StoredNote } from './note-writer';
import { NoteRepository } from '../repository/voltaire/note.repository';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { SESSION_COOKIE } from '../auth/session-cookie';
import { Note } from '../entities/note.entity';
import { Drep } from '../entities/drep.entity';
import { Signature } from '../entities/signatures.entity';
import { Reaction } from '../entities/reaction.entity';
import { Comment } from '../entities/comment.entity';
import { SessionBoundNoteWrites1796150000000 } from '../migrations/1796150000000-SessionBoundNoteWrites';

describe.skipIf(!process.env.NOTES_WRITE_TEST_DATABASE_URL)(
  'note writes: real HTTP, JWT, PostgreSQL and migration',
  () => {
    let db: DataSource;
    let admin: DataSource;
    let app: INestApplication;
    const schema = `notes_${randomUUID().replaceAll('-', '')}`;
    const jwt = new JwtService({ secret: 'notes-write-test-only' });
    const cookie = (id = 1) =>
      `${SESSION_COOKIE}=${jwt.sign({ sub: id, stakeKey: `stake${id}`, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`;
    const post = (path: string, body: object, actor = 1) =>
      request(app.getHttpServer() as Server)
        .post(path)
        .set('Cookie', cookie(actor))
        .send(body);
    interface WriteResponse {
      noteAdded: number;
      version: number;
      field?: string;
      currentVersion?: number;
      current?: object | null;
      tag?: string[];
    }
    const bodyOf = (response: { body: unknown }) =>
      response.body as WriteResponse;
    const rows = <T>(sql: string) => db.query<T[]>(sql);
    const payload = (patch = {}) => ({
      title: 'Why I voted yes',
      content: 'Because it helps the community.',
      visibility: 'myself',
      idempotencyKey: randomUUID(),
      ...patch,
    });
    beforeAll(async () => {
      const url = process.env.NOTES_WRITE_TEST_DATABASE_URL;
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url,
        entities: [Note, Drep, Signature, Reaction, Comment],
        extra: { options: `-c search_path=${schema}`, max: 6 },
      }).initialize();
      await db.query(`CREATE TABLE drep (id serial PRIMARY KEY,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
      CREATE TABLE signature (id serial PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,signature text,"signatureKey" text,"lastSignedIn" timestamp,type text);
      CREATE TABLE note (id serial PRIMARY KEY,title text UNIQUE NOT NULL,content text,tag text,visibility text,"drepId" int,"authorId" int,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
      CREATE TABLE comment (id serial PRIMARY KEY,"parentId" int,"parentEntity" text,voter text,content text,"deletedAt" timestamp);
      CREATE TABLE attachment (id int PRIMARY KEY,name text UNIQUE NOT NULL,url bytea NOT NULL,parententity text,parentid int,"noteId" int,"commentId" int,"drepId" int,"attachmentType" text,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
      CREATE TABLE notification (id serial PRIMARY KEY,title text,message text,type text,recipient text,"sourceNoteId" int,content jsonb);
      INSERT INTO note (title,visibility) VALUES ('Existing note','everyone');`);
      const runner = db.createQueryRunner();
      await runner.connect();
      await new SessionBoundNoteWrites1796150000000().up(runner);
      await new GuardedUploads1796151000000().up(runner);
      await new AddSiteEventHistory1795991400000().up(runner);
      await new ClaimChallenge1795710000000().up(runner);
      await runner.release();
      expect(
        (
          await rows<StoredNote>(
            'SELECT "publishedAt",version,"editedAt" FROM note',
          )
        )[0],
      ).toMatchObject({
        publishedAt: expect.any(Date) as Date,
        version: 1,
        editedAt: null,
      });
      // The chain says stake2 delegates to drep1 now.
      const chain = {
        getStakeAddressInfo: (key: string) =>
          Promise.resolve({ drep_id: key === 'stake2' ? 'drep1' : null }),
      };
      const service = new NoteService(
        new NoteRepository(db),
        null!,
        null!,
        chain as never,
      );
      const module = await Test.createTestingModule({
        controllers: [NoteController],
        providers: [
          JwtStrategy,
          {
            provide: ConfigService,
            useValue: { get: () => 'notes-write-test-only' },
          },
          { provide: getDataSourceToken(), useValue: db },
          { provide: NoteService, useValue: service },
        ],
      }).compile();
      app = module.createNestApplication({ logger: false });
      await app.init();
    });
    beforeEach(async () => {
      await db.query(`TRUNCATE note_publish_request,note,signature,drep,notification,attachment,drep_site_event,claim_challenge RESTART IDENTITY;
      INSERT INTO drep (id) VALUES (1),(2);
      INSERT INTO signature (id,"drepId","voterId",drep_bech32,"stakeKey","lastSignedIn") VALUES
      (1,1,'voter1','drep1','stake1',now()),(2,2,'voter2','drep2','stake2',now()),(3,NULL,NULL,NULL,'stake3',now());
      SELECT setval(pg_get_serial_sequence('drep','id'),2);
      SELECT setval(pg_get_serial_sequence('signature','id'),3);
      INSERT INTO attachment (id,name,parententity,parentid,"attachmentType",uploader,"intendedDrepId",legacy) VALUES
      (1,'one','drep',1,'png','stake1',1,false),(2,'two','drep',2,'png','stake2',2,false);`);
    });
    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      if (admin) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    it('uses the explicit, proved profile even when a login record is linked to a different DRep', async () => {
      const signer = claimSigner(7);
      const claims = new ClaimService(db);
      const challenge = await claims.issue('stake1', signer.drep);
      const claim = await claims.claim('stake1', {
        drep_bech32: signer.drep,
        claimProof: await signer.signedMessage(
          challenge.message,
          challenge.challengeId,
        ),
      });
      const profile = ChainDRep.from_bech32(signer.drep).to_bech32(true);
      await post('/notes/new', payload({ profile }), 2).expect(403);
      const input = payload({ profile });
      const created = await post('/notes/new', input).expect(201);
      const id = bodyOf(created).noteAdded;
      expect(
        bodyOf(await post('/notes/new', input).expect(201)).noteAdded,
      ).toBe(id);
      await post(
        `/notes/${id}/update`,
        { version: 1, title: 'Edited' },
        2,
      ).expect(403);
      await post(`/notes/${id}/update`, { version: 1, title: 'Edited' }).expect(
        201,
      );
      expect(await rows('SELECT "drepId","authorId",title FROM note')).toEqual([
        { drepId: claim.profileId, authorId: 1, title: 'Edited' },
      ]);
    });
    it('derives identity, rejects unclaimed and foreign-owner writes without moving notes', async () => {
      const created = await post(
        '/notes/new',
        payload({
          drep: 'drep2',
          stake_addr: 'stake2',
          author: 2,
          tag: ['treasury'],
        }),
      ).expect(201);
      const id = bodyOf(created).noteAdded;
      expect(
        (await rows<StoredNote>('SELECT "drepId","authorId" FROM note'))[0],
      ).toEqual({ drepId: 1, authorId: 1 });
      await post('/notes/new', payload(), 3).expect(403);
      await post(
        `/notes/${id}/update`,
        { version: 1, title: 'Stolen' },
        2,
      ).expect(403);
      const updated = await post(`/notes/${id}/update`, {
        version: 1,
        title: 'Owned',
        drep: 'drep2',
        author: 2,
        id: 8,
        createdAt: '2000-01-01',
      }).expect(201);
      expect(bodyOf(updated).tag).toEqual(['treasury']);
      expect(bodyOf(updated).version).toBe(2);
      expect(bodyOf(updated)).not.toHaveProperty('idempotencyKey');
      const stale = await post(`/notes/${id}/update`, {
        version: 1,
        title: 'Stale',
      }).expect(409);
      expect(bodyOf(stale).current).toMatchObject({ tag: ['treasury'] });
      expect(bodyOf(stale).current).not.toHaveProperty('idempotencyKey');
      expect(
        (
          await rows<StoredNote>(
            'SELECT id,"drepId","authorId",title FROM note',
          )
        )[0],
      ).toEqual({ id, drepId: 1, authorId: 1, title: 'Owned' });
      await db.query('UPDATE signature SET "drepId"=NULL WHERE id=1');
      await post(`/notes/${id}/update`, {
        version: 2,
        title: 'Old session',
      }).expect(403);
    });
    it('enforces only per-DRep titles on create and update', async () => {
      const one = await post('/notes/new', payload()).expect(201);
      await post('/notes/new', payload(), 2).expect(201);
      const duplicate = await post('/notes/new', payload()).expect(409);
      expect(bodyOf(duplicate).field).toBe('title');
      const another = await post(
        '/notes/new',
        payload({ title: 'Another' }),
      ).expect(201);
      await post(`/notes/${bodyOf(another).noteAdded}/update`, {
        version: 1,
        title: 'Why I voted yes',
      }).expect(409);
      expect(bodyOf(one).version).toBe(1);
    });
    it('serializes simultaneous retry keys and versioned updates', async () => {
      const input = payload({ visibility: 'everyone' });
      const copies = await Promise.all(
        Array.from({ length: 4 }, () => post('/notes/new', input).expect(201)),
      );
      expect(new Set(copies.map((res) => bodyOf(res).noteAdded)).size).toBe(1);
      const id = bodyOf(copies[0]).noteAdded;
      const writes = await Promise.all(
        ['One update', 'Another update'].map((title) =>
          post(`/notes/${id}/update`, { version: 1, title }),
        ),
      );
      expect(writes.map((res) => res.status).sort()).toEqual([201, 409]);
      expect(
        bodyOf(writes.find((res) => res.status === 409)).currentVersion,
      ).toBe(2);
      expect(await db.query('SELECT id FROM notification')).toHaveLength(1);
      expect(await db.query('SELECT id FROM note')).toHaveLength(1);
    });
    it('notifies once on first publication, never subsequent widening or edits', async () => {
      const result = await post('/notes/new', payload()).expect(201);
      const id = bodyOf(result).noteAdded;
      expect(await db.query('SELECT * FROM notification')).toHaveLength(0);
      for (const [index, visibility] of [
        'everyone',
        'myself',
        'delegators',
        'everyone',
      ].entries())
        await post(`/notes/${id}/update`, {
          version: index + 1,
          visibility,
        }).expect(201);
      const notifications = await rows<{
        message: string;
        sourceNoteId: number;
        content: object;
      }>('SELECT message,content,"sourceNoteId" FROM notification');
      expect(notifications).toHaveLength(1);
      expect(notifications[0].message).not.toContain('NaN');
      expect(notifications[0].sourceNoteId).toBe(id);
      expect(notifications[0].content).toMatchObject({ kind: 'newNote' });
      expect(
        (await rows<StoredNote>('SELECT "editedAt",version FROM note'))[0],
      ).toMatchObject({ editedAt: expect.any(Date) as Date, version: 5 });
    });
    it('conflicts on soft or hard deleted notes and never reuses their retry key', async () => {
      const input = payload();
      const result = await post('/notes/new', input).expect(201);
      await db.query('UPDATE note SET "deletedAt"=now() WHERE id=$1', [
        bodyOf(result).noteAdded,
      ]);
      const response = await post(`/notes/${bodyOf(result).noteAdded}/update`, {
        version: 1,
        title: 'Deleted',
      }).expect(409);
      expect(bodyOf(response).current).toBeNull();
      await post('/notes/new', input).expect(409);
      await db.query('DELETE FROM note WHERE id=$1', [
        bodyOf(result).noteAdded,
      ]);
      await post('/notes/new', input).expect(409);
    });
    it('rolls back publication if notification creation fails, and retry recovers once', async () => {
      const input = payload({ visibility: 'everyone' });
      await db.query(
        `ALTER TABLE notification ADD CONSTRAINT test_failure CHECK (false)`,
      );
      await post('/notes/new', input).expect(500);
      expect(await db.query('SELECT * FROM note')).toHaveLength(0);
      await db.query('ALTER TABLE notification DROP CONSTRAINT test_failure');
      await post('/notes/new', input).expect(201);
      expect(await db.query('SELECT * FROM notification')).toHaveLength(1);
    });
    it('rejects foreign uploads and validates HTTPS links through HTTP', async () => {
      await post('/notes/new', payload({ attachments: [2] })).expect(400);
      await post(
        '/notes/new',
        payload({
          attachments: [1],
          links: [{ text: 'Site', url: 'https://example.org' }],
        }),
      ).expect(201);
      await post(
        '/notes/new',
        payload({ links: [{ text: 'Site', url: 'http://example.org' }] }),
      ).expect(400);
      await post('/notes/new', payload({ content: 'x'.repeat(50001) })).expect(
        413,
      );
      await post(
        '/notes/new',
        payload({ content: 'x'.repeat(50000), title: 'Boundary' }),
      ).expect(201);
    });
    it('migration down refuses duplicate global titles without losing data, then roundtrips', async () => {
      await post('/notes/new', payload()).expect(201);
      await post('/notes/new', payload(), 2).expect(201);
      const migration = new SessionBoundNoteWrites1796150000000();
      const runner = db.createQueryRunner();
      await runner.connect();
      try {
        await expect(migration.down(runner)).rejects.toMatchObject({
          code: '23505',
        });
        expect(await rows<StoredNote>('SELECT * FROM note')).toHaveLength(2);
        await db.query('DELETE FROM note WHERE "drepId"=2');
        await migration.down(runner);
        await migration.up(runner);
        expect(await rows<StoredNote>('SELECT * FROM note')).toHaveLength(1);
      } finally {
        await runner.release();
      }
    });
    it('does not turn a response activity timestamp into an edit', async () => {
      await post('/notes/new', payload()).expect(201);
      await new NoteRepository(db).updateTimestamp(1);
      expect(
        (await rows<StoredNote>('SELECT "editedAt",version FROM note'))[0],
      ).toEqual({ editedAt: null, version: 1 });
    });
    it('rejects anonymous creates even with a forged identity', async () => {
      await request(app.getHttpServer() as Server)
        .post('/notes/new')
        .send(payload({ drep: 'drep1', stake_addr: 'stake1' }))
        .expect(401);
    });
    it('throws when the claimed profile has disappeared', async () => {
      await db.query('DELETE FROM drep WHERE id=1');
      await post('/notes/new', payload()).expect(404);
    });
  },
);
