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
import { HttpException, INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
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

type Feed = import('../src/note/global-notes.contract').GlobalNotesResponse;
describe('notes: real PostgreSQL policy and optional cookie sessions', () => {
  let db: DataSource;
  let app: INestApplication;
  let liveDelegations: Map<string, string>;
  let delegationUnavailable = false;
  const chainLookup = vi.fn(async (stakeKey: string): Promise<unknown> => {
    if (delegationUnavailable) throw new Error('chain unavailable');
    return { drep_id: liveDelegations.get(stakeKey) ?? null };
  });
  const jwt = new JwtService({ secret: 'notes-test-only' });
  const cookie = (id: number, stakeKey: string, expiresIn = '1h') =>
    `${SESSION_COOKIE}=${jwt.sign({ sub: id, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: expiresIn as '1h' })}`;
  const http = () => request(app.getHttpServer() as Server);
  const get = (path = '/notes/all', session?: string) => {
    const call = http().get(path);
    return session ? call.set('Cookie', session) : call;
  };
  const feed = async (
    session?: string,
    query: Record<string, unknown> = {},
  ) => {
    const res = await get('/notes/all', session).query(query).expect(200);
    return res.body as Feed;
  };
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
      CREATE TEMP TABLE drep (id int,"createdAt" timestamptz,"updatedAt" timestamptz,"deletedAt" timestamptz);
      CREATE TEMP TABLE signature (id int,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,signature text,"signatureKey" text,"lastSignedIn" timestamptz,type text);
      CREATE TEMP TABLE dreps (drep_id text,hex text,metadata jsonb);
      CREATE TEMP TABLE drep_delegators (drep_id text,stake_address text,updated_at timestamptz);
      CREATE TEMP TABLE attachment (id int,name text,legacy boolean,"noteId" int,"commentId" int,"publicId" uuid,"originalName" text,"mediaType" text,"sizeBytes" int,"boundAt" timestamp,"deletedAt" timestamp,parentid int,parententity text,"attachmentType" text);
      CREATE TEMP TABLE reaction (id int,"parentId" int,"parentEntity" text,type text,"deletedAt" timestamp,voter text);
      CREATE TEMP TABLE comment (id int,"parentId" int,"parentEntity" text,"deletedAt" timestamp);
      CREATE TEMP TABLE note (id int,"drepId" int,"authorId" int,title text,content text,tag text,visibility text,"createdAt" timestamp,"updatedAt" timestamp,"deletedAt" timestamp,version int DEFAULT 1,"editedAt" timestamp,"publishedAt" timestamp,links jsonb DEFAULT '[]',attachments jsonb DEFAULT '[]');
    `);
    const repository = new NoteRepository(db);
    const service = new NoteService(
      repository,
      { findByParent: vi.fn(async () => []) } as never,
      { getCommentsWithReactionsAndReplies: vi.fn(async () => []) } as never,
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
  });
  afterAll(async () => {
    await app?.close();
    await db?.destroy();
  });
  beforeEach(async () => {
    liveDelegations = new Map([['follower', 'drep-a']]);
    delegationUnavailable = false;
    chainLookup.mockClear();
    await db.query(`TRUNCATE drep,signature,dreps,drep_delegators,note,attachment,reaction,comment;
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
  it.each([
    [undefined, [4, 1]],
    [cookie(3, 'follower'), [4, 2, 1]],
    [cookie(1, 'owner-a'), [4, 3, 2, 1]],
    [cookie(4, 'unclaimed'), [4, 1]],
    [cookie(5, 'stranger'), [4, 1]],
  ])(
    'returns only readable global notes and total (%s)',
    async (session, ids) => {
      const body = await feed(session);
      expect(body.notes.map((n) => n.id)).toEqual(ids);
      expect(body.total).toBe(ids.length);
      expect(body.notes.every((n) => n.author.voterId && n.author.drepId)).toBe(
        true,
      );
      expect(body.delegationCheckFailed).toBe(false);
    },
  );
  it('ignores nested/bracket/body forged stake identities', async () => {
    const baseline = await feed();
    for (const stake of ['owner-a', 'follower']) {
      expect(
        await feed(undefined, {
          'stakeKeys[stakeKey]': stake,
          'stakeKeys[stakeKeyBech32]': stake,
          stakeKey: stake,
        }),
      ).toEqual(baseline);
      const res = await get()
        .send({ stakeKeys: { stakeKey: stake } })
        .expect(200);
      expect(res.body).toEqual(baseline);
    }
  });
  it('treats forged, expired, and revoked sessions as signed out', async () => {
    for (const session of [
      `${SESSION_COOKIE}=forged`,
      cookie(3, 'follower', '-1s'),
      cookie(123, 'follower'),
    ])
      expect(await feed(session)).toEqual(await feed());
  });
  it('revokes delegation and claim privileges on the next request', async () => {
    expect((await feed(cookie(3, 'follower'))).total).toBe(3);
    liveDelegations.delete('follower');
    expect((await feed(cookie(3, 'follower'))).total).toBe(2);
    expect((await feed(cookie(1, 'owner-a'))).total).toBe(4);
    await db.query('UPDATE signature SET "drepId"=NULL WHERE id=1');
    expect((await feed(cookie(1, 'owner-a'))).total).toBe(2);
  });
  it('changes the opaque global audience marker on live delegation, ownership and expired-session changes', async () => {
    const actor = cookie(3, 'follower');
    const allowed = await feed(actor);
    expect(allowed.readerScope).toMatch(/^[a-f0-9]{64}$/);
    expect((await feed(actor, { page: 2 })).readerScope).toBe(
      allowed.readerScope,
    );
    liveDelegations.delete('follower');
    expect((await feed(actor)).readerScope).not.toBe(allowed.readerScope);
    const own = await feed(cookie(1, 'owner-a'));
    await db.query('UPDATE signature SET "drepId"=NULL WHERE id=1');
    expect((await feed(cookie(1, 'owner-a'))).readerScope).not.toBe(
      own.readerScope,
    );
    expect((await feed(cookie(3, 'follower', '-1s'))).readerScope).toBe(
      (await feed()).readerScope,
    );
    expect(JSON.stringify(allowed)).not.toContain('follower');
  });
  it('makes private, deleted, and unknown IDs byte-identical for visitors and other wallets', async () => {
    for (const session of [
      undefined,
      cookie(5, 'stranger'),
      cookie(3, 'follower'),
    ]) {
      const responses = await Promise.all(
        [3, 7, 999].map((id) =>
          get(`/notes/${id}/single`, session).expect(404),
        ),
      );
      expect(responses[0].text).toBe(responses[1].text);
      expect(responses[1].text).toBe(responses[2].text);
      expect(responses[0].headers['cache-control']).toBe('private, no-store');
    }
  });
  it('returns only author/reason for a denied delegator note, never restricted fields', async () => {
    const response = await get('/notes/2/single').expect(200);
    expect(response.body).toEqual({
      status: 'for_delegators',
      author: { drepId: 1, voterId: 'drep-a' },
      delegationCheckFailed: false,
    });
    expect(JSON.stringify(response.body)).not.toMatch(
      /secret|restricted|title|content|stakeKey|signature|tag/,
    );
    const allowed = await get('/notes/2/single', cookie(3, 'follower')).expect(
      200,
    );
    expect(allowed.body.title).toBe('A delegation secret');
    const own = await get('/notes/3/single', cookie(1, 'owner-a')).expect(200);
    expect(own.body.title).toBe('A private secret');
  });
  it('returns a legacy image receipt only to readers of the text it belongs to', async () => {
    await db.query(`INSERT INTO attachment(id,name,legacy,"noteId","publicId","originalName","mediaType","sizeBytes","boundAt")
      VALUES (101,'new-upload-storage-name',false,1,'2eb039fd-bef9-4ca4-8229-34fb621ce3d2','chart.png','image/png',32,now()),
             (102,'chart.png',true,2,'dfa410db-baff-48a3-801f-47a399bdcfcd','chart.png','image/png',32,now())`);
    const publicNote = await get('/notes/1/single').expect(200);
    expect(publicNote.body.uploads).toEqual([
      expect.objectContaining({ id: 101 }),
    ]);
    expect(publicNote.body.uploads[0]).not.toHaveProperty('legacyUrl');
    const denied = await get('/notes/2/single').expect(200);
    expect(denied.body).not.toHaveProperty('uploads');
    const allowed = await get('/notes/2/single', cookie(3, 'follower')).expect(
      200,
    );
    expect(allowed.body.uploads).toEqual([
      expect.objectContaining({ id: 102, legacyUrl: '/attachments/chart.png' }),
    ]);
  });
  it('keeps the permission predicate on every page in both directions, with ten items and stable ties', async () => {
    await db.query(`INSERT INTO note (id,"drepId",title,content,visibility,"createdAt","updatedAt")
      SELECT n,1,'Public '||n,'public','everyone','2026-02-01','2026-02-01' FROM generate_series(10,32) n`);
    for (const session of [
      undefined,
      cookie(3, 'follower'),
      cookie(1, 'owner-a'),
    ]) {
      const all: number[] = [];
      let page = await feed(session);
      expect(page.notes).toHaveLength(10);
      const total = page.total;
      for (let i = 0; i < 5 && page.notes.length; i++) {
        all.push(...page.notes.map((n) => n.id));
        page = await feed(session, {
          currentNoteCursor: page.notes.at(-1).id,
          request: 'before',
        });
        expect(page.total).toBe(total);
      }
      expect(all.length).toBe(total);
      expect(new Set(all).size).toBe(total);
      expect(all).not.toContain(5);
      expect(all).not.toContain(6);
      expect(all).not.toContain(7);
      expect(all).not.toContain(8);
      if (!session) expect(all).not.toContain(2);
      const newer: number[] = [];
      page = await feed(session, {
        currentNoteCursor: all.at(-1),
        request: 'after',
      });
      for (let i = 0; i < 5 && page.notes.length; i++) {
        newer.push(...page.notes.map((n) => n.id));
        page = await feed(session, {
          currentNoteCursor: page.notes[0].id,
          request: 'after',
        });
      }
      expect([...newer].sort((a, b) => a - b)).toEqual(
        all.slice(0, -1).sort((a, b) => a - b),
      );
    }
  });
  it('fails closed visibly when delegation lookup fails, including counts and detail', async () => {
    delegationUnavailable = true;
    const body = await feed(cookie(3, 'follower'));
    expect(body.notes.map((n) => n.id)).toEqual([4, 1]);
    expect(body.total).toBe(2);
    expect(body.delegationCheckFailed).toBe(true);
    const detail = await get('/notes/2/single', cookie(3, 'follower')).expect(
      200,
    );
    expect(detail.body.delegationCheckFailed).toBe(true);
    expect(JSON.stringify(detail.body)).not.toContain('secret');
    const privateResponse = await get(
      '/notes/3/single',
      cookie(1, 'owner-a'),
    ).expect(404);
    const unknownResponse = await get(
      '/notes/999/single',
      cookie(1, 'owner-a'),
    ).expect(404);
    expect(privateResponse.text).toBe(unknownResponse.text);
    expect(privateResponse.body.delegationCheckFailed).toBe(true);
  });
  it('treats an unregistered reward account (provider 404) as nondelegation, keeping owner reads', async () => {
    chainLookup.mockRejectedValueOnce(
      new HttpException('Cardano record not found', 404),
    );
    const page = await feed(cookie(1, 'owner-a'));
    expect(page.delegationCheckFailed).toBe(false);
    expect(page.notes.map((n) => n.id)).toContain(3);
  });
  it('treats an incomplete provider account response as a failed check, not nondelegation', async () => {
    chainLookup.mockResolvedValueOnce({});
    const page = await feed(cookie(3, 'follower'));
    expect(page.total).toBe(2);
    expect(page.delegationCheckFailed).toBe(true);
  });
  it('uses only the session stake key against live chain state, never the stale index', async () => {
    await db.query("UPDATE drep_delegators SET drep_id='drep-b'");
    expect((await feed(cookie(3, 'follower'))).notes.map((n) => n.id)).toEqual([
      4, 2, 1,
    ]);
    expect(chainLookup).toHaveBeenLastCalledWith('follower');
    liveDelegations.set('follower', 'drep-b');
    expect((await feed(cookie(3, 'follower'))).notes.map((n) => n.id)).toEqual([
      5, 4, 1,
    ]);
    chainLookup.mockClear();
    await feed();
    expect(chainLookup).not.toHaveBeenCalled();
  });
  it('makes an unreadable cursor indistinguishable from deleted or unknown cursors', async () => {
    const pages = await Promise.all(
      [3, 7, 999].map((currentNoteCursor) =>
        feed(undefined, { currentNoteCursor, request: 'before' }),
      ),
    );
    expect(pages[0]).toEqual(pages[1]);
    expect(pages[1]).toEqual(pages[2]);
  });
  it('pages and restores the exact 20/22/23 readable set with stable equal-date order', async () => {
    await db.query(`TRUNCATE note;
      INSERT INTO note (id,"drepId",title,content,visibility,"createdAt","updatedAt")
      SELECT n,CASE WHEN n%2=0 THEN 2 ELSE 1 END,'Public '||n,'public','everyone','2026-02-01','2026-02-01' FROM generate_series(1,20) n;
      INSERT INTO note (id,"drepId",title,content,visibility,"createdAt","updatedAt") VALUES
       (21,1,'Delegate 21','secret','delegators','2026-02-01','2026-02-01'),
       (22,1,'Delegate 22','secret','delegators','2026-02-01','2026-02-01'),
       (23,1,'Private 23','private','myself','2026-02-01','2026-02-01'),
       (24,2,'Hidden B','hidden','myself','2026-02-01','2026-02-01');`);
    for (const [session, total] of [
      [undefined, 20],
      [cookie(5, 'stranger'), 20],
      [cookie(3, 'follower'), 22],
      [cookie(1, 'owner-a'), 23],
    ] as const) {
      const restored: number[] = [];
      for (let page = 1; page <= 4; page++) {
        const body = await feed(session, { page });
        const expected = Array.from(
          { length: total },
          (_, i) => total - i,
        ).slice((page - 1) * 10, page * 10);
        expect(body.notes.map((n) => n.id)).toEqual(expected);
        expect(body).toMatchObject({
          total,
          page,
          pageSize: 10,
          totalPages: Math.ceil(total / 10),
          hasMore: page * 10 < total,
        });
        restored.push(...body.notes.map((n) => n.id));
        expect(JSON.stringify(body)).not.toContain('Hidden B');
      }
      expect(restored).toEqual(
        Array.from({ length: total }, (_, i) => total - i),
      );
      const excessive = await feed(session, { page: 2147483647 });
      expect(excessive.notes).toEqual([]);
      expect(excessive.hasMore).toBe(false);
      expect(excessive.total).toBe(total);
    }
    await db.query('TRUNCATE note');
    expect(await feed()).toMatchObject({
      notes: [],
      total: 0,
      page: 1,
      totalPages: 0,
      hasMore: false,
      nextCursor: null,
    });
  });
  it('returns safe summaries and canonical metadata without thread hydration, in one list statement', async () => {
    await db.query(`INSERT INTO dreps(drep_id,hex,metadata) VALUES ('drep-a','',
      '{"json_metadata":{"body":{"givenName":{"@value":"Ada"},"image":{"contentUrl":"https://example.test/ada.png"}}}}');
      UPDATE note SET content='<script>secret()</script><p>Hello <b>world</b></p>'||repeat(' end',500),tag='governance,treasury',links='[{"text":"source","url":"https://example.test"}]',"publishedAt"='2026-02-01',"editedAt"='2026-02-02' WHERE id=1;
      INSERT INTO reaction VALUES (1,1,'note','like',null,'owner-a'),(2,1,'note','rocket',null,'follower'),(3,1,'comment','like',null,'owner-a'),(4,1,'note','like',now(),'owner-a');
      INSERT INTO comment VALUES (10,1,'note',null),(11,10,'comment',null),(12,1,'note',now()),(13,12,'comment',null),(14,2,'note',null);
      INSERT INTO attachment(id,"noteId","commentId","boundAt",legacy,parentid,parententity,"attachmentType") VALUES
      (1,1,null,now(),false,1,'note','png'),(2,null,null,null,true,1,'note','link'),(3,1,10,now(),false,10,'comment','png');`);
    const queries = vi.spyOn(db, 'query');
    const body = await feed();
    expect(queries).toHaveBeenCalledTimes(1);
    queries.mockRestore();
    const card = body.notes[0];
    expect(card).toMatchObject({
      id: 1,
      title: 'A public',
      author: {
        drepId: 1,
        voterId: 'drep-a',
        displayName: 'Ada',
        imageUrl: 'https://example.test/ada.png',
      },
      publishedAt: '2026-02-01T00:00:00.000Z',
      editedAt: '2026-02-02T00:00:00.000Z',
      sharing: 'everyone',
      tags: ['governance', 'treasury'],
      fileCount: 1,
      linkCount: 2,
      reactions: { like: 1, rocket: 1, thumbsup: 0, thumbsdown: 0 },
      responseCount: 2,
    });
    expect(card.excerpt).toMatch(/^Hello world/);
    expect(card.excerpt.length).toBeLessThanOrEqual(320);
    expect(Object.keys(card).sort()).toEqual(
      [
        'id',
        'title',
        'author',
        'publishedAt',
        'createdAt',
        'updatedAt',
        'editedAt',
        'sharing',
        'tags',
        'excerpt',
        'fileCount',
        'linkCount',
        'reactions',
        'responseCount',
        'viewerReactions',
      ].sort(),
    );
    expect(body).not.toHaveProperty('numbers');
    expect(JSON.stringify(body)).not.toMatch(
      /secret|stakeKey|signatureKey|comments|uploads|note_content/,
    );
    expect(body.notes[1].author).toEqual({
      drepId: 2,
      voterId: 'drep-b',
      displayName: 'drep-b',
      imageUrl: null,
    });
    await db.query(
      `UPDATE dreps SET metadata='{"json_metadata":{"body":{"givenName":{},"image":{"contentUrl":"javascript:bad()"}}}}'`,
    );
    expect((await feed()).notes[0].author).toMatchObject({
      displayName: 'drep-a',
      imageUrl: null,
    });
    expect(card.viewerReactions).toEqual([]);
    const own = await feed(cookie(1, 'owner-a'));
    expect(own.notes.find((n) => n.id === 1)?.viewerReactions).toEqual([
      'like',
    ]);
    expect(own.notes.find((n) => n.id === 3)).toMatchObject({
      responseCount: 0,
      reactions: { like: 0, thumbsup: 0, thumbsdown: 0, rocket: 0 },
    });
  });
  it('uses a fresh readable snapshot after inserts, deletes, visibility and session changes', async () => {
    const before = await feed(cookie(1, 'owner-a'), { page: 1 });
    await db.query(`INSERT INTO note(id,"drepId",title,content,visibility,"createdAt","updatedAt") VALUES(100,2,'Inserted','public','everyone','2026-03-01','2026-03-01');
      UPDATE note SET "deletedAt"=now() WHERE id=4;
      UPDATE note SET visibility='myself' WHERE id=1;`);
    const after = await feed(undefined, { page: 1 });
    expect(before.total).toBe(4);
    expect(after.notes.map((n) => n.id)).toEqual([100]);
    expect(after.total).toBe(1);
  });
  it('does not allow public caching for either reader', async () => {
    for (const session of [undefined, cookie(1, 'owner-a')]) {
      const response = await get('/notes/all', session).expect(200);
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.headers.vary).toContain('Cookie');
    }
  });
});
