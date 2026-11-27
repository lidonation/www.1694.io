import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import * as request from 'supertest';
import * as Cardano from '@emurgo/cardano-serialization-lib-nodejs';
import * as blake from 'blakejs';
import { bech32 } from 'bech32';
import { ClaimService } from '../src/drep/claim.service';
import { ClaimProof } from '../src/drep/claim.contract';
import { DrepController } from '../src/drep/drep.controller';
import { DrepService } from '../src/drep/drep.service';
import { VoterService } from '../src/voter/voter.service';
import { MiscellaneousService } from '../src/miscellaneous/miscellaneous.service';
import { JwtAuthGuard } from '../src/auth/guards/jwt.guard';
import { Drep } from '../src/entities/drep.entity';
import { Signature } from '../src/entities/signatures.entity';
import { ClaimChallenge1795710000000 } from '../src/migrations/1795710000000-ClaimChallenge';

const key = Cardano.PrivateKey.from_normal_bytes(Buffer.alloc(32, 11));
const drepId = bech32.encode(
  'drep',
  bech32.toWords(key.to_public().hash().to_bytes()),
);
const owner = 'stake_test_claimant';
const schema = `claim_test_${process.pid}`;
function sign(challenge: {
  challengeId: string;
  auxiliaryData: string;
}): ClaimProof {
  const body = Cardano.TransactionBody.new_tx_body(
    Cardano.TransactionInputs.new(),
    Cardano.TransactionOutputs.new(),
    Cardano.BigNum.from_str('0'),
  );
  body.set_ttl(Cardano.BigNum.from_str('1'));
  body.set_auxiliary_data_hash(
    Cardano.hash_auxiliary_data(
      Cardano.AuxiliaryData.from_hex(challenge.auxiliaryData),
    ),
  );
  return {
    challengeId: challenge.challengeId,
    kind: 'transaction',
    body: body.to_hex(),
    key: key.to_public().to_hex(),
    signature: key.sign(blake.blake2b(body.to_bytes(), undefined, 32)).to_hex(),
  };
}
describe('Claim save HTTP and PostgreSQL', () => {
  let app: INestApplication;
  let db: DataSource;
  let service: ClaimService;
  beforeAll(async () => {
    if (!process.env.CLAIM_TEST_DB_URL)
      throw new Error(
        'Set CLAIM_TEST_DB_URL to a disposable PostgreSQL database',
      );
    db = await new DataSource({
      type: 'postgres',
      url: process.env.CLAIM_TEST_DB_URL,
      schema,
      extra: { options: `-c search_path=${schema}` },
      entities: [Drep, Signature],
      synchronize: false,
    }).initialize();
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.synchronize();
    const runner = db.createQueryRunner();
    await new ClaimChallenge1795710000000().up(runner);
    await runner.release();
    service = new ClaimService(db);
    const registerDrep = DrepService.prototype.registerDrep.bind({
      claimService: service,
    });
    const module = await Test.createTestingModule({
      controllers: [DrepController],
      providers: [
        { provide: ClaimService, useValue: service },
        { provide: DrepService, useValue: { registerDrep } },
        { provide: VoterService, useValue: {} },
        { provide: MiscellaneousService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context) => {
          const req = context.switchToHttp().getRequest();
          req.user = { stakeKey: req.headers['test-owner'] || owner };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(async () => {
    await db.query(
      'TRUNCATE signature, drep, claim_challenge RESTART IDENTITY CASCADE',
    );
  });
  afterAll(async () => {
    if (app) await app.close();
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA "${schema}" CASCADE`);
      await db.destroy();
    }
  });
  const save = (proof?: ClaimProof, stake = owner) =>
    request(app.getHttpServer())
      .post('/dreps/new')
      .set('test-owner', stake)
      .send({
        stake_addr: stake,
        drep_bech32: drepId,
        signatures: [
          {
            key: key.to_public().to_hex(),
            signature: '00'.repeat(64),
            type: 'drep',
          },
        ],
        claimProof: proof,
      });
  const empty = async () => {
    expect(await db.getRepository(Drep).count()).toBe(0);
    expect(await db.getRepository(Signature).count()).toBe(0);
  };
  it('requires proof on direct creation and stores nothing', async () => {
    await save().expect(400);
    await empty();
  });
  it('issues a challenge over HTTP and saves only the verified signature', async () => {
    const challenge = await request(app.getHttpServer())
      .post('/dreps/claim-challenge')
      .send({ drepId })
      .expect(201);
    expect(challenge.headers['cache-control']).toBe('private, no-store');
    const proof = sign(challenge.body);
    await service.verify(owner, drepId, proof);
    await save(proof).expect(201);
    expect(await db.getRepository(Signature).find()).toEqual([
      expect.objectContaining({
        stakeKey: owner,
        signature: proof.signature,
        signatureKey: proof.key,
        voterId: drepId,
        drep_bech32: drepId,
      }),
    ]);
    await save(proof).expect(400);
    expect(await db.getRepository(Drep).count()).toBe(1);
  });
  it.each([
    'random',
    'malformed challenge',
    'other session',
    'expired',
    'other DRep',
    'replaced',
  ])('rejects %s with no writes', async (variant) => {
    const challenge = await service.issue(owner, drepId);
    const proof = sign(challenge);
    let stake = owner;
    if (variant === 'random') proof.signature = '00'.repeat(64);
    if (variant === 'malformed challenge') proof.challengeId = '-'.repeat(36);
    if (variant === 'other session') stake = 'stake_other';
    if (variant === 'expired')
      await db.query(
        "UPDATE claim_challenge SET expires_at = clock_timestamp() - interval '1 second'",
      );
    if (variant === 'other DRep')
      await db.query("UPDATE claim_challenge SET drep_id = 'different'");
    if (variant === 'replaced') await service.issue(owner, drepId);
    await save(proof, stake).expect(400);
    await empty();
  });
  it('sweeps expired challenges from other claimants when issuing', async () => {
    await service.issue('stake_stale', drepId);
    await db.query(
      "UPDATE claim_challenge SET expires_at = clock_timestamp() - interval '1 second'",
    );
    await service.issue(owner, drepId);
    expect(await db.query('SELECT stake_key FROM claim_challenge')).toEqual([
      { stake_key: owner },
    ]);
  });
  it('allows exactly one concurrent save across service instances', async () => {
    const proof = sign(await service.issue(owner, drepId));
    const results = await Promise.allSettled([
      service.save(owner, {
        drep_bech32: drepId,
        claimProof: proof,
        signatures: [],
      }),
      new ClaimService(db).save(owner, {
        drep_bech32: drepId,
        claimProof: proof,
        signatures: [],
      }),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(await db.getRepository(Drep).count()).toBe(1);
    expect(await db.getRepository(Signature).count()).toBe(1);
  });
  it('rolls back claim and consumption if a write fails', async () => {
    const proof = sign(await service.issue(owner, drepId));
    await db.query(
      `CREATE FUNCTION reject_claim_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'local test failure'; END $$`,
    );
    await db.query(
      'CREATE TRIGGER reject_claim_test BEFORE INSERT ON signature FOR EACH ROW EXECUTE FUNCTION reject_claim_test()',
    );
    try {
      await save(proof).expect(500);
      await empty();
    } finally {
      await db.query('DROP TRIGGER reject_claim_test ON signature');
      await db.query('DROP FUNCTION reject_claim_test()');
    }
    await save(proof).expect(201);
  });
});
