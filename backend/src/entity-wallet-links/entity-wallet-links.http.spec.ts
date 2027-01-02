import { EntityWorkRequests1798610400000 } from '../migrations/1798610400000-EntityWorkRequests';
import { EntityAwardsModule } from '../entity-registry/entity-awards.module';
import { fakeEntityAwardsModule } from '../../test/entity-awards.fake';
import { ENTITY_RECORD_SQL } from '../entity-registry/entity-profile.sql';
import { publicEntityChanges } from '../entity-registry/entity-profile.contract';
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
import {
  HttpException,
  Logger,
  Module,
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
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
import { AuthModule } from '../auth/auth.module';
import { CardanoSignerService } from '../auth/cardano-signer.service';
import { EntityReviewerPolicy } from '../auth/entity-reviewer.policy';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import {
  SESSION_COOKIE,
  configureSessionSecurity,
} from '../auth/session-cookie';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { Drep } from '../entities/drep.entity';
import { Signature } from '../entities/signatures.entity';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityProfileProvenance1796412000000 } from '../migrations/1796412000000-EntityProfileProvenance';
import { EntityReviewAudit1796421000000 } from '../migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../migrations/1796422000000-EntityClaims';
import { EntityRecordTemplates1796424200000 } from '../migrations/1796424200000-EntityRecordTemplates';
import { EntityWalletLinks1796424000000 } from '../migrations/1796424000000-EntityWalletLinks';
import { EntityDisputes1796422000000 } from '../migrations/1796422000000-EntityDisputes';
import { EntityMessages1796424300000 } from '../migrations/1796424300000-EntityMessages';
import { EntityClaimEnded1796424600000 } from '../migrations/1796424600000-EntityClaimEnded';
import { EntityActionTies1796424700000 } from '../migrations/1796424700000-EntityActionTies';
import { EntityDetails1796423000000 } from '../migrations/1796423000000-EntityDetails';
import { EntityReviewQueues1796424400000 } from '../migrations/1796424400000-EntityReviewQueues';
import { EntityWalletLinkTransactions1796424500000 } from '../migrations/1796424500000-EntityWalletLinkTransactions';
import { ReviewQueuesService } from '../entity-review/review-queues.service';
import { canonicalActionId } from '../proposals/proposal-votes.service';
import {
  CHAIN_CACHE,
  GatewayActions,
  type GatewayAction,
} from '../governance/gateway-actions';
import { readPublicLinks } from './entity-wallet-links.public';
import type {
  ManagedWalletLink,
  PlutusReviewItem,
  WalletLinkActionOption,
  WalletLinkChallenge,
  WalletLinkTransactionChallenge,
  WalletLinkTransactionCost,
} from './entity-wallet-links.contract';
import { EntityWalletLinksModule } from './entity-wallet-links.module';
import { WalletLinkChain } from './wallet-link-chain';

@Module({})
class TestAuthModule {}
@Module({})
class TestBlockfrostModule {}

const url = process.env.QUOTA_TEST_DB_URL;
const redisUrl = process.env.DONOR_NAMES_TEST_REDIS_URL;
// 0-2 sign in; 3 holds the return address; 4 is a stranger's key.
const keys = [51, 52, 53, 54, 55].map((seed) =>
  PrivateKey.from_normal_bytes(Buffer.alloc(32, seed)),
);
const address = (key = keys[3]) =>
  RewardAddress.new(
    0,
    Credential.from_keyhash(key.to_public().hash()),
  ).to_address();
const stakes = keys.map((key) => address(key).to_bech32());
const returnAddress = stakes[3];
const scriptHash = 'ab'.repeat(28);
const scriptAddress = RewardAddress.new(
  0,
  Credential.from_scripthash(ScriptHash.from_hex(scriptHash)),
)
  .to_address()
  .to_bech32();
const unseenScriptAddress = RewardAddress.new(
  0,
  Credential.from_scripthash(ScriptHash.from_hex('cd'.repeat(28))),
)
  .to_address()
  .to_bech32();
const keyAction = `${'a'.repeat(64)}#0`;
const scriptAction = `${'b'.repeat(64)}#1`;
const unseenAction = `${'c'.repeat(64)}#0`;
const otherAction = `${'d'.repeat(64)}#0`;
const untiedAction = `${'e'.repeat(64)}#0`;
const origin = 'https://preview.1694.io';

