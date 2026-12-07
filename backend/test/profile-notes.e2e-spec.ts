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
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
import type { ProfileNotesResponse } from '../src/note/profile-notes.contract';
import { NoteController } from '../src/note/note.controller';
import { NoteService } from '../src/note/note.service';
import { NoteRepository } from '../src/repository/voltaire/note.repository';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { Note } from '../src/entities/note.entity';
import { Signature } from '../src/entities/signatures.entity';
import { Drep } from '../src/entities/drep.entity';
import { Reaction } from '../src/entities/reaction.entity';
import { Comment } from '../src/entities/comment.entity';

describe('profile notes: SQL aggregates and real cookie sessions', () => {
  let db: DataSource;
  let app: INestApplication;
  let liveDelegations: Map<string, string>;
  let delegationUnavailable = false;
  const chainLookup = vi.fn((stakeKey: string): Promise<unknown> => {
    if (delegationUnavailable) throw new Error('chain unavailable');
    return Promise.resolve({ drep_id: liveDelegations.get(stakeKey) ?? null });
  });
  const jwt = new JwtService({ secret: 'notes-test-only' });
  const cookie = (id: number, stakeKey: string, expiresIn = '1h') =>
    `${SESSION_COOKIE}=${jwt.sign({ sub: id, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: expiresIn as '1h' })}`;
  const http = () => request(app.getHttpServer() as Server);
  const get = (path = '/notes/drep/1', session?: string) => {
    const call = http().get(path);
    return session ? call.set('Cookie', session) : call;
  };
  const feed = async (
    session?: string,
    query: Record<string, unknown> = {},
  ) => {
    const res = await get('/notes/drep/1', session).query(query).expect(200);
    return res.body as ProfileNotesResponse;
  };
  it('only the owning session can list and copy sources for a rationale', async () => {
    for (const session of [
      undefined,
      cookie(5, 'stranger'),
      cookie(3, 'follower'),
    ]) {
      await get('/notes/drep/1?ownerOnly=true', session).expect(404);
      await get('/notes/1/single?ownerOnly=true', session).expect(404);
    }
    const response = await get(
      '/notes/drep/1?ownerOnly=true',
      cookie(1, 'owner-a'),
    ).expect(200);
    expect(
      (response.body as ProfileNotesResponse).sharingCounts,
    ).not.toBeNull();
    const copy = await get(
      '/notes/1/single?ownerOnly=true',
      cookie(1, 'owner-a'),
    ).expect(200);
    expect((copy.body as { content: string }).content).toEqual(
      expect.any(String),
    );
    await db.query('UPDATE signature SET "drepId"=NULL WHERE id=1');
    await get('/notes/drep/1?ownerOnly=true', cookie(1, 'owner-a')).expect(404);
    await get('/notes/1/single?ownerOnly=true', cookie(1, 'owner-a')).expect(
      404,
    );
  });
  beforeAll(async () => {
    if (!process.env.NOTES_TEST_DATABASE_URL)
      throw new Error('Set NOTES_TEST_DATABASE_URL to isolated PostgreSQL');
    db = await new DataSource({
      type: 'postgres',
      url: process.env.NOTES_TEST_DATABASE_URL,
      entities: [Note, Signature, Drep, Reaction, Comment],
      extra: { max: 1 },
    }).initialize();
    await db.query(`
      CREATE TYPE pg_temp.profile_reaction_type AS ENUM ('like','thumbsup','thumbsdown','rocket');
      CREATE TYPE pg_temp.profile_parent AS ENUM ('note','comment');
      CREATE TEMP TABLE reaction (id int,"parentId" int,"parentEntity" pg_temp.profile_parent,type pg_temp.profile_reaction_type,"deletedAt" timestamp);
      CREATE TEMP TABLE comment (id int,"parentId" int,"parentEntity" pg_temp.profile_parent,"deletedAt" timestamp);
      CREATE TEMP TABLE attachment (id int,name text,legacy boolean,parentid int,parententity text,"attachmentType" text,"deletedAt" timestamp,"noteId" int,"commentId" int,"publicId" uuid,"originalName" text,"mediaType" text,"sizeBytes" int,"boundAt" timestamp);
      CREATE TEMP TABLE drep (id int,"createdAt" timestamptz,"updatedAt" timestamptz,"deletedAt" timestamptz);
      CREATE TEMP TABLE signature (id int,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,signature text,"signatureKey" text,"lastSignedIn" timestamptz,type text);
      CREATE TEMP TABLE dreps (drep_id text,hex text,metadata jsonb);
      CREATE TEMP TABLE drep_delegators (drep_id text,stake_address text,updated_at timestamptz);
      CREATE TEMP TABLE note (id int,"drepId" int,"authorId" int,title text,content text,tag text,visibility text,"createdAt" timestamp,"updatedAt" timestamp,"deletedAt" timestamp,version int DEFAULT 1,"editedAt" timestamp,"publishedAt" timestamp,links jsonb DEFAULT '[]',attachments jsonb DEFAULT '[]');
    `);
    const repository = new NoteRepository(db);
    const service = new NoteService(
      repository,
      { findByParent: vi.fn(() => Promise.resolve([])) } as never,
      {
        getCommentsWithReactionsAndReplies: vi.fn(() => Promise.resolve([])),
      } as never,
      { getStakeAddressInfo: chainLookup } as never,
    );
    const module = await Test.createTestingModule({
      controllers: [NoteController],
      providers: [
        JwtStrategy,
        { provide: getDataSourceToken(), useValue: db },
        { provide: ConfigService, useValue: { get: () => 'notes-test-only' } },
        { provide: NoteService, useValue: service },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.init();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-29T11:00:00Z'));
  });
  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    vi.useRealTimers();
  });
  beforeEach(async () => {
    liveDelegations = new Map([['follower', 'drep-a']]);
    delegationUnavailable = false;
    chainLookup.mockClear();
    await db.query(`TRUNCATE reaction,comment,attachment,drep,signature,dreps,drep_delegators,note;
      INSERT INTO drep (id) VALUES (1),(2);
      INSERT INTO signature (id,"drepId","voterId",drep_bech32,"stakeKey") VALUES
       (1,1,'controller-a','drep-a','owner-a'),(2,2,'drep-b','drep-b','owner-b'),(3,null,null,null,'follower'),(4,null,'drep-a',null,'unclaimed'),(5,null,null,null,'stranger');
      INSERT INTO drep_delegators VALUES ('drep-a','follower',now());
      INSERT INTO note (id,"drepId","authorId",title,content,visibility,"createdAt","updatedAt") VALUES
       (1,1,1,'A public','public','everyone','2026-01-01','2026-01-01'),
       (2,1,1,'A delegation secret','restricted','delegators','2026-01-02','2026-01-02'),
       (3,1,1,'A private secret','private','myself','2026-01-03','2026-01-03'),
       (4,2,2,'B public','public','everyone','2026-01-04','2026-01-04'),
       (5,2,2,'B delegation secret','restricted','delegators','2026-01-05','2026-01-05'),
       (6,2,2,'B private secret','private','myself','2026-01-06','2026-01-06'),
       (7,1,1,'Deleted secret','removed','everyone','2026-01-07','2026-01-07'),
       (8,1,1,'Unknown audience secret','draft','draft','2026-01-08','2026-01-08');
      UPDATE note SET "deletedAt"=now() WHERE id=7;`);
  });
  const seed = async () => {
    await db.query(`DELETE FROM note;
      INSERT INTO note (id,"drepId",title,content,visibility,tag,"createdAt","updatedAt")
      SELECT n,1,'Note '||n,'<p>Hello <b>world</b></p>'||repeat(' body',300),
      CASE WHEN n<=12 THEN 'everyone' WHEN n<=14 THEN 'delegators' ELSE 'myself' END,
      CASE n WHEN 1 THEN 'Budget' WHEN 2 THEN ' budget ' WHEN 3 THEN 'BUDGET' WHEN 4 THEN 'budget  2026' WHEN 5 THEN 'Budget 2026' ELSE 'Other' END,
      '2026-11-01'::timestamp + n*interval '1 hour','2026-11-02' FROM generate_series(1,15) n;
      UPDATE note SET "editedAt"='2026-11-02' WHERE id=1;
      INSERT INTO note (id,"drepId",title,content,visibility,"createdAt","updatedAt") VALUES
      (20,2,'B secret','hidden','delegators','2026-11-20','2026-11-20');
      INSERT INTO reaction VALUES (1,13,'note','rocket',null),(2,1,'note','like',null),(3,1,'comment','like',null),(4,15,'note','thumbsup',null),(5,1,'note','like',now());
      INSERT INTO comment VALUES (1,13,'note',null),(2,1,'comment',null),(3,2,'comment',null),(4,1,'note',null),(5,15,'note',null),(6,20,'note',null),(7,1,'note',now()),(8,7,'comment',null);
      INSERT INTO attachment (id,parentid,parententity,"attachmentType","deletedAt") VALUES (1,1,'note','pdf',null),(2,1,'note','link',null),(3,1,'note','png',now()),(4,1,'comment','jpg',null);`);
  };
  it.each([
    [undefined, 12, 1, 1, 'anonymous', 1],
    [cookie(5, 'stranger'), 12, 1, 1, 'non-delegator', 1],
    [cookie(3, 'follower'), 14, 4, 2, 'delegator', 2],
    [cookie(1, 'owner-a'), 15, 5, 3, 'owner', 3],
  ])(
    'isolates audience in cards, totals and every aggregate (case %#)',
    async (session, total, responses, withResponses, reader, reactions) => {
      await seed();
      const first = await feed(session);
      expect(first.total).toBe(total);
      expect(first.notes).toHaveLength(10);
      expect(first.notes[0].editedAt).toBeNull();
      expect(first.numbers.total).toBe(total);
      expect(first.numbers.responseCount).toBe(responses);
      expect(first.numbers.notesWithResponses).toBe(withResponses);
      expect(first.reader).toBe(reader);
      expect(first.numbers.reactionCount).toBe(reactions);
      expect(first.numbers.averageResponses).toBeCloseTo(responses / total);
      expect(first.numbers.reactions).toEqual({
        like: 1,
        thumbsup: total === 15 ? 1 : 0,
        thumbsdown: 0,
        rocket: total >= 14 ? 1 : 0,
      });
      expect(first.sharingCounts).toEqual(
        total === 15 ? { everyone: 12, delegators: 2, myself: 1 } : null,
      );
      const second = await feed(session, { cursor: first.nextCursor });
      expect(second.notes).toHaveLength(total - 10);
      expect(second.nextCursor).toBeNull();
      expect(second.numbers).toEqual(first.numbers);
      expect(second.reader).toBe(reader);
      expect([...first.notes, ...second.notes].map((n) => n.id)).toEqual(
        Array.from({ length: total }, (_, i) => total - i),
      );
      const card = second.notes.find((n) => n.id === 1);
      expect(card).toMatchObject({
        fileCount: 1,
        linkCount: 1,
        responseCount: 1,
        editedAt: '2026-11-02T00:00:00.000Z',
        reactions: { like: 1 },
      });
      expect(card?.excerpt).toContain('Hello world');
      expect(card?.createdAt).toBe(
        new Date(String(card?.createdAt)).toISOString(),
      );
      expect(card?.excerpt.length).toBeLessThanOrEqual(320);
      expect(card).not.toHaveProperty('content');
      expect(JSON.stringify(first)).not.toContain('B secret');
    },
  );
  it('pages 23 public notes 10/10/3 including tied timestamps and beyond the end', async () => {
    await db.query(
      `DELETE FROM note; INSERT INTO note (id,"drepId",title,content,visibility,"createdAt","updatedAt") SELECT n,1,'n'||n,'body','everyone','2026-11-01','2026-11-01' FROM generate_series(1,23)n`,
    );
    const ids: number[] = [];
    let cursor: string | null = null;
    for (const size of [10, 10, 3]) {
      const page = await feed(undefined, cursor ? { cursor } : {});
      expect(page.notes).toHaveLength(size);
      expect(page.total).toBe(23);
      ids.push(...page.notes.map((n) => n.id));
      cursor = page.nextCursor;
    }
    expect(cursor).toBeNull();
    expect(ids).toEqual(Array.from({ length: 23 }, (_, i) => 23 - i));
    expect((await feed(undefined, { cursor: 1 })).notes).toEqual([]);
  });
  it('counts six UTC calendar months with zeros, older notes only in total', async () => {
    await seed();
    await db.query(`UPDATE note SET "createdAt"='2026-04-01' WHERE id=1`);
    const body = await feed();
    expect(body.numbers.months).toEqual(
      ['06', '07', '08', '09', '10', '11'].map((m) => ({
        month: '2026-' + m,
        count: m === '11' ? 11 : 0,
      })),
    );
    expect(body.total).toBe(12);
  });
  it('normalizes and deduplicates tags per note, retaining first saved form and alphabetical ties', async () => {
    await seed();
    await db.query(
      `UPDATE note SET tag=null WHERE id>5; UPDATE note SET tag='Budget,BUDGET' WHERE id=1`,
    );
    expect((await feed()).numbers.tags).toEqual([
      { tag: 'Budget', count: 3 },
      { tag: 'budget  2026', count: 2 },
    ]);
    await db.query(
      `UPDATE note SET tag=CASE id WHEN 1 THEN 'z' WHEN 2 THEN 'c' WHEN 3 THEN 'b' WHEN 4 THEN 'a' ELSE 'd' END`,
    );
    expect((await feed()).numbers.tags.map((t) => t.tag)).toEqual([
      'd',
      'a',
      'b',
      'c',
    ]);
  });
  it('applies all eight owner filter combinations, never changing numbers/counts', async () => {
    await seed();
    const baseline = await feed(cookie(1, 'owner-a'));
    const kinds = ['everyone', 'delegators', 'myself'];
    for (let mask = 0; mask < 8; mask++) {
      const sharing = kinds.filter((_, i) => mask & (1 << i));

      const body = await feed(
        cookie(1, 'owner-a'),
        sharing.length ? { sharing } : { sharing: '' },
      );
      expect(body.filteredTotal).toBe(
        sharing.length
          ? sharing.reduce(
              (n, k) => n + { everyone: 12, delegators: 2, myself: 1 }[k],
              0,
            )
          : 0,
      );
      expect(body.numbers).toEqual(baseline.numbers);
      expect(body.sharingCounts).toEqual(baseline.sharingCounts);
    }
    for (const session of [
      undefined,
      cookie(3, 'follower'),
      cookie(5, 'stranger'),
    ]) {
      const baseline = await feed(session);
      expect(await feed(session, { sharing: ['myself'] })).toEqual(baseline);
    }
  });
  it('ignores forged reader identity in query/body and returns safe empty shapes', async () => {
    await seed();
    const baseline = await feed();
    expect(
      await feed(undefined, {
        stakeKey: 'owner-a',
        'stakeKeys[stakeKey]': 'follower',
        address: 'owner-a',
      }),
    ).toEqual(baseline);
    expect(
      (await get().send({ stakeKey: 'owner-a' }).expect(200)).body,
    ).toEqual(baseline);
    await db.query(`DELETE FROM note WHERE visibility='everyone'`);
    const restricted = await feed();
    await db.query('DELETE FROM note');
    expect(await feed()).toEqual(restricted);
    expect(restricted.notes).toEqual([]);
    expect(restricted.total).toBe(0);
    expect(restricted.numbers.tags).toEqual([]);
    expect(restricted.numbers.averageResponses).toBe(0);
  });
  it('rechecks delegation on every page and reports failure with unknown freshness', async () => {
    await seed();
    const first = await feed(cookie(3, 'follower'));
    expect(first.updatedAt).toMatch(/^2026-11-/);
    expect(first).toMatchObject({
      epoch: null,
      chainEpoch: null,
      delegationCheckFailed: false,
    });
    liveDelegations.set('follower', 'drep-b');
    expect(
      (await feed(cookie(3, 'follower'), { cursor: first.nextCursor })).total,
    ).toBe(12);
    delegationUnavailable = true;
    expect(await feed(cookie(3, 'follower'))).toMatchObject({
      total: 12,
      delegationCheckFailed: true,
      reader: 'unchecked',
      updatedAt: null,
      epoch: null,
      chainEpoch: null,
    });
    expect((await feed()).updatedAt).toBeNull();
  });
  it('rejects malformed params/cursors/sharing and prevents cache leakage', async () => {
    await get('/notes/drep/no').expect(400);
    await get('/notes/drep/2147483648').expect(400);
    await get().query({ cursor: '2147483648' }).expect(400);
    await get().query({ cursor: 'bad' }).expect(400);
    await get()
      .query({ sharing: ['bad'] })
      .expect(400);
    const res = await get().expect(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(res.headers.vary).toContain('Cookie');
  });
  it('treats invisible, deleted, foreign and nonexistent cursor IDs identically', async () => {
    const baseline = await feed(undefined, { cursor: 999 });
    expect((await feed()).total).toBe(1);
    for (const cursor of [2, 3, 5, 6, 7, 8])
      expect(await feed(undefined, { cursor })).toEqual(baseline);
  });
  it('serves only the reader set to forged/expired/revoked sessions and after claim removal', async () => {
    await seed();
    const visitor = await feed();
    for (const session of [
      `${SESSION_COOKIE}=forged`,
      cookie(123, 'owner-a'),
      cookie(1, 'owner-a', '-1s'),
    ])
      expect(await feed(session)).toEqual(visitor);
    await db.query('UPDATE signature SET "drepId"=NULL WHERE id=1');
    expect((await feed(cookie(1, 'owner-a'))).total).toBe(12);
  });
  it('uses identical request counts when restricted notes exist or do not', async () => {
    await seed();
    const query = vi.spyOn(db, 'query');
    await feed();
    const first = query.mock.calls.length;
    query.mockClear();
    await db.query("DELETE FROM note WHERE visibility<>'everyone'");
    query.mockClear();
    await feed();
    expect(query.mock.calls.length).toBe(first);
    expect(first).toBe(1);
    query.mockRestore();
    expect(chainLookup).not.toHaveBeenCalled();
  });
  it('uses UTC months and dates even with a non-UTC database session', async () => {
    await seed();
    await db.query(
      "SET timezone='Pacific/Kiritimati'; UPDATE note SET \"createdAt\"='2026-06-01 00:00:00' WHERE id=1",
    );
    const body = await feed();
    expect(body.numbers.months[0]).toEqual({ month: '2026-06', count: 1 });
    let cursor = body.nextCursor;
    let notes = body.notes;
    while (cursor) {
      const page = await feed(undefined, { cursor });
      notes = [...notes, ...page.notes];
      cursor = page.nextCursor;
    }
    expect(notes.find((n) => n.id === 1)?.createdAt).toBe(
      '2026-06-01T00:00:00.000Z',
    );
    await db.query("SET timezone='UTC'");
  });
});
