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
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Logger, Module, type INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Server } from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import Redis from 'ioredis';
import type { Queue } from 'bullmq';
import request from 'supertest';
import * as cbor from 'cbor';
import {
  Credential,
  PrivateKey,
  RewardAddress,
  ScriptHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { DonorNamesModule } from './donor-names.module';
import { AuthModule } from '../auth/auth.module';
import { DonorNamesService } from './donor-names.service';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import {
  SESSION_COOKIE,
  configureSessionSecurity,
} from '../auth/session-cookie';
import { Drep } from '../entities/drep.entity';
import { Signature } from '../entities/signatures.entity';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { AddTreasuryHistory1796218000000 } from '../migrations/1796218000000-AddTreasuryHistory';
import { DonationDonorNames1796420000000 } from '../migrations/1796420000000-DonationDonorNames';
import { EntityClaims1796422000000 } from '../migrations/1796422000000-EntityClaims';
import {
  readLiveDonorNames,
  replaceDonorName,
} from '../treasury/donation-donor-names.store';
import type { MyDonation } from './donor-names.contract';

@Module({})
class TestAuthModule {}

type Challenge = {
  challengeId: string;
  dataHex: string;
  message: string;
  replacements: MyDonation[];
};
const url = process.env.QUOTA_TEST_DB_URL;
const redisUrl = process.env.DONOR_NAMES_TEST_REDIS_URL;
const keys = [41, 42, 43].map((seed) =>
  PrivateKey.from_normal_bytes(Buffer.alloc(32, seed)),
);
const address = (key = keys[0], network = 0) =>
  RewardAddress.new(
    network,
    Credential.from_keyhash(key.to_public().hash()),
  ).to_address();
const stakes = keys.map((key) => address(key).to_bech32());
const refs = ['a', 'b', 'c', 'd', 'e'].map((c) => c.repeat(64));
const origin = 'https://preview.1694.io';
async function sign(
  challenge: Challenge,
  key = keys[0],
  dataHex = challenge.dataHex,
) {
  const headers = await cbor.encodeAsync(
    new Map<number | string, unknown>([
      [1, -8],
      ['address', Buffer.from(address(key).to_bytes())],
    ]),
  );
  const payload = Buffer.from(dataHex, 'hex');
  const signedBytes = await cbor.encodeAsync([
    'Signature1',
    headers,
    Buffer.alloc(0),
    payload,
  ]);
  return {
    challengeId: challenge.challengeId,
    signature: (
      await cbor.encodeAsync([
        headers,
        new Map([['hashed', false]]),
        payload,
        Buffer.from(key.sign(signedBytes).to_bytes()),
      ])
    ).toString('hex'),
    signatureKey: (
      await cbor.encodeAsync(
        new Map<number, unknown>([
          [1, 1],
          [3, -8],
          [-1, 6],
          [-2, Buffer.from(key.to_public().as_bytes())],
        ]),
      )
    ).toString('hex'),
  };
}

describe.skipIf(!url || !redisUrl)(
  'donor naming: HTTP, cookie guard, PostgreSQL and real Redis/CIP-8',
  () => {
    const schema = `donor_api_${randomUUID().replaceAll('-', '')}`;
    const domain = `${schema}.1694.io`;
    const prefix = `1694:signer:${createHash('sha256').update(`${domain}:0`).digest('hex').slice(0, 24)}`;
    const jwt = new JwtService({ secret: 'donor-test-only' });
    const cookies = stakes.map(
      (stakeKey, i) =>
        `${SESSION_COOKIE}=${jwt.sign({ sub: i + 1, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true, jti: randomUUID() }, { expiresIn: '1h' })}`,
    );
    let app: INestApplication,
      db: DataSource,
      admin: DataSource,
      redis: Redis,
      signer: CardanoSignerService;
    const http = () => request(app.getHttpServer() as Server);
    const logs = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const issue = async (
      donations = refs.slice(0, 1),
      source: { drepProfileId: number } | { entityId: string } = {
        drepProfileId: 1,
      },
      cookie = cookies[0],
    ) => {
      const r = await http()
        .post('/donor-names/challenge')
        .set('Origin', origin)
        .set('Cookie', cookie)
        .send({ source, donations })
        .expect(201);
      expect(r.headers['cache-control']).toBe('private, no-store');
      expect(r.body).not.toHaveProperty('sessionId');
      return r.body as Challenge;
    };
    const prove = (
      proof: Awaited<ReturnType<typeof sign>> & { method?: string },
      cookie = cookies[0],
    ) =>
      http()
        .post('/donor-names')
        .set('Origin', origin)
        .set('Cookie', cookie)
        .send(proof);
    const mine = async (cookie = cookies[0]) =>
      (await http().get('/donor-names/mine').set('Cookie', cookie).expect(200))
        .body as MyDonation[];
    beforeAll(async () => {
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA ${schema}`);
      db = await new DataSource({
        type: 'postgres',
        url,
        entities: [Drep, Signature],
        extra: {
          options: `-c search_path=${schema}`,
          application_name: schema,
          max: 8,
        },
      }).initialize();
      await db.query(`CREATE TABLE drep (id serial PRIMARY KEY,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
      CREATE TABLE signature (id serial PRIMARY KEY,"drepId" int REFERENCES drep(id),"voterId" text,drep_bech32 text,"stakeKey" text,signature text,"signatureKey" text,"lastSignedIn" timestamp,type text);
      CREATE TABLE dreps (drep_id text PRIMARY KEY,metadata jsonb);`);
      const r = db.createQueryRunner();
      await r.connect();
      try {
        await new FundingGroups1796175000000().up(r);
        await r.startTransaction();
        await new EntityRegistry1796400000000().up(r);
        await r.commitTransaction();
        await new AddTreasuryHistory1796218000000().up(r);
        await new DonationDonorNames1796420000000().up(r);
        await new EntityClaims1796422000000().up(r);
      } finally {
        await r.release();
      }
      redis = new Redis(redisUrl);
      // BullMQ's backend API exposes named Lua commands through runCommand.
      const client = Object.assign(redis, {
        runCommand: (name: string, args: string[]) =>
          (
            redis as unknown as Record<
              string,
              (...args: string[]) => Promise<unknown>
            >
          )[name](...args),
      });
      const config = new ConfigService({
        AUTH_NETWORK_ID: '0',
        CARDANO_NETWORK: 'preview',
        AUTH_LOGIN_DOMAIN: domain,
        JWT_SECRET: 'donor-test-only',
      });
      signer = new CardanoSignerService(
        {
          getBackend: () => ({ client: Promise.resolve(client) }),
        } as unknown as Queue,
        config,
      );
      const service = new DonorNamesService(db, config, signer, {} as never);
      const module = await Test.createTestingModule({
        imports: [DonorNamesModule],
        providers: [
          JwtStrategy,
          { provide: ConfigService, useValue: config },
          { provide: getDataSourceToken(), useValue: db },
          { provide: DonorNamesService, useValue: service },
        ],
      })
        .overrideModule(AuthModule)
        .useModule(TestAuthModule)
        .overrideProvider(DonorNamesService)
        .useValue(service)
        .compile();
      app = module.createNestApplication({ logger: false });
      configureSessionSecurity(app, origin);
      await app.init();
    }, 30000);
    beforeEach(async () => {
      const stored = await redis.keys(`${prefix}:*`);
      if (stored.length) await redis.del(...stored);
      logs.mockClear();
      await db.query(
        `TRUNCATE donation_donor_names,entity_claims,signature,drep,dreps,treasury_epochs CASCADE;
      INSERT INTO drep(id) VALUES(1),(2);
      INSERT INTO dreps VALUES('drep_fixture1','{"json_metadata":{"body":{"givenName":{"@value":"Ada"}}}}'),('drep_fixture2','{"json_metadata":{"body":{"givenName":"Grace"}}}');
      UPDATE entities SET approved_claim_count=0;`,
      );
      await db.query(
        `INSERT INTO signature(id,"drepId","voterId",drep_bech32,"stakeKey") VALUES(1,1,'drep_fixture1','drep_fixture1',$1),(2,2,'drep_fixture2','drep_fixture2',$2),(3,NULL,NULL,NULL,$3)`,
        stakes,
      );
      await db.query(
        `UPDATE entities SET approved_claim_count=1 WHERE id=(SELECT id FROM entities ORDER BY id LIMIT 1)`,
      );
      const [{ id: entity }] = await db.query<{ id: string }[]>(
        'SELECT id FROM entities ORDER BY id LIMIT 1',
      );
      await db.query(
        `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,decided_at)
      VALUES($1,$2,$3,'1694-test','Ada','Manager','test@example.invalid','https://example.invalid/proof',true,'approved',now(),now())`,
        [randomUUID(), entity, stakes[0]],
      );
      await db.query(`INSERT INTO treasury_epochs(network,epoch,treasury,reserves,fees,deposits_stake,deposits_drep,deposits_proposal,withdrawals_paid,withdrawals_unpaid,incomplete_reason,read_at)
      VALUES('preview',1,1,1,1,1,1,1,0,0,'missing_opening',now());`);
      for (const [i, reference] of refs.entries()) {
        const paying =
          i === 3
            ? [{ address: 'enterprise', stake_address: null }]
            : [
                { address: 'first', stake_address: stakes[0] },
                { address: 'first2', stake_address: stakes[0] },
                { address: 'other', stake_address: stakes[1] },
              ];
        await db.query(
          `INSERT INTO treasury_movements VALUES('preview',1,$1,$2,$3,$2,now(),$4)`,
          [
            i === 4 ? 'proposal_deposit' : 'donation',
            reference,
            '9007199254740993',
            i === 4 ? null : JSON.stringify(paying),
          ],
        );
      }
    });
    afterAll(async () => {
      logs.mockRestore();
      await app?.close();
      if (redis) {
        const stored = await redis.keys(`${prefix}:*`);
        if (stored.length) await redis.del(...stored);
        redis.disconnect();
      }
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        await admin.destroy();
      }
    });

    it('requires cookie sessions on every route, refuses CSRF and rejects forged or malformed inputs', async () => {
      for (const path of ['mine', 'names'])
        await http().get(`/donor-names/${path}`).expect(401);
      await http()
        .post('/donor-names/challenge')
        .set('Origin', origin)
        .send({})
        .expect(401);
      await http()
        .post('/donor-names')
        .set('Origin', origin)
        .send({})
        .expect(401);
      await http()
        .delete(`/donor-names/${refs[0]}`)
        .set('Origin', origin)
        .expect(401);
      await http()
        .post('/donor-names/challenge')
        .set('Cookie', cookies[0])
        .send({})
        .expect(403);
      await http()
        .post('/donor-names/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .send({
          source: { drepProfileId: 1 },
          donations: [refs[0]],
          stakeKey: stakes[1],
        })
        .expect(400);
      await http()
        .delete('/donor-names/not-a-hash')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .expect(400);
    });
    it('returns only held names, exact money, grouped other wallets, and empty mine for a nonpayer', async () => {
      const names = await http()
        .get('/donor-names/names')
        .set('Cookie', cookies[0])
        .expect(200);
      expect(names.body).toContainEqual({
        source: { drepProfileId: 1 },
        name: 'Ada',
        id: 'drep_fixture1',
        href: '/dreps/drep_fixture1',
      });
      const [{ slug }] = await db.query<{ slug: string }[]>(
        'SELECT slug FROM entities WHERE approved_claim_count>0',
      );
      expect(
        (
          names.body as { source: { entityId?: string }; href: string }[]
        ).filter((n) => n.source.entityId),
      ).toEqual([
        expect.objectContaining({
          href: `/cardano-treasury-funded-entities/${slug}`,
        }),
      ]);
      expect(JSON.stringify(names.body)).not.toContain('Grace');
      const rows = await mine();
      expect(rows).toHaveLength(3);
      expect(rows[0]).toMatchObject({
        amount: '9007199254740993',
        epoch: 1,
        state: 'no_name',
        name: null,
        provedAt: null,
        method: null,
        otherWallets: 1,
      });
      expect(await mine(cookies[2])).toEqual([]);
    });
    it('names three donations with one proof, replaces the live name, and holder removes it without a signature', async () => {
      const first = await issue(refs.slice(0, 3));
      const proof = await sign(first);
      await prove(proof).expect(201);
      expect(
        (await mine()).every(
          (r) =>
            r.state === 'named' &&
            r.name?.name === 'Ada' &&
            r.name.href === '/dreps/drep_fixture1',
        ),
      ).toBe(true);
      await prove(proof)
        .expect(401)
        .expect(({ body }: { body: { code: string } }) =>
          expect(body.code).toBe('challenge_used'),
        );
      const [{ entity_id: entityId }] = await db.query<{ entity_id: string }[]>(
        'SELECT entity_id FROM entity_claims',
      );
      const replacement = await issue([refs[0]], { entityId });
      expect(replacement.replacements).toHaveLength(1);
      await prove({
        ...(await sign(replacement)),
        method: 'signed_message_offline',
      }).expect(201);
      expect((await mine()).find((r) => r.reference === refs[0])).toMatchObject(
        {
          method: 'signed_message_offline',
        },
      );
      const live = await readLiveDonorNames(db, 'preview', refs[0]);
      expect(live).toHaveLength(1);
      expect(live[0]).toMatchObject({
        entityId,
        drepProfileId: null,
        method: 'signed_message_offline',
      });
      await http()
        .delete(`/donor-names/${refs[0]}`)
        .set('Origin', origin)
        .set('Cookie', cookies[1])
        .expect(404);
      expect(await readLiveDonorNames(db, 'preview', refs[0])).toHaveLength(1);
      await http()
        .delete(`/donor-names/${refs[0]}`)
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .expect(204);
      expect(await readLiveDonorNames(db, 'preview', refs[0])).toEqual([]);
      expect((await mine()).find((r) => r.reference === refs[0])).toMatchObject(
        { state: 'no_name', name: null, provedAt: null },
      );
      const log = JSON.stringify(logs.mock.calls);
      expect(log).toContain(first.challengeId);
      expect(log).toContain('donor_name_removed');
      expect(log).toContain('replacements');
      expect(log).not.toContain(proof.signature);
      expect(log).not.toContain(cookies[0]);
    });
    it('removes the live name even when an atomic replacement commits while removal waits', async () => {
      await prove(await sign(await issue())).expect(201);
      const writer = db.createQueryRunner();
      await writer.connect();
      await writer.startTransaction();
      let deletion: Promise<request.Response>;
      try {
        await replaceDonorName(writer.manager, {
          network: 'preview',
          reference: refs[0],
          stakeAddress: stakes[0],
          source: { drepProfileId: 1 },
          method: 'signed_message',
          provedAt: new Date(),
          challengeId: 'in-flight-proof',
        });
        deletion = http()
          .delete(`/donor-names/${refs[0]}`)
          .set('Origin', origin)
          .set('Cookie', cookies[0])
          .then((r) => r);
        let blocked = false;
        for (let i = 0; i < 100 && !blocked; i++) {
          const [{ count }] = await admin.query<{ count: number }[]>(
            `SELECT count(*)::int AS count FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'`,
            [schema],
          );
          blocked = count > 0;
          if (!blocked) await new Promise((resolve) => setTimeout(resolve, 10));
        }
        expect(blocked).toBe(true);
      } finally {
        await writer.commitTransaction();
        await writer.release();
      }
      expect((await deletion).status).toBe(204);
      expect(await readLiveDonorNames(db, 'preview', refs[0])).toEqual([]);
    });

    it('uses the entity-before-claim lock order of claim review', async () => {
      const [{ entity_id: entityId, id: claimId }] = await db.query<
        { entity_id: string; id: string }[]
      >('SELECT entity_id,id FROM entity_claims');
      const proof = await sign(await issue([refs[0]], { entityId }));
      const reviewer = db.createQueryRunner();
      await reviewer.connect();
      await reviewer.startTransaction();
      let naming: Promise<request.Response> | undefined;
      try {
        await reviewer.query('SELECT id FROM entities WHERE id=$1 FOR UPDATE', [
          entityId,
        ]);
        naming = prove(proof).then((r) => r);
        let blocked = false;
        for (let i = 0; i < 100 && !blocked; i++) {
          const [{ count }] = await admin.query<{ count: number }[]>(
            `SELECT count(*)::int AS count FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'`,
            [schema],
          );
          blocked = count > 0;
          if (!blocked) await new Promise((resolve) => setTimeout(resolve, 10));
        }
        expect(blocked).toBe(true);
        // EntityClaimsService.decide locks the claim after its entity, even when it rejects an already-decided claim.
        await reviewer.query("SET LOCAL lock_timeout='500ms'");
        await expect(
          reviewer.query(
            'SELECT id FROM entity_claims WHERE id=$1 FOR UPDATE',
            [claimId],
          ),
        ).resolves.toHaveLength(1);
      } finally {
        await reviewer.rollbackTransaction();
        await reviewer.release();
        if (naming !== undefined) expect((await naming).status).toBe(201);
      }
    });

    it('refuses another session with the same stake key, sign-in proofs, wrong keys and tampering; a valid proof survives those attempts', async () => {
      const challenge = await issue();
      const proof = await sign(challenge);
      const secondSession = `${SESSION_COOKIE}=${jwt.sign({ sub: 1, stakeKey: stakes[0], loginMethod: 'hot_wallet', browserWalletChallengeVerified: true, jti: randomUUID() }, { expiresIn: '1h' })}`;
      await prove(proof, secondSession)
        .expect(401)
        .expect(({ body }: { body: { code: string } }) =>
          expect(body.code).toBe('wrong_session'),
        );
      await prove(await sign(challenge, keys[1]))
        .expect(401)
        .expect(({ body }: { body: { code: string } }) =>
          expect(body.code).toBe('another_address_signed'),
        );
      for (const field of [
        'Name: Ada',
        `Donation: ${refs[0]}`,
        `Stake address: ${stakes[0]}`,
        'Nonce:',
        'Issued:',
        'Expires:',
      ]) {
        const altered = Buffer.from(
          challenge.message.replace(field, field + 'X'),
        ).toString('hex');
        await prove(await sign(challenge, keys[0], altered)).expect(401);
      }
      const login = await signer.createChallenge({ stakeAddress: stakes[0] });
      await prove(await sign({ ...challenge, ...login })).expect(401);
      await expect(
        signer.verifyAndConsume({ ...proof, stakeKey: stakes[0] }),
      ).rejects.toMatchObject({ response: { code: 'challenge_expired' } });
      await prove(proof).expect(201);
    });
    it('refuses ineligible donations, a name not held, enterprise-only payments, scripts and expiry', async () => {
      for (const ref of [refs[3], refs[4], 'f'.repeat(64)])
        await http()
          .post('/donor-names/challenge')
          .set('Origin', origin)
          .set('Cookie', cookies[0])
          .send({ source: { drepProfileId: 1 }, donations: [ref] })
          .expect(403)
          .expect(({ body }: { body: { code: string } }) =>
            expect(body.code).toBe('wallet_did_not_pay'),
          );
      await http()
        .post('/donor-names/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .send({ source: { drepProfileId: 2 }, donations: [refs[0]] })
        .expect(403)
        .expect(({ body }: { body: { code: string } }) =>
          expect(body.code).toBe('name_not_allowed'),
        );
      const script = RewardAddress.new(
        0,
        Credential.from_scripthash(ScriptHash.from_bytes(Buffer.alloc(28, 1))),
      )
        .to_address()
        .to_bech32();
      await expect(
        signer.createBoundChallenge({
          purpose: 'donor_name',
          sessionId: 's',
          stakeAddress: script,
          context: {},
          message: () => '',
        }),
      ).rejects.toMatchObject({ response: { code: 'script_address' } });
      const challenge = await issue();
      await redis.del(
        `${prefix}:proof:donor_name:challenge:${challenge.challengeId}`,
      );
      await prove(await sign(challenge))
        .expect(401)
        .expect(({ body }: { body: { code: string } }) =>
          expect(body.code).toBe('challenge_expired'),
        );
    });
    it('rechecks every payer and source before consuming; a batch never partially names', async () => {
      const c = await issue(refs.slice(0, 3));
      await db.query(
        'UPDATE treasury_movements SET paying_addresses=$1 WHERE reference=$2',
        [
          JSON.stringify([{ address: 'other', stake_address: stakes[1] }]),
          refs[2],
        ],
      );
      await prove(await sign(c)).expect(403);
      expect(await db.query('SELECT id FROM donation_donor_names')).toEqual([]);
      const [{ entity_id: entityId }] = await db.query<{ entity_id: string }[]>(
        'SELECT entity_id FROM entity_claims',
      );
      const entityChallenge = await issue([refs[0]], { entityId });
      await db.query(
        "UPDATE entity_claims SET state='declined',reason='ended' WHERE entity_id=$1",
        [entityId],
      );
      await prove(await sign(entityChallenge))
        .expect(403)
        .expect(({ body }: { body: { code: string } }) =>
          expect(body.code).toBe('name_not_allowed'),
        );
      const owned = await issue();
      await db.query('UPDATE signature SET "voterId"=NULL WHERE id=1');
      await prove(await sign(owned))
        .expect(403)
        .expect(({ body }: { body: { code: string } }) =>
          expect(body.code).toBe('name_not_allowed'),
        );
      expect(await db.query('SELECT id FROM donation_donor_names')).toEqual([]);
    });
    it('rolls back earlier writes if the final donation insert fails', async () => {
      const challenge = await issue(refs.slice(0, 3));
      await db.query(`CREATE FUNCTION refuse_last() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.reference='${refs[2]}' THEN RAISE EXCEPTION 'fixture failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER refuse_last BEFORE INSERT ON donation_donor_names FOR EACH ROW EXECUTE FUNCTION refuse_last();`);
      try {
        await prove(await sign(challenge)).expect(500);
        expect(await db.query('SELECT id FROM donation_donor_names')).toEqual(
          [],
        );
      } finally {
        await db.query(
          'DROP TRIGGER refuse_last ON donation_donor_names; DROP FUNCTION refuse_last()',
        );
      }
    });
    it('also charges refused well-formed challenges to the session quota', async () => {
      for (let i = 0; i < 5; i++)
        await http()
          .post('/donor-names/challenge')
          .set('Origin', origin)
          .set('Cookie', cookies[0])
          .send({ source: { drepProfileId: 2 }, donations: [refs[0]] })
          .expect(403);
      await http()
        .post('/donor-names/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .send({ source: { drepProfileId: 1 }, donations: [refs[0]] })
        .expect(429);
    });

    it('retains old names as last confirmed, and limits challenges per session using real Lua', async () => {
      await db.query(
        `INSERT INTO donation_donor_names(network,epoch,reference,stake_address,drep_profile_id,method,proved_at,challenge_id) VALUES('preview',1,$1,$2,1,'signed_message','2024-01-01','old-proof')`,
        [refs[0], stakes[0]],
      );
      expect((await mine()).find((r) => r.reference === refs[0])).toMatchObject(
        {
          state: 'last_confirmed',
          name: { name: 'Ada' },
          provedAt: '2024-01-01T00:00:00.000Z',
        },
      );
      for (let i = 0; i < 5; i++) await issue();
      await http()
        .post('/donor-names/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .send({ source: { drepProfileId: 1 }, donations: [refs[0]] })
        .expect(429);
    });
  },
);