type Proof = {
  challengeId: string;
  action: string;
  signature: string;
  signatureKey: string;
  method?: string;
};
async function sign(
  challenge: Pick<WalletLinkChallenge, 'challengeId' | 'dataHex'>,
  key = keys[3],
  dataHex = challenge.dataHex,
  action = keyAction,
): Promise<Proof> {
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
    action,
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
  'entity wallet links: HTTP, cookie guard, PostgreSQL and real Redis/CIP-8',
  () => {
    const schema = `wallet_links_${randomUUID().replaceAll('-', '')}`;
    const domain = `${schema}.1694.io`;
    const prefix = `1694:signer:${createHash('sha256').update(`${domain}:0`).digest('hex').slice(0, 24)}`;
    const jwt = new JwtService({ secret: 'wallet-link-test-only' });
    const cookieFor = (stakeKey: string, sub = 1) =>
      `${SESSION_COOKIE}=${jwt.sign({ sub, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true, jti: randomUUID() }, { expiresIn: '1h' })}`;
    const cookies = stakes.slice(0, 3).map((s, i) => cookieFor(s, i + 1));
    let app: INestApplication,
      db: DataSource,
      admin: DataSource,
      redis: Redis,
      signer: CardanoSignerService,
      config: ConfigService;
    const chain = {
      getScript: vi.fn((hash: string) =>
        hash === scriptHash
          ? Promise.resolve({ type: 'timelock' })
          : Promise.reject(new HttpException('Cardano record not found', 404)),
      ),
      getStakeAddressInfo: vi.fn(() =>
        Promise.resolve({ active: true, withdrawable_amount: '0' }),
      ),
    };
    let onChain: GatewayAction[] = [];
    let gatewayDown = false;
    const down = () =>
      Promise.reject(
        new ServiceUnavailableException(
          'Governance actions are unavailable (test).',
        ),
      );
    const gateway = {
      returnAddressCount: vi.fn((address: string) =>
        gatewayDown
          ? down()
          : Promise.resolve(
              onChain.filter((a) => a.return_address === address).length,
            ),
      ),
      listActions: vi.fn(() =>
        gatewayDown
          ? down()
          : Promise.resolve({
              actions: onChain,
              updatedAt: '2026-12-02T00:00:00Z',
              epoch: 600,
            }),
      ),
      byIds: vi.fn((refs: readonly string[]) =>
        gatewayDown
          ? down()
          : Promise.resolve(
              new Map(
                onChain
                  .map((a) => [`${a.tx_hash}#${a.cert_index}`, a] as const)
                  .filter(([ref]) => refs.includes(ref)),
              ),
            ),
      ),
      findWithPoint: vi.fn(() =>
        gatewayDown ? down() : Promise.resolve(null),
      ),
      anchor: vi.fn((a: GatewayAction) =>
        Promise.resolve({
          state: 'match' as const,
          document: { body: { title: `Action ${a.tx_hash[0]}` } },
        }),
      ),
    };
    const gatewayActions = gateway as unknown as GatewayActions;
    const http = () => request(app.getHttpServer() as Server);
    const logs = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const issue = async (
      action = keyAction,
      cookie = cookies[0],
      slug = 'kijani',
    ) => {
      const r = await http()
        .post(`/entities/${slug}/wallet-links/challenge`)
        .set('Origin', origin)
        .set('Cookie', cookie)
        .send({ action })
        .expect(201);
      expect(r.headers['cache-control']).toBe('private, no-store');
      expect(r.body).not.toHaveProperty('sessionId');
      expect(r.body).not.toHaveProperty('context');
      return r.body as WalletLinkChallenge;
    };
    const prove = (proof: Proof, cookie = cookies[0], slug = 'kijani') =>
      http()
        .post(`/entities/${slug}/wallet-links`)
        .set('Origin', origin)
        .set('Cookie', cookie)
        .send(proof);
    const managed = async (cookie = cookies[0]) =>
      (
        await http()
          .get('/entities/kijani/wallet-links')
          .set('Cookie', cookie)
          .expect(200)
      ).body as ManagedWalletLink[];
    const status = async () =>
      (
        await db.query<{ status: string; count: number }[]>(
          `SELECT status,active_wallet_link_count AS count FROM entities WHERE id='ent_kijani'`,
        )
      )[0];
    const records = () =>
      db.query<{ change: string; author: string; reason: string | null }[]>(
        `SELECT change,author,reason FROM entity_records WHERE entity_id='ent_kijani' ORDER BY id`,
      );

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
      const r = db.createQueryRunner();
      await r.connect();
      try {
        await r.query(`CREATE TABLE drep (id serial PRIMARY KEY,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
          CREATE TABLE signature (id serial PRIMARY KEY,"drepId" int REFERENCES drep(id),"voterId" text,drep_bech32 text,"stakeKey" text,signature text,"signatureKey" text,"lastSignedIn" timestamp,type text);`);
        await r.query(
          `INSERT INTO signature(id,"stakeKey") VALUES(1,$1),(2,$2),(3,$3)`,
          stakes.slice(0, 3),
        );
        await new FundingGroups1796175000000().up(r);
        await r.startTransaction();
        await new EntityRegistry1796400000000().up(r);
        await new EntityMerges1796425500000().up(r);
        await r.commitTransaction();
        await new EntityProfileProvenance1796412000000().up(r);
        await new EntityReviewAudit1796421000000().up(r);
        await new EntityClaims1796422000000().up(r);
        await new EntityWalletLinks1796424000000().up(r);
        await new EntityRecordTemplates1796424200000().up(r);
        await new EntityDisputes1796422000000().up(r);
        await new EntityDetails1796423000000().up(r);
        await new EntityMessages1796424300000().up(r);
        await new EntityReviewQueues1796424400000().up(r);
        await new EntityWalletLinkTransactions1796424500000().up(r);
        await new EntityClaimEnded1796424600000().up(r);
        await new EntityActionTies1796424700000().up(r);
        await new EntityWorkRequests1798610400000().up(r);
      } finally {
        await r.release();
      }
      redis = new Redis(redisUrl);
      const client = Object.assign(redis, {
        runCommand: (name: string, args: string[]) =>
          (
            redis as unknown as Record<
              string,
              (...args: string[]) => Promise<unknown>
            >
          )[name](...args),
      });
      config = new ConfigService({
        AUTH_NETWORK_ID: '0',
        CARDANO_NETWORK: 'preview',
        AUTH_LOGIN_DOMAIN: domain,
        JWT_SECRET: 'wallet-link-test-only',
      });
      signer = new CardanoSignerService(
        {
          getBackend: () => ({ client: Promise.resolve(client) }),
        } as unknown as Queue,
        config,
      );
      const module = await Test.createTestingModule({
        imports: [EntityWalletLinksModule],
        providers: [
          JwtStrategy,
          { provide: ConfigService, useValue: config },
          { provide: getDataSourceToken(), useValue: db },
        ],
      })
        .overrideModule(EntityAwardsModule)
        .useModule(fakeEntityAwardsModule())
        .overrideModule(AuthModule)
        .useModule(TestAuthModule)
        .overrideModule(BlockfrostModule)
        .useModule(TestBlockfrostModule)
        .useMocker((token) =>
          token === CardanoSignerService
            ? signer
            : token === BlockfrostService
              ? chain
              : token === getDataSourceToken()
                ? db
                : token === ConfigService
                  ? config
                  : undefined,
        )
        .overrideProvider(GatewayActions)
        .useValue(gateway)
        .overrideProvider(CHAIN_CACHE)
        .useValue({})
        .overrideProvider(EntityReviewerPolicy)
        .useValue(
          new EntityReviewerPolicy(config, {
            mainnet: [],
            preview: [stakes[2]],
            preprod: [],
          }),
        )
        .compile();
      app = module.createNestApplication({ logger: false });
      configureSessionSecurity(app, origin);
      await app.init();
    }, 30000);

    beforeEach(async () => {
      const stored = await redis.keys(`${prefix}:*`);
      if (stored.length) await redis.del(...stored);
      logs.mockClear();
      await db.query(`TRUNCATE entity_wallet_links,entity_wallet_link_attempts,entity_claims,entity_messages CASCADE;
        DELETE FROM entity_governance_actions WHERE entity_id IN ('ent_kijani','ent_other');
        INSERT INTO entities(id,slug,kind) VALUES('ent_kijani','kijani','organisation'),('ent_other','other','organisation') ON CONFLICT DO NOTHING;
        INSERT INTO entity_slugs VALUES('kijani','ent_kijani'),('other','ent_other'),('old-kijani','ent_kijani') ON CONFLICT DO NOTHING;
        INSERT INTO entity_details VALUES('ent_kijani','name','"Kijani Labs"','public_record','2026-12-01','fixture'),('ent_other','name','"Other"','public_record','2026-12-01','fixture') ON CONFLICT DO NOTHING;
        UPDATE entities SET approved_claim_count=0,active_wallet_link_count=0 WHERE id IN ('ent_kijani','ent_other');`);
      const actions = [
        [keyAction, returnAddress, 'ent_kijani'],
        [scriptAction, scriptAddress, 'ent_kijani'],
        [unseenAction, unseenScriptAddress, 'ent_kijani'],
        [otherAction, returnAddress, 'ent_other'],
        [untiedAction, returnAddress, null],
      ] as const;
      gatewayDown = false;
      onChain = actions.map(([ref, stake]) => {
        const [hash, index] = ref.split('#');
        return {
          id: `gov_action_${hash[0]}`,
          tx_hash: hash,
          cert_index: Number(index),
          governance_type: 'info_action',
          status: null,
          deposit: '100000000000',
          return_address: stake,
          submitted_epoch: 590,
          submitted_at: '2026-11-02T00:00:00Z',
          expiration: 596,
          ratified_epoch: null,
          enacted_epoch: null,
          dropped_epoch: null,
          expired_epoch: null,
          anchor_url: null,
          anchor_hash: null,
        };
      });
      for (const [ref, , entity] of actions) {
        if (entity)
          await db.query(
            `INSERT INTO entity_governance_actions VALUES($1,'preview',$2,'public_record','2026-12-02','fixture')`,
            [entity, ref],
          );
      }
      for (const [i, entity] of [
        [0, 'ent_kijani'],
        [1, 'ent_other'],
        [0, 'ent_other'],
      ] as const) {
        await db.query(
          `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,decided_at)
          VALUES($1,$2,$3,$4,'Ada','Manager','test@example.invalid','https://example.invalid/proof',true,'approved',now(),now())`,
          [randomUUID(), entity, stakes[i], `1694-test-${randomUUID()}`],
        );
        await db.query(
          'UPDATE entities SET approved_claim_count=approved_claim_count+1 WHERE id=$1',
          [entity],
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

    it('needs a session on every route, refuses CSRF and forged input, and hides the routes from non-managers', async () => {
      await http().get('/entities/kijani/wallet-links').expect(401);
      await http().get('/entities/kijani/wallet-links/actions').expect(401);
      await http()
        .post('/entities/kijani/wallet-links/challenge')
        .set('Origin', origin)
        .send({ action: keyAction })
        .expect(401);
      await http()
        .post('/entities/kijani/wallet-links/challenge')
        .set('Cookie', cookies[0])
        .send({ action: keyAction })
        .expect(403);
      await http()
        .post('/entities/kijani/wallet-links/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .send({ action: keyAction, stakeAddress: stakes[4] })
        .expect(400);
      await http()
        .post('/entities/kijani/wallet-links/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .send({ action: `${'a'.repeat(64)}#256` })
        .expect(400);
      // Account 2 signed in, no approved claim on Kijani: the same 404 as an unknown slug.
      for (const path of ['', '/actions'])
        await http()
          .get(`/entities/kijani/wallet-links${path}`)
          .set('Cookie', cookies[2])
          .expect(404);
      await http()
        .get('/entities/nobody/wallet-links')
        .set('Cookie', cookies[0])
        .expect(404);
    });

    it('closes Linked wallets to a manager the moment their claim ends, and keeps their links in force', async () => {
      await http()
        .get('/entities/kijani/wallet-links')
        .set('Cookie', cookies[0])
        .expect(200);
      await db.query(
        `UPDATE entity_claims SET state='ended',ended_at=now(),ended_by='Lido Nation',end_reason='Left.' WHERE entity_id='ent_kijani' AND stake_key=$1`,
        [stakes[0]],
      );
      for (const path of ['', '/actions'])
        await http()
          .get(`/entities/kijani/wallet-links${path}`)
          .set('Cookie', cookies[0])
          .expect(404);
      await http()
        .post('/entities/kijani/wallet-links/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .send({ action: keyAction })
        .expect(404);
      await http()
        .get('/entities/other/wallet-links')
        .set('Cookie', cookies[0])
        .expect(200);
    });

    it('answers 503 when the gateway cannot say where a tied action returns its deposit, and issues nothing', async () => {
      gatewayDown = true;
      await http()
        .get('/entities/kijani/wallet-links/actions')
        .set('Cookie', cookies[0])
        .expect(503);
      await http()
        .post('/entities/kijani/wallet-links/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .send({ action: keyAction })
        .expect(503);
      expect(
        await db.query('SELECT 1 FROM entity_wallet_link_attempts'),
      ).toEqual([]);
    });

    it('does not offer a tied action the ledger does not have', async () => {
      onChain = onChain.filter(
        (a) => `${a.tx_hash}#${a.cert_index}` !== scriptAction,
      );
      const r = await http()
        .get('/entities/kijani/wallet-links/actions')
        .set('Cookie', cookies[0])
        .expect(200);
      expect(
        (r.body as WalletLinkActionOption[]).map((o) => o.action.ref).sort(),
      ).toEqual([keyAction, unseenAction].sort());
    });

    it('still lists links while the gateway is down, with the title and shared count unavailable', async () => {
      await prove(await sign(await issue())).expect(201);
      gatewayDown = true;
      const logs = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => {});
      expect(await managed()).toMatchObject([
        { state: 'linked', action: { ref: keyAction, title: null } },
      ]);
      expect(
        await readPublicLinks(db, 'ent_kijani', 'preview', gatewayActions),
      ).toMatchObject([
        {
          state: 'linked',
          action: { ref: keyAction, title: null },
          sharedWithActions: null,
        },
      ]);
      expect(logs).toHaveBeenCalledWith(
        expect.stringContaining('Action titles unavailable'),
      );
      logs.mockRestore();
    });

    it('offers only tied actions, with the address kind, the one route, the reward account and the shared count', async () => {
      const r = await http()
        .get('/entities/kijani/wallet-links/actions')
        .set('Cookie', cookies[0])
        .expect(200);
      expect(r.headers['cache-control']).toBe('private, no-store');
      const options = r.body as WalletLinkActionOption[];
      expect(
        options.map((o) => [o.action.ref, o.kind, o.route]).sort(),
      ).toEqual(
        [
          [keyAction, 'key', 'signed_message'],
          [scriptAction, 'native_script', 'transaction'],
          [unseenAction, 'unknown_script', 'person'],
        ].sort(),
      );
      const key = options.find((o) => o.action.ref === keyAction);
      expect(key).toMatchObject({
        stakeAddress: returnAddress,
        rewardAccount: { registered: true, balance: '0' },
        // otherAction and the untied action return to the same address.
        sharedWithActions: 2,
        action: { id: canonicalActionId(keyAction), title: 'Action a' },
      });
      expect(
        options.find((o) => o.action.ref === scriptAction).sharedWithActions,
      ).toBe(0);
      expect(options.some((o) => o.action.ref === otherAction)).toBe(false);
    });

    it('issues the exact English challenge of spec 17 section 8.3 for ten minutes', async () => {
      const c = await issue();
      const lines = c.message.split('\n');
      expect(lines).toEqual([
        '1694.io: control of a stake address',
        'Site: https://preview.1694.io',
        'Network: Cardano preview',
        'Entity: Kijani Labs (ent_kijani)',
        `Governance action: ${canonicalActionId(keyAction)}`,
        `Stake address: ${returnAddress}`,
        expect.stringMatching(/^Nonce: [0-9a-f]{32}$/),
        `Issued: ${c.issuedAt.replace(/\.\d{3}Z$/, 'Z')}`,
        `Expires: ${c.expiresAt.replace(/\.\d{3}Z$/, 'Z')}`,
        'Sign this only on 1694.io.',
      ]);
      expect(Buffer.from(c.dataHex, 'hex').toString('utf8')).toBe(c.message);
      expect(Date.parse(c.expiresAt) - Date.parse(c.issuedAt)).toBe(600000);
      expect(c.stakeAddress).toBe(returnAddress);
      expect(await managed()).toMatchObject([
        {
          id: c.challengeId,
          state: 'proof_pending',
          issuedAt: c.issuedAt,
          expiresAt: c.expiresAt,
        },
      ]);
      // An unanswered challenge past its expiry reads Proof failed, expired.
      await db.query(
        `UPDATE entity_wallet_link_attempts SET issued_at=issued_at-interval '11 minutes',expires_at=expires_at-interval '11 minutes'`,
      );
      expect(await managed()).toMatchObject([
        { state: 'proof_failed', failure: 'challenge_expired' },
      ]);
    });

    it('never offers a script address a signed message, nor a key address a transaction', async () => {
      for (const action of [scriptAction, unseenAction]) {
        const r = await http()
          .post('/entities/kijani/wallet-links/challenge')
          .set('Origin', origin)
          .set('Cookie', cookies[0])
          .send({ action })
          .expect(400);
        expect(r.body).toMatchObject({ code: 'script_address' });
      }
      await http()
        .post('/entities/kijani/wallet-links/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[0])
        .send({ action: otherAction })
        .expect(404);
      expect(
        await db.query('SELECT 1 FROM entity_wallet_link_attempts'),
      ).toEqual([]);
    });

    it('gives an account with a valid signature and no approved claim 404, and creates nothing', async () => {
      const c = await issue();
      const proof = await sign(c);
      await prove(proof, cookies[2]).expect(404);
      await http()
        .post('/entities/kijani/wallet-links/challenge')
        .set('Origin', origin)
        .set('Cookie', cookies[2])
        .send({ action: keyAction })
        .expect(404);
      expect(await db.query('SELECT 1 FROM entity_wallet_links')).toEqual([]);
      expect(
        await db.query('SELECT 1 FROM entity_wallet_link_attempts'),
      ).toHaveLength(1);
    });

    it('reads the action and its shared count from the gateway before it locks the entity for a proof', async () => {
      const c = await issue();
      const proof = await sign(c);
      const locked: Record<'byIds' | 'returnAddressCount', number[]> = {
        byIds: [],
        returnAddressCount: [],
      };
      const entityLocks = async () => {
        const [{ n }] = await db.query<{ n: number }[]>(
          `SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid
          JOIN pg_class c ON c.oid=l.relation
          WHERE a.application_name=$1 AND c.relname='entities' AND l.mode='RowShareLock'`,
          [schema],
        );
        return n;
      };
      const byIds = gateway.byIds.getMockImplementation();
      const count = gateway.returnAddressCount.getMockImplementation();
      gateway.byIds.mockImplementation(async (refs: readonly string[]) => {
        locked.byIds.push(await entityLocks());
        return byIds(refs);
      });
      gateway.returnAddressCount.mockImplementation(async (address: string) => {
        locked.returnAddressCount.push(await entityLocks());
        return count(address);
      });
      try {
        await prove(proof).expect(201);
      } finally {
        gateway.byIds.mockImplementation(byIds);
        gateway.returnAddressCount.mockImplementation(count);
      }
      for (const reads of Object.values(locked)) {
        expect(reads.length).toBeGreaterThan(0);
        expect(reads.every((n) => n === 0)).toBe(true);
      }
    });

    it('links with a signed message, publishes the statement data and records the method', async () => {
      const before = await records();
      const c = await issue();
      const r = await prove(await sign(c)).expect(201);
      expect(r.body).toMatchObject({
        state: 'linked',
        method: 'signed_message',
        stakeAddress: returnAddress,
        kind: 'key',
        sharedWithActions: 2,
      });
      expect(await status()).toEqual({
        status: 'claimed_wallet_linked',
        count: 1,
      });
      expect((await records()).slice(before.length)).toEqual([
        {
          change: 'Wallet linked by signed message',
          author: 'The entity',
          reason: null,
        },
      ]);
      const [link] = await readPublicLinks(
        db,
        'ent_kijani',
        'preview',
        gatewayActions,
      );
      expect(link).toMatchObject({
        state: 'linked',
        method: 'signed_message',
        stakeAddress: returnAddress,
        action: { ref: keyAction, title: 'Action a' },
        sharedWithActions: 2,
      });
      // The link changes no tie and no manager (requirements 3 and 12).
      expect(
        await db.query(
          `SELECT entity_id FROM entity_governance_actions WHERE action_ref=$1 ORDER BY entity_id`,
          [otherAction],
        ),
      ).toEqual([{ entity_id: 'ent_other' }]);
      expect(
        await db.query(
          `SELECT count(*)::int AS n FROM entity_claims WHERE entity_id='ent_kijani'`,
        ),
      ).toEqual([{ n: 1 }]);
    });

    it('accepts an offline signature through the same check and proves an existing link again without a second one', async () => {
      await prove(await sign(await issue())).expect(201);
      const again = await prove({
        ...(await sign(await issue())),
        method: 'signed_message_offline',
      }).expect(201);
      expect(again.body).toMatchObject({
        state: 'linked',
        method: 'signed_message_offline',
      });
      expect(await status()).toMatchObject({ count: 1 });
      expect(
        await db.query(`SELECT count(*)::int AS n FROM entity_wallet_links`),
      ).toEqual([{ n: 1 }]);
      expect((await records()).map((x) => x.change)).toContain(
        'Wallet linked by signed message, signed offline',
      );
    });

    it('refuses a change to any signed line, another key, and records why', async () => {
      const c = await issue();
      const lines = c.message.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const changed = [...lines];
        changed[i] = `${changed[i]}x`;
        const r = await prove(
          await sign(
            c,
            keys[3],
            Buffer.from(changed.join('\n')).toString('hex'),
          ),
        ).expect(401);
        expect(r.body).toMatchObject({ code: 'another_address_signed' });
      }
      for (const key of [keys[0], keys[4]]) {
        const r = await prove(await sign(c, key)).expect(401);
        expect(r.body).toMatchObject({ code: 'another_address_signed' });
      }
      const [row] = await managed();
      expect(row).toMatchObject({
        state: 'proof_failed',
        failure: 'another_address_signed',
      });
      expect(await db.query('SELECT 1 FROM entity_wallet_links')).toEqual([]);
    });

    it('refuses the same proof twice, after expiry, from another session, and for another entity or action', async () => {
      const c = await issue();
      const proof = await sign(c);
      // Same stake key, another sign-in: a different session.
      const r1 = await prove(proof, cookieFor(stakes[0])).expect(401);
      expect(r1.body).toMatchObject({ code: 'wrong_session' });
      // Account 0 also manages Other: the challenge names Kijani.
      const r2 = await prove(proof, cookies[0], 'other').expect(400);
      expect(r2.body).toMatchObject({ code: 'wrong_entity' });
      const r3 = await prove({ ...proof, action: scriptAction }).expect(400);
      expect(r3.body).toMatchObject({ code: 'wrong_action' });
      await prove(proof).expect(201);
      const r4 = await prove(proof).expect(401);
      expect(r4.body).toMatchObject({ code: 'challenge_used' });

      const late = await issue();
      const key = `${prefix}:proof:entity_wallet_link:challenge:${late.challengeId}`;
      const stored = JSON.parse(await redis.get(key)) as {
        expiresAt: string;
      };
      stored.expiresAt = new Date(Date.now() - 1000).toISOString();
      await redis.set(key, JSON.stringify(stored), 'EX', 600);
      const r5 = await prove(await sign(late)).expect(401);
      expect(r5.body).toMatchObject({ code: 'challenge_expired' });
    });

    it('never accepts a sign-in signature as a link proof, nor a link signature as a sign-in', async () => {
      const login = await signer.createChallenge({
        stakeAddress: returnAddress,
      });
      const loginProof = await sign(login);
      const r = await prove(loginProof).expect(401);
      expect(r.body).toMatchObject({ code: 'challenge_expired' });
      // The sign-in challenge is untouched by the refused link attempt.
      await expect(
        signer.verifyAndConsume({ ...loginProof, stakeKey: returnAddress }),
      ).resolves.toBe(returnAddress);

      const link = await issue();
      const linkProof = await sign(link);
      await expect(
        signer.verifyAndConsume({ ...linkProof, stakeKey: returnAddress }),
      ).rejects.toMatchObject({ response: { code: 'challenge_expired' } });
      await prove(linkProof).expect(201);
    });

    it('reads Last confirmed one year and a day after the proof, and keeps it public', async () => {
      await prove(await sign(await issue())).expect(201);
      await db.query(
        `UPDATE entity_wallet_links SET proved_at=clock_timestamp()-interval '12 months'-interval '1 day'`,
      );
      expect((await managed())[0]).toMatchObject({ state: 'last_confirmed' });
      const [link] = await readPublicLinks(
        db,
        'ent_kijani',
        'preview',
        gatewayActions,
      );
      expect(link.state).toBe('last_confirmed');
      expect(Date.parse(link.provedAt)).toBeLessThan(
        Date.now() - 365 * 86400000,
      );
    });

    it('withdraws as the manager and revokes as staff: off the public list at once, in the Record with the reason', async () => {
      const first = (await prove(await sign(await issue())).expect(201))
        .body as ManagedWalletLink;
      const withdraw = (
        id: string,
        cookie = cookies[0],
        reason = 'We moved the deposit address',
      ) =>
        http()
          .post(`/entities/kijani/wallet-links/${id}/withdraw`)
          .set('Origin', origin)
          .set('Cookie', cookie)
          .send({ reason });
      await withdraw(first.id, cookies[2]).expect(404);
      await withdraw(first.id, cookies[0], '   ').expect(400);
      const ended = await withdraw(first.id).expect(200);
      expect(ended.body).toMatchObject({
        state: 'withdrawn',
        reason: 'We moved the deposit address',
      });
      expect(
        await readPublicLinks(db, 'ent_kijani', 'preview', gatewayActions),
      ).toEqual([]);
      expect(await status()).toEqual({ status: 'claimed', count: 0 });
      await withdraw(first.id).expect(404);

      const second = (await prove(await sign(await issue())).expect(201))
        .body as ManagedWalletLink;
      const revoke = (cookie: string) =>
        http()
          .post(
            `/entity-review/entities/ent_kijani/wallet-links/${second.id}/revoke`,
          )
          .set('Origin', origin)
          .set('Cookie', cookie)
          .send({ reason: 'A dispute showed the keys were lost' });
      // A second manager reads German; a manager who has stopped is told nothing.
      const [secondManager, former] = [randomUUID(), randomUUID()];
      await db.query(
        `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,decided_at,message_locale,ended_at,ended_by)
        VALUES($1,'ent_kijani',$3,$4,'Bea','Manager','bea@example.invalid','https://example.invalid/proof',true,'approved',now(),now(),'de',NULL,NULL),
              ($2,'ent_kijani',$5,$6,'Cy','Manager','cy@example.invalid','https://example.invalid/proof',true,'ended',now(),now(),'en',now(),'The entity')`,
        [
          secondManager,
          former,
          stakes[4],
          `1694-test-${randomUUID()}`,
          stakes[3],
          `1694-test-${randomUUID()}`,
        ],
      );
      await db.query(
        `UPDATE entities SET approved_claim_count=approved_claim_count+1 WHERE id='ent_kijani'`,
      );
      await revoke(cookies[0]).expect(404);
      await revoke(cookies[2]).expect(200);
      const told = await db.query<
        {
          template_key: string;
          recipient_email: string;
          locale: string;
          template_values: Record<string, string>;
        }[]
      >(
        'SELECT template_key,recipient_email,locale,template_values FROM entity_messages ORDER BY recipient_email',
      );
      expect(told).toEqual([
        {
          template_key: 'link_revoked',
          recipient_email: 'bea@example.invalid',
          locale: 'de',
          template_values: {
            date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
            reason: 'A dispute showed the keys were lost',
          },
        },
        {
          template_key: 'link_revoked',
          recipient_email: 'test@example.invalid',
          locale: 'en',
          template_values: told[0].template_values,
        },
      ]);
      expect(
        await readPublicLinks(db, 'ent_kijani', 'preview', gatewayActions),
      ).toEqual([]);
      expect(await status()).toEqual({ status: 'claimed', count: 0 });
      expect((await records()).filter((x) => x.reason !== null)).toEqual([
        {
          change: 'Wallet link withdrawn',
          author: 'The entity',
          reason: 'We moved the deposit address',
        },
      ]);
      const [publicRecord] = await db.query<{ data: unknown[] }[]>(
        ENTITY_RECORD_SQL,
        ['ent_kijani', publicEntityChanges, 100, 0],
      );
      expect(publicRecord.data).toContainEqual(
        expect.objectContaining({
          key: 'link_revoked',
          author: 'Lido Nation',
          params: {
            address: second.stakeAddress,
            reason: 'A dispute showed the keys were lost',
          },
        }),
      );
      expect(JSON.stringify(publicRecord)).not.toContain(stakes[2]);
      expect((await managed()).map((x) => [x.state, x.reason]).sort()).toEqual(
        [
          ['revoked', 'A dispute showed the keys were lost'],
          ['withdrawn', 'We moved the deposit address'],
        ].sort(),
      );
      expect(
        await db.query(
          `SELECT decision,reviewer_stake_address AS reviewer FROM entity_review_audit WHERE details->>'linkId'=$1`,
          [second.id],
        ),
      ).toEqual([{ decision: 'wallet_link_revoked', reviewer: stakes[2] }]);
      expect(JSON.stringify(logs.mock.calls)).not.toMatch(
        /signature|signatureKey|session1694=/,
      );
    });

    describe('#520: a script address links with a transaction of its own', () => {
      const cost = (action = scriptAction, cookie = cookies[0]) =>
        http()
          .post('/entities/kijani/wallet-links/transaction/cost')
          .set('Origin', origin)
          .set('Cookie', cookie)
          .send({ action });
      const txChallenge = (action = scriptAction, cookie = cookies[0]) =>
        http()
          .post('/entities/kijani/wallet-links/transaction/challenge')
          .set('Origin', origin)
          .set('Cookie', cookie)
          .send({ action });
      const plutusScriptHash = 'ef'.repeat(28);
      const found = (
        id: string,
        state: 'found' | 'review',
        scriptType = 'timelock',
      ) =>
        db.query(
          `UPDATE entity_wallet_link_attempts SET state=$2,tx_hash=$3,tx_index=0,block_hash=$4,block_height=4933130,
            block_time='2026-12-06T13:49:54Z',proof_kind='withdrawal',script_hash=$5,script_type=$6,script_size=16,
            script_cbor=CASE WHEN $6 LIKE 'plutus%' THEN '4e4d01' END,depth=12,found_at=clock_timestamp(),
            metadata=jsonb_build_object('1694',jsonb_build_object('entity',entity_id,'action',jsonb_build_array(split_part(action_ref,'#',1),split_part(action_ref,'#',2)::int),'nonce',nonce))
          WHERE id=$1`,
          [
            id,
            state,
            '9'.repeat(64),
            '8'.repeat(64),
            plutusScriptHash,
            scriptType,
          ],
        );
      const reviewerCookie = () => cookies[2];
      // The reward account is cached for a minute; each cost read here starts fresh.
      const clearAccounts = () =>
        app
          .get<WalletLinkChain, { accounts: Map<string, unknown> }>(
            WalletLinkChain,
          )
          .accounts.clear();
      const plutusQueue = (cookie = reviewerCookie()) =>
        http().get('/entity-review/plutus').set('Cookie', cookie);
      const decide = (id: string, body: object, cookie = reviewerCookie()) =>
        http()
          .post(`/entity-review/plutus/${id}/decision`)
          .set('Origin', origin)
          .set('Cookie', cookie)
          .send(body);

      it('states the fee and the refundable deposit before any challenge, and never to a key address', async () => {
        clearAccounts();
        chain.getStakeAddressInfo.mockResolvedValueOnce({
          active: false,
          withdrawable_amount: '0',
        });
        const unregistered = (await cost().expect(200))
          .body as WalletLinkTransactionCost;
        expect(unregistered).toMatchObject({
          stakeAddress: scriptAddress,
          kind: 'native_script',
          feeLovelace: '181385',
          depositLovelace: '2000000',
          chargeLovelace: '0',
          confirmations: 432,
          rewardAccount: { registered: false, balance: '0' },
        });
        expect(unregistered.action.ref).toBe(scriptAction);
        clearAccounts();
        const registered = (await cost().expect(200))
          .body as WalletLinkTransactionCost;
        expect(registered.depositLovelace).toBeNull();
        expect((await cost(keyAction).expect(400)).body.code).toBe(
          'method_not_offered',
        );
        await cost(scriptAction, cookies[1]).expect(404);
        await cost(untiedAction).expect(404);
        expect(
          await db.query(
            'SELECT count(*)::int AS n FROM entity_wallet_link_attempts',
          ),
        ).toEqual([{ n: 0 }]);
      });

      it('issues the exact metadata of spec 17 section 8.4 for seven days, and shows it pending', async () => {
        const c = (await txChallenge().expect(201))
          .body as WalletLinkTransactionChallenge;
        const [hash] = scriptAction.split('#');
        expect(c.metadata).toEqual({
          '1694': {
            entity: 'ent_kijani',
            action: [hash, 1],
            nonce: expect.stringMatching(/^[a-f0-9]{32}$/),
          },
        });
        expect(Object.keys(c.metadata['1694']).sort()).toEqual([
          'action',
          'entity',
          'nonce',
        ]);
        expect(Date.parse(c.expiresAt) - Date.parse(c.issuedAt)).toBe(
          7 * 86400000,
        );
        expect(c).toMatchObject({
          kind: 'native_script',
          confirmations: 432,
          cost: { feeLovelace: '181385', chargeLovelace: '0' },
        });
        const second = (await txChallenge().expect(201))
          .body as WalletLinkTransactionChallenge;
        expect(second.metadata['1694'].nonce).not.toBe(
          c.metadata['1694'].nonce,
        );
        const [row] = (await managed()).filter(
          (r) => r.action.ref === scriptAction,
        );
        expect(row).toMatchObject({
          state: 'proof_pending',
          kind: 'native_script',
          failure: null,
          transaction: {
            metadata: second.metadata,
            txHash: null,
            confirmations: 432,
            steps: { found: false, authorised: false, deep: false },
          },
        });
        // A signed-message proof can never answer a transaction challenge.
        await prove({
          challengeId: c.challengeId,
          action: scriptAction,
          signature: 'aa',
          signatureKey: 'aa',
        }).expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
        for (let i = 0; i < 3; i++) await txChallenge().expect(201);
        expect((await txChallenge().expect(429)).body.code).toBe(
          'too_many_challenges',
        );
        expect((await txChallenge(keyAction).expect(400)).body.code).toBe(
          'method_not_offered',
        );
      });

      it("shows found, refused and waiting for a person in the manager's words", async () => {
        const c = (await txChallenge().expect(201))
          .body as WalletLinkTransactionChallenge;
        await found(c.challengeId, 'found');
        expect((await txChallenge().expect(409)).body.code).toBe(
          'proof_in_progress',
        );
        let [row] = (await managed()).filter(
          (r) => r.action.ref === scriptAction,
        );
        expect(row).toMatchObject({
          state: 'proof_pending',
          transaction: {
            txHash: '9'.repeat(64),
            blockHeight: 4933130,
            depth: 12,
            steps: { found: true, authorised: true, deep: false },
          },
        });
        await db.query(
          `UPDATE entity_wallet_link_attempts SET state='failed',failure='not_authorised',decided_at=now() WHERE id=$1`,
          [c.challengeId],
        );
        [row] = (await managed()).filter((r) => r.action.ref === scriptAction);
        expect(row).toMatchObject({
          state: 'proof_failed',
          failure: 'not_authorised',
        });
      });

      it('keeps a found transaction in view when a newer challenge for the action is still open', async () => {
        const older = (await txChallenge().expect(201))
          .body as WalletLinkTransactionChallenge;
        const newer = (await txChallenge().expect(201))
          .body as WalletLinkTransactionChallenge;
        await found(older.challengeId, 'found');
        const [row] = (await managed()).filter(
          (r) => r.action.ref === scriptAction,
        );
        expect(row).toMatchObject({
          id: older.challengeId,
          state: 'proof_pending',
          transaction: {
            metadata: older.metadata,
            txHash: '9'.repeat(64),
            steps: { found: true, authorised: true, deep: false },
          },
        });
        expect(row.transaction?.metadata).not.toEqual(newer.metadata);
      });

      it('sends a Plutus link to a person: publish writes the Record and tells the managers, once', async () => {
        const c = (await txChallenge(unseenAction).expect(201))
          .body as WalletLinkTransactionChallenge;
        expect(c.kind).toBe('unknown_script');
        await found(c.challengeId, 'review', 'plutusV3');
        const [waiting] = (await managed()).filter(
          (r) => r.action.ref === unseenAction,
        );
        expect(waiting).toMatchObject({
          state: 'waiting_for_person',
          transaction: { steps: { deep: true } },
        });
        await plutusQueue(cookies[0]).expect(404);
        const queue = (await plutusQueue().expect(200))
          .body as PlutusReviewItem[];
        expect(queue).toHaveLength(1);
        expect(queue[0]).toMatchObject({
          id: c.challengeId,
          entity: { id: 'ent_kijani', name: 'Kijani Labs' },
          action: {
            ref: unseenAction,
            stakeAddress: unseenScriptAddress,
            title: 'Action c',
          },
          transaction: {
            hash: '9'.repeat(64),
            index: 0,
            blockHeight: 4933130,
            metadata: c.metadata,
          },
          script: {
            hash: plutusScriptHash,
            version: 'plutusV3',
            size: 16,
            cbor: '4e4d01',
          },
        });
        expect(queue[0].script.explorerUrl).toBe(
          `https://preview.cardanoscan.io/transaction/${'9'.repeat(64)}`,
        );
        expect(
          (
            await http()
              .get(`/entity-review/plutus/${c.challengeId}`)
              .set('Cookie', reviewerCookie())
              .expect(200)
          ).body,
        ).toEqual(queue[0]);
        expect(
          await new ReviewQueuesService(
            db,
            { waiting: () => Promise.resolve(0) } as never,
            { waiting: () => Promise.resolve(0) } as never,
          ).counts({
            network: 'preview',
            stakeKey: stakes[2],
          }),
        ).toMatchObject({ plutus: 1 });
        gatewayDown = true;
        await decide(c.challengeId, { decision: 'publish' }).expect(503);
        expect((await plutusQueue().expect(200)).body).toMatchObject([
          { id: c.challengeId, action: { ref: unseenAction, title: null } },
        ]);
        gatewayDown = false;
        const published = await decide(c.challengeId, {
          decision: 'publish',
        }).expect(200);
        expect(published.body).toMatchObject({ decision: 'published' });
        await decide(c.challengeId, { decision: 'publish' }).expect(409);
        const [linked] = (await managed()).filter(
          (r) => r.action.ref === unseenAction,
        );
        expect(linked).toMatchObject({
          state: 'linked',
          method: 'transaction_reviewed',
          kind: 'plutus_script',
        });
        expect(await status()).toMatchObject({ count: 1 });
        const [record] = await db.query(
          `SELECT change,author,params FROM entity_records WHERE entity_id='ent_kijani' ORDER BY id DESC LIMIT 1`,
        );
        expect(record).toEqual({
          change: 'plutus_link_published',
          author: 'The entity',
          params: { address: unseenScriptAddress, action: 'Action c' },
        });
        expect(
          await db.query(
            `SELECT template_key AS key,template_values AS v FROM entity_messages`,
          ),
        ).toEqual([
          {
            key: 'link_published',
            v: { date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
          },
        ]);
        expect((await plutusQueue().expect(200)).body).toEqual([]);
        expect(
          await new ReviewQueuesService(
            db,
            { waiting: () => Promise.resolve(0) } as never,
            { waiting: () => Promise.resolve(0) } as never,
          ).counts({
            network: 'preview',
            stakeKey: stakes[2],
          }),
        ).toMatchObject({ plutus: 0 });
      });

      it('refuses a Plutus link only with a reason: nothing public, Proof failed with the reason', async () => {
        const c = (await txChallenge(unseenAction).expect(201))
          .body as WalletLinkTransactionChallenge;
        await found(c.challengeId, 'review', 'plutusV3');
        await decide(c.challengeId, { decision: 'refuse' }).expect(422);
        await decide(
          c.challengeId,
          { decision: 'refuse', reason: 'No' },
          cookies[0],
        ).expect(404);
        const before = await records();
        await decide(c.challengeId, {
          decision: 'refuse',
          reason: 'The script lets another key spend.',
        }).expect(200);
        expect(await records()).toEqual(before);
        const [row] = (await managed()).filter(
          (r) => r.action.ref === unseenAction,
        );
        expect(row).toMatchObject({
          state: 'proof_failed',
          failure: 'refused_by_reviewer',
          reason: 'The script lets another key spend.',
        });
        expect(
          await db.query(
            `SELECT template_key AS key,template_values AS v FROM entity_messages`,
          ),
        ).toEqual([
          {
            key: 'link_refused',
            v: { reason: 'The script lets another key spend.' },
          },
        ]);
        expect(
          await db.query(
            `SELECT decision FROM entity_review_audit WHERE details->>'attemptId'=$1`,
            [c.challengeId],
          ),
        ).toEqual([{ decision: 'plutus_link_refused' }]);
        await decide(c.challengeId, { decision: 'publish' }).expect(409);
      });
    });
  },
);
