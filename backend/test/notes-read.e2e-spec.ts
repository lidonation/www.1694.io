import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { bech32 } from 'bech32';
import * as Cardano from '@emurgo/cardano-serialization-lib-nodejs';
import { NoteController } from '../src/note/note.controller';
import { NoteService } from '../src/note/note.service';
import { CommentsController } from '../src/comments/comments.controller';
import { CommentsService } from '../src/comments/comments.service';
import { NoteRepository } from '../src/repository/voltaire/note.repository';
import { CommentRepository } from '../src/repository/voltaire/comment.repository';
import { ReactionRepository } from '../src/repository/voltaire/reactions.repository';
import { SignatureRepository } from '../src/repository/voltaire/signature.repository';
import { DRepRepository } from '../src/repository/voltaire/dRep.repository';
import { NotificationsService } from '../src/notifications/notifications.service';
import { VoterService } from '../src/voter/voter.service';
import { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { SessionStrategy } from '../src/auth/strategies/session.strategy';
import { Note } from '../src/entities/note.entity';
import { Drep } from '../src/entities/drep.entity';
import { Signature } from '../src/entities/signatures.entity';
import {
  Comment,
  CommentParentEntityType,
} from '../src/entities/comment.entity';
import {
  Reaction,
  ReactionParentEntityType,
} from '../src/entities/reaction.entity';
import { Server } from 'http';

const stake = (seed: number) =>
  Cardano.RewardAddress.new(
    0,
    Cardano.Credential.from_keyhash(
      Cardano.Ed25519KeyHash.from_bytes(Buffer.alloc(28, seed)),
    ),
  )
    .to_address()
    .to_bech32();
const owner = stake(1),
  delegator = stake(2),
  stranger = stake(3);
const drep = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 4)));
const cip129 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.concat([Buffer.from([0x22]), Buffer.alloc(28, 4)])),
);
const feedNotes = ({ body }: { body: unknown }) =>
  body as { note_id: number; note_visibility: string }[];
const noteBody = ({ body }: { body: unknown }) =>
  body as { content: string; comments: unknown[]; reactions: unknown[] };
const commentBody = ({ body }: { body: unknown }) =>
  body as { content: string }[];
const jwt = new JwtService({ secret: 'notes-local-test' });
const token = (stakeKey: string, extra = {}) =>
  jwt.sign({ stakeKey, sessionVersion: 1, ...extra });

