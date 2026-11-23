import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { getDataSourceToken } from '@nestjs/typeorm';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { Server } from 'http';
import { bech32 } from 'bech32';
import { Drep as ChainDrep } from '../src/entities/governance/drep.entity';
import { DrepDelegator } from '../src/entities/governance/drep-delegator.entity';
import { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { NoteController } from '../src/note/note.controller';
import { NoteService } from '../src/note/note.service';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import { NoteRepository } from '../src/repository/voltaire/note.repository';
import { SignatureRepository } from '../src/repository/voltaire/signature.repository';
import { DRepRepository } from '../src/repository/voltaire/dRep.repository';
import { ReactionRepository } from '../src/repository/voltaire/reactions.repository';
import { CommentRepository } from '../src/repository/voltaire/comment.repository';
import { NotificationsService } from '../src/notifications/notifications.service';
import { VoterService } from '../src/voter/voter.service';
import { Note } from '../src/entities/note.entity';
import { Drep } from '../src/entities/drep.entity';
import { Signature } from '../src/entities/signatures.entity';
import { Reaction } from '../src/entities/reaction.entity';
import { Comment } from '../src/entities/comment.entity';

// Use only a disposable PostgreSQL instance, never application data.
describe('Note update HTTP contract', () => {
  let db: DataSource, app: INestApplication, server: Server;
  let profile: Drep, otherProfile: Drep;
  let owner: Signature, otherOwner: Signature, coOwner: Signature;
  let note: Note;
  let notes: NoteRepository;
  const schema = `note_update_${process.pid}`;
  const jwt = new JwtService({ secret: 'note-update-local-test' });
  let drepLookup: jest.SpyInstance;
  const hash = Buffer.alloc(28, 1);
  const currentDrep = bech32.encode(
    'drep',
    bech32.toWords(Buffer.concat([Buffer.from([0x22]), hash])),
  );
  const legacyDrep = bech32.encode('drep', bech32.toWords(hash));
  const otherDrep = bech32.encode(
    'drep',
    bech32.toWords(Buffer.concat([Buffer.from([0x22]), Buffer.alloc(28, 2)])),
  );
  const session = (signature: Signature, extra = {}) =>
    jwt.sign({ sub: signature.id, stakeKey: signature.stakeKey, ...extra });
  const post = (id: number | string, signature?: Signature) => {
    const req = request(server).post(`/notes/${id}/update`);
    return signature
      ? req.set('Authorization-1694', `Bearer ${session(signature)}`)
      : req;
  };
  const snapshot = () =>
    db.query<unknown[]>('SELECT row_to_json(n) FROM note n ORDER BY id');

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
      entities: [
        Note,
        Drep,
        Signature,
        Reaction,
        Comment,
        ChainDrep,
        DrepDelegator,
      ],
    });
    await db.initialize();
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.synchronize();
    profile = await db.getRepository(Drep).save({});
    otherProfile = await db.getRepository(Drep).save({});
    owner = await db.getRepository(Signature).save({
      stakeKey: 'owner',
      drep_bech32: currentDrep,
      voterId: legacyDrep,
      drep: profile,
    });
    coOwner = await db.getRepository(Signature).save({
      stakeKey: 'co-owner',
      drep: profile,
    });
    otherOwner = await db.getRepository(Signature).save({
      stakeKey: 'other-owner',
      drep_bech32: otherDrep,
      drep: otherProfile,
    });
    await db.getRepository(ChainDrep).save([
      { drepId: currentDrep, hex: hash.toString('hex') },
      { drepId: otherDrep, hex: Buffer.alloc(28, 2).toString('hex') },
    ]);
    const dreps = new DRepRepository(db, {} as BlockfrostService);
    drepLookup = jest.spyOn(dreps, 'getSingleDrepViaVoterID');
    notes = new NoteRepository(db);
    const module = await Test.createTestingModule({
      controllers: [NoteController],
      providers: [
        NoteService,
        JwtStrategy,
        { provide: getDataSourceToken(), useValue: db },
        {
          provide: ConfigService,
          useValue: new ConfigService({ JWT_SECRET: 'note-update-local-test' }),
        },
        { provide: NoteRepository, useValue: notes },
        { provide: SignatureRepository, useValue: {} },
        {
          provide: DRepRepository,
          useValue: dreps,
        },
        { provide: ReactionRepository, useValue: {} },
        { provide: CommentRepository, useValue: {} },
        { provide: NotificationsService, useValue: {} },
        { provide: VoterService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
    server = app.getHttpServer() as Server;
  });
  beforeEach(async () => {
    jest.clearAllMocks();
    note = await notes.save({
      title: `original-${Date.now()}`,
      content: 'private text',
      tag: ['original'],
      visibility: 'myself',
      drep: profile,
      author: otherOwner,
    });
  });
  afterEach(async () => {
    await db.query('TRUNCATE note CASCADE');
  });
  afterAll(async () => {
    await app?.close();
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA "${schema}" CASCADE`);
      await db.destroy();
    }
  });

  it('saves the unchanged editor payload without moving the note or author', async () => {
    const fields = {
      title: 'Updated',
      content: 'Updated text',
      tag: ['one', 'two'],
      visibility: 'everyone',
    };
    await post(note.id, owner)
      .send({
        ...fields,
        drep: currentDrep,
        stake_addr: owner.stakeKey,
      })
      .expect(201);
    const saved = await notes.findOne({
      where: { id: note.id },
      relations: { drep: true, author: true },
    });
    expect(saved).toMatchObject({
      ...fields,
      drep: { id: profile.id },
      author: { id: otherOwner.id },
    });
  });
  it.each([
    {},
    { visibility: 'everyone' },
    { drep: otherDrep },
    { drep: 'missing-drep' },
  ])(
    'keeps another profile owner indistinguishable from a missing note (%j)',
    async (body) => {
      const before = await snapshot();
      const missing = await post(999999, otherOwner).send(body).expect(404);
      const denied = await post(note.id, otherOwner).send(body).expect(404);
      expect(denied.body).toEqual(missing.body);
      expect(denied.body).not.toHaveProperty('title');
      expect(denied.body).not.toHaveProperty('content');
      expect(JSON.stringify(denied.body)).not.toContain(note.content);
      expect(await snapshot()).toEqual(before);
      expect(drepLookup).not.toHaveBeenCalled();
    },
  );
  it.each(['everyone', 'delegators', 'unknown'])(
    'does not turn read access to %s into edit access',
    async (visibility) => {
      await notes.update(note.id, { visibility });
      const before = await snapshot();
      await post(note.id, otherOwner)
        .send({ content: 'not saved', stake_addr: owner.stakeKey })
        .expect(404);
      expect(await snapshot()).toEqual(before);
    },
  );
  it('accepts the legacy DRep ID used by an existing wallet', async () => {
    await post(note.id, owner)
      .send({ drep: legacyDrep, content: 'legacy form' })
      .expect(201);
    expect((await notes.findById(note.id)).content).toBe('legacy form');
  });
  it('allows every current profile owner, not merely the original author', async () => {
    await post(note.id, coOwner).send({ content: 'co-owner edit' }).expect(201);
    expect((await notes.findById(note.id)).content).toBe('co-owner edit');
  });
  it('ignores all fields outside the editor allowlist', async () => {
    await post(note.id, owner)
      .send({
        content: 'safe edit',
        id: 99999,
        author: owner.id,
        createdAt: '2000-01-01',
        deletedAt: '2000-01-01',
        updatedAt: '2000-01-01',
        unknown: 'ignored',
        note_tag: ['ignored'],
        attachments: ['ignored'],
      })
      .expect(201);
    const saved = await notes.findOne({
      where: { id: note.id },
      relations: { author: true },
    });
    expect(saved).toMatchObject({
      id: note.id,
      content: 'safe edit',
      tag: ['original'],
      author: { id: otherOwner.id },
    });
    expect(saved.createdAt).toEqual(note.createdAt);
    expect(saved.deletedAt).toBeNull();
    expect(saved).not.toHaveProperty('unknown');
    expect(await notes.count()).toBe(1);
  });
  it.each([otherDrep, 'missing-drep'])(
    'refuses DRep %s before saving anything',
    async (drep) => {
      const before = await snapshot();
      await post(note.id, owner)
        .send({ drep, content: 'not saved' })
        .expect(404);
      expect(await snapshot()).toEqual(before);
    },
  );
  it('rechecks ownership after the session was issued', async () => {
    const token = session(coOwner);
    await db
      .getRepository(Signature)
      .update(coOwner.id, { drep: otherProfile });
    try {
      const before = await snapshot();
      await request(server)
        .post(`/notes/${note.id}/update`)
        .set('Authorization-1694', `Bearer ${token}`)
        .send({ content: 'not saved' })
        .expect(404);
      expect(await snapshot()).toEqual(before);
    } finally {
      await db.getRepository(Signature).update(coOwner.id, { drep: profile });
    }
  });
  it.each(['nope', '0', '-1', '1.5', '9007199254740993'])(
    'returns 404 for invalid id %s',
    async (id) => {
      const missing = await post(999999, owner).send({}).expect(404);
      expect((await post(id, owner).send({}).expect(404)).body).toEqual(
        missing.body,
      );
    },
  );
  it('rejects unsigned, invalid, expired and absent-signature sessions', async () => {
    const before = await snapshot();
    await post(note.id).send({ content: 'not saved' }).expect(401);
    for (const token of [
      'bad-token',
      session(owner, { exp: 1 }),
      session(owner, { sub: 99999 }),
    ]) {
      await request(server)
        .post(`/notes/${note.id}/update`)
        .set('Authorization-1694', `Bearer ${token}`)
        .send({ content: 'not saved' })
        .expect(401);
    }
    expect(await snapshot()).toEqual(before);
  });
});
