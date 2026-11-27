import { ClaimService } from '../src/drep/claim.service';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import { DataSource } from 'typeorm';
import { bech32 } from 'bech32';
import * as Cardano from '@emurgo/cardano-serialization-lib-nodejs';
import { DrepController } from '../src/drep/drep.controller';
import { DrepService } from '../src/drep/drep.service';
import { GovernanceService } from '../src/governance/governance.service';
import { VoterService } from '../src/voter/voter.service';
import { MiscellaneousService } from '../src/miscellaneous/miscellaneous.service';
import { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { SessionStrategy } from '../src/auth/strategies/session.strategy';
import { Note } from '../src/entities/note.entity';
import { Drep } from '../src/entities/drep.entity';
import { Signature } from '../src/entities/signatures.entity';
import { Comment } from '../src/entities/comment.entity';
import { Reaction } from '../src/entities/reaction.entity';
import { DrepTimelineEvent } from '../src/entities/governance/drep-timeline-event.entity';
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
const jwt = new JwtService({ secret: 'timeline-local-test' });
const token = (stakeKey: string, extra = {}) =>
  jwt.sign({ stakeKey, sessionVersion: 1, ...extra });
const epochTime = (epoch: number) => new Date(epoch * 432000000 + 1000);
type Activity = {
  epochs: { items: { type: string; title?: string; content?: string }[] }[];
  nextCursor: string | null;
  prevCursor: string | null;
};
const items = (body: Activity) => body.epochs.flatMap((e) => e.items);
const titles = (body: Activity) =>
  items(body)
    .filter((i) => i.type === 'note')
    .map((i) => i.title)
    .sort();

// Only a disposable database; every run owns its schema and synthetic fixtures.
describe('Timeline notes HTTP contract', () => {
  let db: DataSource, app: INestApplication, server: Server;
  let lookup: jest.SpyInstance;
  const schema = `timeline_notes_${process.pid}`;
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
      entities: [Note, Drep, Signature, Comment, Reaction, DrepTimelineEvent],
    });
    await db.initialize();
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.synchronize();
    await db.query(
      `CREATE TABLE proposals (id text, tx_hash text, cert_index int, governance_type text, expiration_epoch int, ratified_epoch int, enacted_epoch int, dropped_epoch int, expired_epoch int)`,
    );
    await db.query(
      'CREATE TABLE proposal_metadata (proposal_id text, hash text, json_metadata jsonb)',
    );
    await db.query(
      'CREATE TABLE proposal_votes (id text, voter text, block_time timestamptz, proposal_id text, tx_hash text, vote text, voter_role text)',
    );
    await db.query(
      'CREATE TABLE dreps (drep_id text, metadata jsonb, voting_power_ada numeric, has_script boolean)',
    );
    await db.query(
      'CREATE TABLE drep_delegators (stake_address text, drep_id text, updated_at timestamptz)',
    );
    await db.query(
      'CREATE TABLE drep_epoch_stake (drep_id text, epoch_no int, amount_lovelace numeric, active boolean)',
    );
    await db.query(
      'INSERT INTO drep_delegators VALUES ($1,$2,now()),($3,$4,now())',
      [delegator, cip129, stranger, 'other'],
    );
    const profile = await db.getRepository(Drep).save({});
    const signature = await db.getRepository(Signature).save({
      drep: profile,
      stakeKey: owner,
      voterId: drep,
      drep_bech32: cip129,
    });
    await db.getRepository(Signature).save({
      drep: profile,
      stakeKey: stake(5),
      voterId: drep,
      drep_bech32: cip129,
    });
    for (const epoch of [1, 5, 9]) {
      for (const visibility of [
        'everyone',
        'delegators',
        'myself',
        'unknown',
      ]) {
        const note = await db.getRepository(Note).save({
          title: `${epoch}-${visibility}`,
          content: `body-${epoch}-${visibility}`,
          tag: ['test'],
          visibility,
          drep: profile,
          author: signature,
        });
        await db.query(
          'UPDATE note SET "updatedAt"=$1, "createdAt"=$1 WHERE id=$2',
          [epochTime(epoch), note.id],
        );
      }
      for (const eventType of ['registration', 'delegation'] as const) {
        await db.getRepository(DrepTimelineEvent).save({
          eventType,
          timestamp: epochTime(epoch),
          epoch,
          slot: '1',
          txHash: `${epoch}-${eventType}`,
          drepId: drep,
          stakeAddress: delegator,
          metadata: { total_stake: '1' },
        });
      }
      await db.query(
        'INSERT INTO proposal_votes VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [
          `vote-${epoch}`,
          drep,
          epochTime(epoch),
          'p1',
          `vote-${epoch}`,
          'yes',
          'drep',
        ],
      );
    }
    const otherProfile = await db.getRepository(Drep).save({});
    const otherSignature = await db
      .getRepository(Signature)
      .save({ drep: otherProfile, stakeKey: stranger, voterId: 'other' });
    await db.getRepository(Note).save({
      title: 'other-profile',
      content: 'other-body',
      visibility: 'everyone',
      drep: otherProfile,
      author: otherSignature,
      updatedAt: epochTime(9),
    });
    const voter = new VoterService(db, {} as BlockfrostService);
    lookup = jest.spyOn(voter, 'getAdaHolderCurrentDelegation');
    const governance = new GovernanceService(
      db,
      {
        get: (_key: string, fallback: string) =>
          _key === 'CARDANO_EPOCH_ANCHOR_MS' ? '0' : fallback,
      } as ConfigService,
      { getLatestBlock: async () => ({ epoch: 10 }) } as BlockfrostService,
    );
    // Exercise the real adapter without unrelated write-side dependencies.
    const adapter = Object.create(DrepService.prototype) as DrepService;
    Object.assign(adapter, { governanceService: governance });
    const module = await Test.createTestingModule({
      controllers: [DrepController],
      providers: [
        { provide: ClaimService, useValue: {} },
        SessionStrategy,
        {
          provide: ConfigService,
          useValue: { get: () => 'timeline-local-test' },
        },
        { provide: DrepService, useValue: adapter },
        { provide: VoterService, useValue: voter },
        { provide: MiscellaneousService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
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
    lookup.mockClear();
  });
  const get = (session?: string, query = {}) => {
    const req = request(server).get(`/dreps/${drep}/activity`).query(query);
    return session ? req.set('Authorization-1694', `Bearer ${session}`) : req;
  };
  it('keeps legacy query arguments compatible for anonymous readers', async () => {
    const baseline = await get().expect(200);
    expect(titles(baseline.body as Activity)).toEqual(['9-everyone']);
    for (const key of [owner, delegator])
      expect(
        (
          await get(undefined, { stakeKey: key, stakeKeyBech32: key }).expect(
            200,
          )
        ).body,
      ).toEqual(baseline.body);
    expect(lookup).not.toHaveBeenCalled();
    expect(baseline.headers['cache-control']).toBe('private, no-store');
  });
  it.each([
    [owner, ['9-delegators', '9-everyone', '9-myself']],
    [delegator, ['9-delegators', '9-everyone']],
    [stranger, ['9-everyone']],
  ])('uses the session for reader %s', async (key, expected) => {
    const response = await get(token(key), {
      stakeKey: owner,
      stakeKeyBech32: owner,
    }).expect(200);
    expect(titles(response.body as Activity)).toEqual(expected);
    expect(lookup).toHaveBeenCalledWith(key);
  });
  it.each([
    'broken',
    token(owner, { exp: 1 }),
    token(owner, { sessionVersion: 0 }),
  ])('supports anonymous reads with an unusable session', async (session) => {
    expect(titles((await get(session).expect(200)).body as Activity)).toEqual([
      '9-everyone',
    ]);
    expect(lookup).not.toHaveBeenCalled();
  });
  it('reads current delegation on each request', async () => {
    expect(
      titles((await get(token(delegator)).expect(200)).body as Activity),
    ).toHaveLength(2);
    await db.query('DELETE FROM drep_delegators WHERE stake_address=$1', [
      delegator,
    ]);
    try {
      expect(
        titles((await get(token(delegator)).expect(200)).body as Activity),
      ).toEqual(['9-everyone']);
    } finally {
      await db.query('INSERT INTO drep_delegators VALUES ($1,$2,now())', [
        delegator,
        cip129,
      ]);
    }
  });
  it('uses the anonymous reader on lookup failure', async () => {
    for (const key of [delegator, owner]) {
      lookup.mockRejectedValueOnce(new Error('lookup unavailable'));
      expect(
        titles((await get(token(key)).expect(200)).body as Activity),
      ).toEqual(['9-everyone']);
    }
  });
  it('keeps note selection and non-note activity stable on older and newer pages', async () => {
    for (const query of [
      {},
      { cursor: '6_older' },
      { cursor: '2_older' },
      { cursor: '3_newer', loadDirection: 'newer' },
      { cursor: '7_newer', loadDirection: 'newer' },
    ]) {
      const anonymous = (await get(undefined, query).expect(200))
        .body as Activity;
      const author = (await get(token(owner), query).expect(200))
        .body as Activity;
      expect(titles(anonymous)).toHaveLength(1);
      expect(titles(author)).toHaveLength(3);
      expect(JSON.stringify(anonymous)).not.toMatch(
        /delegators|myself|other-profile|other-body|unknown/,
      );
      const nonNotes = (body: Activity) =>
        items(body).filter((i) => i.type !== 'note');
      expect(
        nonNotes(anonymous)
          .map((i) => i.type)
          .sort(),
      ).toEqual(['delegation', 'registration', 'voting_activity']);
      expect(nonNotes(anonymous)).toEqual(nonNotes(author));
      expect(anonymous.nextCursor).toEqual(author.nextCursor);
      expect(anonymous.prevCursor).toEqual(author.prevCursor);
    }
  });
  it('retains note filters and the existing entry shape', async () => {
    const body = (
      await get(token(owner), { filterValues: ['note'] }).expect(200)
    ).body as Activity;
    expect(titles(body)).toHaveLength(3);
    expect(items(body).find((i) => i.title === '9-everyone')).toMatchObject({
      content: 'body-9-everyone',
      tag: 'test',
      type: 'note',
    });
    expect(
      titles(
        (
          await get(token(owner), { filterValues: ['registration'] }).expect(
            200,
          )
        ).body as Activity,
      ),
    ).toEqual([]);
  });
});