// Run only against a disposable database: NOTES_TEST_DB_URL=postgres://... yarn test:e2e notes-read
// Each run owns one schema; no application tables or live services are used.
describe('Notes read HTTP contract', () => {
  let db: DataSource, app: INestApplication, server: Server;
  let notes: NoteRepository,
    comments: CommentRepository,
    reactions: ReactionRepository;
  let lookup: jest.SpyInstance;
  const schema = `notes_read_${process.pid}`;
  const ids: Record<string, number> = {};
  let replyId: number, nestedReplyId: number, cycleId: number;
  let profileId: number;

  beforeAll(async () => {
    if (!process.env.NOTES_TEST_DB_URL)
      throw new Error(
        'Set NOTES_TEST_DB_URL to a disposable PostgreSQL database',
      );
    db = new DataSource({
      type: 'postgres',
      url: process.env.NOTES_TEST_DB_URL,
      schema,
      extra: { options: `-c search_path=${schema}` },
      entities: [Note, Drep, Signature, Comment, Reaction],
    });
    await db.initialize();
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.synchronize();
    await db.query(
      'CREATE TABLE dreps (drep_id text, metadata jsonb, voting_power_ada numeric, has_script boolean)',
    );
    await db.query(
      'CREATE TABLE drep_delegators (stake_address text, drep_id text, updated_at timestamptz)',
    );
    await db.query(
      'INSERT INTO drep_delegators VALUES ($1,$2,now()),($3,$4,now())',
      [delegator, cip129, stranger, 'drep_other'],
    );
    const profile = await db.getRepository(Drep).save({});
    profileId = profile.id;
    const signature = await db.getRepository(Signature).save({
      drep: profile,
      stakeKey: owner,
      voterId: drep,
      drep_bech32: cip129,
    });
    // Two signatures for the same profile must not duplicate feed entries.
    await db.getRepository(Signature).save({
      drep: profile,
      stakeKey: stake(5),
      voterId: drep,
      drep_bech32: cip129,
    });
    for (const visibility of ['everyone', 'delegators', 'myself', 'unknown']) {
      const note = await db.getRepository(Note).save({
        title: visibility,
        content: `body-${visibility}`,
        visibility,
        drep: profile,
        author: signature,
      });
      ids[visibility] = note.id;
      const comment = await db.getRepository(Comment).save({
        parentId: note.id,
        parentEntity: CommentParentEntityType.Note,
        content: `response-${visibility}`,
        voter: owner,
      });
      if (visibility === 'delegators') {
        replyId = comment.id;
        const nested = await db.getRepository(Comment).save({
          parentId: replyId,
          parentEntity: CommentParentEntityType.Comment,
          content: 'nested',
          voter: owner,
        });
        nestedReplyId = nested.id;
        await db.getRepository(Comment).save({
          parentId: nestedReplyId,
          parentEntity: CommentParentEntityType.Comment,
          content: 'deep',
          voter: owner,
        });
      }
      await db.getRepository(Reaction).save({
        parentId: note.id,
        parentEntity: ReactionParentEntityType.Note,
        voter: owner,
      });
    }
    const otherProfile = await db.getRepository(Drep).save({});
    const otherSignature = await db.getRepository(Signature).save({
      drep: otherProfile,
      stakeKey: stake(9),
      voterId: bech32.encode(
        'drep_script',
        bech32.toWords(Buffer.alloc(28, 4)),
      ),
    });
    for (const visibility of ['delegators', 'myself']) {
      const other = await db.getRepository(Note).save({
        title: `other-${visibility}`,
        content: 'other-profile',
        visibility,
        drep: otherProfile,
        author: otherSignature,
      });
      ids[`other-${visibility}`] = other.id;
    }
    // More than a page, interleaving all visibility values.
    for (let i = 0; i < 50; i++)
      await db.getRepository(Note).save({
        title: `page-${i}`,
        content: 'page',
        visibility: ['everyone', 'delegators', 'myself'][i % 3],
        drep: profile,
        author: signature,
      });
    const cycle = await db.getRepository(Comment).save({
      parentId: 99999,
      parentEntity: CommentParentEntityType.Comment,
      content: 'cycle',
      voter: owner,
    });
    cycleId = cycle.id;
    await db.getRepository(Comment).update(cycleId, { parentId: cycleId });
    reactions = new ReactionRepository(db);
    comments = new CommentRepository(db, reactions);
    notes = new NoteRepository(db);
    const voter = new VoterService(db, {} as BlockfrostService);
    lookup = jest.spyOn(voter, 'getAdaHolderCurrentDelegation');
    const module = await Test.createTestingModule({
      controllers: [NoteController, CommentsController],
      providers: [
        NoteService,
        CommentsService,
        SessionStrategy,
        { provide: ConfigService, useValue: { get: () => 'notes-local-test' } },
        { provide: NoteRepository, useValue: notes },
        { provide: CommentRepository, useValue: comments },
        { provide: ReactionRepository, useValue: reactions },
        { provide: VoterService, useValue: voter },
        { provide: SignatureRepository, useValue: {} },
        { provide: DRepRepository, useValue: {} },
        { provide: NotificationsService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
    server = app.getHttpServer() as Server;
  });
  afterAll(async () => {
    await app?.close();
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA "${schema}" CASCADE`);
      await db.destroy();
    }
  });
  afterEach(() => {
    jest.clearAllMocks();
  });
  const get = (path: string, session?: string) => {
    const req = request(server).get(path);
    return session ? req.set('Authorization-1694', `Bearer ${session}`) : req;
  };
  const feed = '/notes/all';

  it('ignores query identities and never queries delegation for an anonymous reader', async () => {
    const baseline = await get(feed).expect(200);
    for (const stakeKey of [owner, delegator]) {
      const result = await get(feed)
        .query({
          'stakeKeys[stakeKey]': stakeKey,
          'stakeKeys[stakeKeyBech32]': stakeKey,
        })
        .expect(200);
      expect(result.body).toEqual(baseline.body);
    }
    expect(lookup).not.toHaveBeenCalled();
    expect(
      feedNotes(baseline).every((n) => n.note_visibility === 'everyone'),
    ).toBe(true);
  });
  it.each(['before', 'after'])(
    'keeps the visibility predicate on every %s page',
    async (direction) => {
      for (let cursor = 0; cursor <= 80; cursor += 7) {
        const response = await get(feed)
          .query({ currentNoteCursor: cursor, request: direction })
          .expect(200);
        expect(
          feedNotes(response).every((n) => n.note_visibility === 'everyone'),
        ).toBe(true);
        expect(new Set(feedNotes(response).map((n) => n.note_id)).size).toBe(
          feedNotes(response).length,
        );
      }
    },
  );
  it.each([
    ['owner', owner, ['everyone', 'delegators', 'myself']],
    ['delegator', delegator, ['everyone', 'delegators']],
    ['stranger', stranger, ['everyone']],
  ])('reads the expected feed for %s', async (_label, stakeKey, allowed) => {
    const response = await get(feed, token(stakeKey)).expect(200);
    expect(new Set(feedNotes(response).map((n) => n.note_visibility))).toEqual(
      new Set(allowed),
    );
    expect(lookup).toHaveBeenCalledWith(stakeKey);
  });
  it('keeps restricted reads scoped to the note profile and credential kind', async () => {
    for (const stakeKey of [owner, delegator]) {
      const response = await get(feed, token(stakeKey))
        .query({ currentNoteCursor: ids['other-myself'], request: 'before' })
        .expect(200);
      expect(feedNotes(response).map((n) => n.note_id)).not.toEqual(
        expect.arrayContaining([ids['other-delegators']]),
      );
      expect(feedNotes(response).map((n) => n.note_id)).not.toEqual(
        expect.arrayContaining([ids['other-myself']]),
      );
      for (const visibility of ['delegators', 'myself'])
        await get(
          `/notes/${ids[`other-${visibility}`]}/single`,
          token(stakeKey),
        ).expect(404);
    }
  });
  it.each([
    ['voterId', drep],
    ['voterId', cip129],
    ['drep_bech32', drep],
    ['drep_bech32', cip129],
  ])(
    'matches a delegation with only %s stored in either ID format',
    async (column, id) => {
      await db
        .getRepository(Signature)
        .update(
          { drep: { id: profileId } },
          { voterId: null, drep_bech32: null, [column]: id },
        );
      try {
        await get(`/notes/${ids.delegators}/single`, token(delegator)).expect(
          200,
        );
      } finally {
        await db
          .getRepository(Signature)
          .update(
            { drep: { id: profileId } },
            { voterId: drep, drep_bech32: cip129 },
          );
      }
    },
  );
  it('marks all read responses as private and non-cacheable', async () => {
    for (const path of [
      feed,
      `/notes/${ids.everyone}/single`,
      `/comments/${ids.everyone}/note`,
    ])
      await get(path, token(owner))
        .expect(200)
        .expect('Cache-Control', 'private, no-store');
  });
  it.each(['myself', 'delegators', 'unknown'])(
    'makes hidden %s and missing notes indistinguishable',
    async (visibility) => {
      for (const session of [undefined, token(stranger)]) {
        const missing = await get('/notes/99999/single', session).expect(404);
        const hidden = await get(
          `/notes/${ids[visibility]}/single`,
          session,
        ).expect(404);
        expect(hidden.body).toEqual(missing.body);
      }
    },
  );
  it.each([
    ['everyone', undefined],
    ['delegators', token(delegator)],
    ['delegators', token(owner)],
    ['myself', token(owner)],
  ])(
    'loads allowed %s notes and their associations',
    async (visibility, session) => {
      const result = await get(
        `/notes/${ids[visibility]}/single`,
        session,
      ).expect(200);
      expect(noteBody(result).content).toBe(`body-${visibility}`);
      expect(noteBody(result).comments).toHaveLength(1);
      expect(noteBody(result).reactions).toHaveLength(1);
    },
  );
  it('walks persisted response ancestry and withholds content before hydration', async () => {
    const hydrate = jest.spyOn(comments, 'getCommentsWithReactionsAndReplies');
    const missing = await get('/comments/99999/note').expect(404);
    for (const path of [
      `/comments/${ids.myself}/note`,
      `/comments/${replyId}/comment`,
      `/comments/${nestedReplyId}/comment`,
      `/comments/${cycleId}/comment`,
      '/comments/99999/comment',
      '/comments/1/invalid',
    ]) {
      const result = await get(path).expect(404);
      expect(result.body).toEqual(missing.body);
    }
    expect(hydrate).not.toHaveBeenCalled();
    const result = await get(
      `/comments/${replyId}/comment`,
      token(delegator),
    ).expect(200);
    expect(commentBody(result)[0].content).toBe('nested');
    const deep = await get(
      `/comments/${nestedReplyId}/comment`,
      token(owner),
    ).expect(200);
    expect(commentBody(deep)[0].content).toBe('deep');
    hydrate.mockRestore();
  });
  it.each([
    'bad-token',
    token(owner, { exp: 1 }),
    token(owner, { sessionVersion: 0 }),
    jwt.sign({ stakeKey: 'invalid', sessionVersion: 1 }),
  ])('treats unusable sessions as anonymous', async (session) => {
    const signedOut = await get(feed).expect(200);
    expect((await get(feed, session).expect(200)).body).toEqual(signedOut.body);
    await get(`/notes/${ids.myself}/single`, session).expect(404);
    await get(`/comments/${replyId}/comment`, session).expect(404);
  });
  it('withholds delegated access when lookup throws, retaining independent ownership', async () => {
    lookup.mockRejectedValueOnce(new Error('local outage'));
    const result = await get(feed, token(delegator)).expect(200);
    expect(
      feedNotes(result).every((n) => n.note_visibility === 'everyone'),
    ).toBe(true);
    lookup.mockRejectedValueOnce(new Error('local outage'));
    await get(`/notes/${ids.delegators}/single`, token(delegator)).expect(404);
    lookup.mockRejectedValueOnce(new Error('local outage'));
    await get(`/notes/${ids.myself}/single`, token(owner)).expect(200);
  });
  it.each(['nope', '0', '-1', '1.5', '9007199254740993'])(
    'returns the same 404 for invalid id %s',
    async (id) => {
      const missing = await get('/notes/99999/single').expect(404);
      expect((await get(`/notes/${id}/single`).expect(404)).body).toEqual(
        missing.body,
      );
      expect((await get(`/comments/${id}/note`).expect(404)).body).toEqual(
        missing.body,
      );
    },
  );
});
