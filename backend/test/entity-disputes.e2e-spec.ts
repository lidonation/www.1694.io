import { EntityClaimEnded1796424600000 } from '../src/migrations/1796424600000-EntityClaimEnded';
import { EntityMessages1796424300000 } from '../src/migrations/1796424300000-EntityMessages';
import { EntityReviewQueues1796424400000 } from '../src/migrations/1796424400000-EntityReviewQueues';
import { EntityClaims1796422000000 } from '../src/migrations/1796422000000-EntityClaims';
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
import { Module, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { bech32 } from 'bech32';
import { EntityDisputesModule } from '../src/entity-disputes/entity-disputes.module';
import {
  disputeSubjects,
  escapeDisputeText,
  type DisputeReceipt,
  type DisputeRow,
  type ReviewDispute,
} from '../src/entity-disputes/entity-disputes.contract';
import { EntityDisputes1796422000000 } from '../src/migrations/1796422000000-EntityDisputes';
import { EntityRegistry1796400000000 } from '../src/migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../src/migrations/1796425500000-EntityMerges';
import { EntityProfileProvenance1796412000000 } from '../src/migrations/1796412000000-EntityProfileProvenance';
import { EntityRecordTemplates1796424200000 } from '../src/migrations/1796424200000-EntityRecordTemplates';
import { EntityReviewAudit1796421000000 } from '../src/migrations/1796421000000-EntityReviewAudit';
import { EntityWalletLinks1796424000000 } from '../src/migrations/1796424000000-EntityWalletLinks';
import { FundingGroups1796175000000 } from '../src/migrations/1796175000000-FundingGroups';
import { EntitiesModule } from '../src/entity-registry/entities.module';
import { EntityFundsService } from '../src/entity-registry/entity-funds.service';
import { EntityProfileModule } from '../src/entity-registry/entity-profile.module';
import { EntityReviewerPolicy } from '../src/auth/entity-reviewer.policy';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import {
  SESSION_COOKIE,
  configureSessionSecurity,
} from '../src/auth/session-cookie';
import { configureInteractionBodies } from '../src/interactions/interaction-bodies';
import { GovernanceModule } from '../src/governance/governance.module';
import { GovernanceService } from '../src/governance/governance.service';
@Module({
  providers: [
    {
      provide: GovernanceService,
      useValue: { getChainEpoch: () => Promise.resolve(701) },
    },
  ],
  exports: [GovernanceService],
})
class TestGovernanceModule {}
function readBody<T>(response: { text: string }): T {
  return JSON.parse(response.text) as T;
}
const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const stake = (n: number) =>
  bech32.encode(
    'stake_test',
    bech32.toWords(Uint8Array.from([0xe0, ...new Array<number>(28).fill(n)])),
  );
const reviewer = stake(1),
  other = stake(2);
const base = '/entities/intersect/disputes',
  review = '/entity-review/disputes';
const body = {
  subject: 'wrong_detail',
  text: '<script>alert("private")</script> & check the public statement.',
  email: 'private@example.org',
};

describe.skipIf(!url)(
  'private disputes: real HTTP sessions and PostgreSQL',
  () => {
    let db: DataSource, admin: DataSource, app: INestApplication;
    const schema = `dispute_${randomUUID().replaceAll('-', '')}`;
    const config: Record<string, string> = {
      CARDANO_NETWORK: 'preview',
      JWT_SECRET: 'private-disputes-test-only',
    };
    const lists: Record<'mainnet' | 'preview' | 'preprod', string[]> = {
      mainnet: [],
      preview: [reviewer],
      preprod: [],
    };
    const signatures = new Map([
      [1, { id: 1, stakeKey: reviewer }],
      [2, { id: 2, stakeKey: other }],
    ]);
    const jwt = new JwtService({ secret: config.JWT_SECRET });
    const cookie = (stakeKey: string, id = 1, expiresIn = '1h') =>
      `${SESSION_COOKIE}=${jwt.sign({ sub: id, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: expiresIn as '1h' })}`;
    const http = () =>
      request
        .agent(app.getHttpServer() as Server)
        .set('Origin', 'https://preview.1694.io');
    const receipt = async (session?: string) => {
      const call = http().post(base).send(body);
      if (session) call.set('Cookie', session);
      const result = await call.expect(201).expect('Cache-Control', 'no-store');
      const received = readBody<DisputeReceipt>(result);
      expect(Object.keys(received)).toEqual(['reference']);
      expect(received.reference).toMatch(/^dsp_[a-f0-9-]{36}$/);
      return readBody<DisputeReceipt>(result).reference;
    };
    beforeAll(async () => {
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      await db.transaction(async (m) => {
        await new FundingGroups1796175000000().up(m as never);
        await new EntityRegistry1796400000000().up(m as never);
        await new EntityMerges1796425500000().up(m as never);
        await new EntityProfileProvenance1796412000000().up(m as never);
        await new EntityDisputes1796422000000().up(m as never);
        await m.query(`CREATE TABLE proposals(id text,tx_hash text,cert_index integer,governance_type text,expiration_epoch integer,enacted_epoch integer,ratified_epoch integer,expired_epoch integer,dropped_epoch integer,return_stake_address text);
    CREATE TABLE proposal_metadata(proposal_id text,json_metadata jsonb,error jsonb,anchor_check text);
    CREATE TABLE cardano_sync_completion(scope text PRIMARY KEY,epoch integer,finished_at timestamptz);
    INSERT INTO cardano_sync_completion VALUES('proposals-sync:all',701,'2026-12-01');`);
        await new EntityWalletLinks1796424000000().up(m as never);
        await new EntityReviewAudit1796421000000().up(m as never);
        await new EntityRecordTemplates1796424200000().up(m as never);
        await new EntityClaims1796422000000().up(m as never);
        await new EntityMessages1796424300000().up(m as never);
        await new EntityReviewQueues1796424400000().up(m as never);
        await new EntityClaimEnded1796424600000().up(m as never);
      });
      const source = Object.create(db) as DataSource;
      source.getRepository = (() => ({
        findOne: vi.fn(
          ({ where }: { where: { id: number; stakeKey: string } }) => {
            const s = signatures.get(where.id);
            return s?.stakeKey === where.stakeKey ? s : null;
          },
        ),
      })) as never;
      const mod = await Test.createTestingModule({
        imports: [EntityDisputesModule, EntityProfileModule, EntitiesModule],
        providers: [JwtStrategy, ConfigService],
      })
        .overrideModule(GovernanceModule)
        .useModule(TestGovernanceModule)
        .overrideProvider(EntityFundsService)
        .useValue({
          read: (ids: string[]) =>
            new Map(
              ids.map((id) => [
                id,
                { kind: 'on group page', groups: ['intersect'] },
              ]),
            ),
        })
        .overrideProvider(ConfigService)
        .useValue({ get: (key: string) => config[key] })
        .overrideProvider(EntityReviewerPolicy)
        .useValue(
          new EntityReviewerPolicy(
            { get: (key: string) => config[key] } as ConfigService,
            lists,
          ),
        )
        .useMocker((token) =>
          token === getDataSourceToken() ? source : undefined,
        )
        .compile();
      app = mod.createNestApplication({ logger: false, bodyParser: false });
      configureSessionSecurity(app, 'https://preview.1694.io');
      configureInteractionBodies(app);
      await app.init();
    }, 60000);
    beforeEach(async () => {
      await db.transaction(async (m) => {
        const migration = new EntityDisputes1796422000000();
        const queues = new EntityReviewQueues1796424400000();
        await queues.down(m as never);
        await migration.down(m as never);
        await migration.up(m as never);
        await m.query(
          "ALTER TABLE entity_disputes ADD COLUMN message_locale text NOT NULL DEFAULT 'en'",
        );
        await queues.up(m as never);
        await m.query('DELETE FROM entity_messages');
      });
    });
    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    it('R1 R2 R3 stores anonymously, returns only a reference, escapes private text and records no public change', async () => {
      const paths = [
        '/entities/intersect',
        '/entities/intersect/record',
        '/entities?q=intersect',
      ];
      const before = await Promise.all(
        paths.map((p) => http().get(p).expect(200)),
      );
      const ref = await receipt();
      const [stored] = await db.query<
        Array<{ text: string; account_stake_address: null }>
      >(
        'SELECT text,account_stake_address FROM entity_disputes WHERE reference=$1',
        [ref],
      );
      expect(stored).toEqual({ text: body.text, account_stake_address: null });
      const queue = await http()
        .get(review)
        .set('Cookie', cookie(reviewer))
        .expect(200);
      expect(readBody<{ data: DisputeRow[] }>(queue).data).toHaveLength(1);
      const opened = await http()
        .get(`${review}/${ref}`)
        .set('Cookie', cookie(reviewer))
        .expect(200);
      expect(readBody<DisputeRow>(opened).text).toBe(
        escapeDisputeText(body.text),
      );
      expect(readBody<DisputeRow>(opened).email).toBe(body.email);
      const after = await Promise.all(
        paths.map((p) => http().get(p).expect(200)),
      );
      // Only the profile's per-request read clock can differ; all content and the full Record stay identical.
      const beforeProfile = readBody<Record<string, unknown>>(before[0]);
      const afterProfile = readBody<Record<string, unknown>>(after[0]);
      expect(typeof beforeProfile.readAt).toBe('string');
      expect(typeof afterProfile.readAt).toBe('string');
      delete beforeProfile.readAt;
      delete afterProfile.readAt;
      expect(JSON.stringify(afterProfile)).toBe(JSON.stringify(beforeProfile));
      expect(after[1].text).toBe(before[1].text);
      expect(after[2].text).toBe(before[2].text);
      await http().get(`${base}/${ref}`).expect(404);
      await http().get(base).expect(404);
    });
    it('R1 records only a valid session, not forged identity or a broken/expired/deleted session', async () => {
      for (const [session, expected] of [
        [undefined, null],
        ['bad', null],
        [cookie(other, 2, '-1s'), null],
        [cookie(other, 99), null],
        [cookie(other, 2), other],
      ]) {
        const ref = await receipt(session);
        const [stored] = await db.query<Array<{ account: string | null }>>(
          'SELECT account_stake_address AS account FROM entity_disputes WHERE reference=$1',
          [ref],
        );
        expect(stored.account).toBe(expected);
      }
    });
    it('R2 accepts all five subjects, rejects unknown subjects, invalid emails and overlong text', async () => {
      for (const invalid of [
        { subject: 'unknown' },
        { email: 'invalid' },
        { text: 'a'.repeat(10001) },
        { text: '\u0000' },
      ])
        await http()
          .post(base)
          .send({ ...body, ...invalid })
          .expect(400);
      for (const subject of disputeSubjects)
        await http()
          .post(base)
          .send({ ...body, subject, account: reviewer, state: 'closed' })
          .expect(201);
      const rows = await db.query<
        Array<{ subject: string; account: null; state: string }>
      >(
        'SELECT subject,account_stake_address AS account,state FROM entity_disputes',
      );
      expect(rows.map((r) => r.subject)).toEqual(disputeSubjects);
      expect(rows.every((r) => r.account === null && r.state === 'open')).toBe(
        true,
      );
    });
    it('R4 refuses the sixth client request with retry time, and forged forwarding headers do not evade it', async () => {
      for (let i = 0; i < 5; i++) await receipt();
      const result = await http()
        .post('/entities/amaru/disputes')
        .set('X-Forwarded-For', '203.0.113.99')
        .send(body)
        .expect(429);
      expect(Number(result.headers['retry-after'])).toBeGreaterThan(0);
      expect(
        readBody<{ retryAfterSeconds: number }>(result).retryAfterSeconds,
      ).toBe(Number(result.headers['retry-after']));
      expect(Number(result.headers['retry-after'])).toBeLessThanOrEqual(60);
      expect(
        await db.query('SELECT reference FROM entity_disputes'),
      ).toHaveLength(5);
      await db.query(
        "UPDATE entity_dispute_rate_events SET created_at=clock_timestamp()-interval '61 seconds'",
      );
      await receipt();
    });
    it('R4 shares one client budget across an IPv6 /64 and stores no reversible address digest', async () => {
      config.ENTITY_DISPUTE_TRUSTED_PROXIES = '127.0.0.1,::1';
      try {
        for (let i = 1; i <= 5; i++)
          await http()
            .post(base)
            .set('X-Forwarded-For', `2001:db8:1:2::${i}`)
            .send(body)
            .expect(201);
        await http()
          .post(base)
          .set('X-Forwarded-For', '2001:db8:1:2:ffff::6')
          .send(body)
          .expect(429);
        await http()
          .post(base)
          .set('X-Forwarded-For', '2001:db8:1:3::1')
          .send(body)
          .expect(201);
        const buckets = await db.query<Array<{ bucket: string }>>(
          "SELECT DISTINCT bucket FROM entity_dispute_rate_events WHERE bucket LIKE '%:client:%'",
        );
        expect(buckets).toHaveLength(2);
        const plain = ['2001:db8:1:2::/64', '2001:db8:1:2::1'].map(
          (ip) =>
            `preview:client:${createHash('sha256').update(ip).digest('hex')}`,
        );
        for (const { bucket } of buckets) expect(plain).not.toContain(bucket);
      } finally {
        delete config.ENTITY_DISPUTE_TRUSTED_PROXIES;
      }
    });
    it('R4 admits only five concurrent submissions from a client', async () => {
      const results = await Promise.all(
        Array.from({ length: 10 }, () => http().post(base).send(body)),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(5);
      expect(results.filter((r) => r.status === 429)).toHaveLength(5);
    });
    it('R4 limits an entity independently, including aliases, without consuming another entity budget', async () => {
      config.ENTITY_DISPUTE_TRUSTED_PROXIES = '127.0.0.1,::1';
      try {
        await db.query(
          "INSERT INTO entity_slugs VALUES('old-intersect','ent_intersect')",
        );
        const results = await Promise.all(
          Array.from({ length: 25 }, (_, i) =>
            http()
              .post(
                `/entities/${i % 2 ? 'old-intersect' : 'intersect'}/disputes`,
              )
              .set('X-Forwarded-For', `192.0.2.${i + 1}`)
              .send(body),
          ),
        );
        expect(results.filter((r) => r.status === 201)).toHaveLength(20);
        expect(results.filter((r) => r.status === 429)).toHaveLength(5);
        await http()
          .post('/entities/amaru/disputes')
          .set('X-Forwarded-For', '192.0.2.90')
          .send(body)
          .expect(201);
      } finally {
        delete config.ENTITY_DISPUTE_TRUSTED_PROXIES;
      }
    });
    it('R5 conceals list/open/close from every non-reviewer before validation', async () => {
      const ref = await receipt();
      for (const session of [
        undefined,
        cookie(other, 2),
        cookie(reviewer, 99),
        cookie(reviewer, 1, '-1s'),
        'bad',
      ]) {
        for (const [method, path] of [
          ['get', review],
          ['get', `${review}/${ref}`],
          ['get', `${review}/malformed`],
          ['post', `${review}/${ref}/close`],
        ] as const) {
          const call = http()[method](path);
          if (session) call.set('Cookie', session);
          if (method === 'post') call.send({});
          const res = await call
            .expect(404)
            .expect('Cache-Control', 'no-store');
          expect(readBody<{ message: string }>(res).message).toBe(
            `Cannot ${method.toUpperCase()} ${path}`,
          );
        }
      }
      lists.preview = [];
      await http().get(review).set('Cookie', cookie(reviewer)).expect(404);
      lists.preview = [reviewer];
    });
    it('R5 closes privately with a reason and immutable audit, isolated by network', async () => {
      const ref = await receipt();
      const before = await http().get('/entities/intersect/record').expect(200);
      await http()
        .post(`${review}/${ref}/close`)
        .set('Cookie', cookie(reviewer))
        .send({ changed: false, words: ' ' })
        .expect(422);
      config.CARDANO_NETWORK = 'preprod';
      lists.preprod = [reviewer];
      await http()
        .get(`${review}/${ref}`)
        .set('Cookie', cookie(reviewer))
        .expect(404);
      expect(
        readBody<{ data: DisputeRow[] }>(
          await http().get(review).set('Cookie', cookie(reviewer)).expect(200),
        ).data,
      ).toEqual([]);
      config.CARDANO_NETWORK = 'preview';
      const results = await Promise.all(
        Array.from({ length: 2 }, () =>
          http()
            .post(`${review}/${ref}/close`)
            .set('Cookie', cookie(reviewer))
            .send({
              changed: false,
              words: 'Nothing changed: <checked> & read.',
            }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(
        readBody<{ data: DisputeRow[] }>(
          await http().get(review).set('Cookie', cookie(reviewer)).expect(200),
        ).data,
      ).toEqual([]);
      const opened = await http()
        .get(`${review}/${ref}`)
        .set('Cookie', cookie(reviewer))
        .expect(200);
      expect(readBody<DisputeRow>(opened).state).toBe('closed');
      expect(readBody<DisputeRow>(opened).outcome).toBe(
        'Nothing changed: &lt;checked&gt; &amp; read.',
      );
      expect(
        (await http().get('/entities/intersect/record').expect(200)).text,
      ).toBe(before.text);
      expect(
        await db.query('SELECT * FROM entity_dispute_reviews'),
      ).toHaveLength(1);
      await expect(
        db.query("UPDATE entity_dispute_reviews SET outcome='tampered'"),
      ).rejects.toThrow();
    });
    it('R5 closes with or without a change, tells the person who raised it, and writes nothing public', async () => {
      const records = await db.query<unknown[]>(
        'SELECT * FROM entity_records ORDER BY id',
      );
      const audit = await db.query<unknown[]>(
        'SELECT * FROM entity_review_audit ORDER BY id',
      );
      const changedRef = await receipt();
      const unchangedRef = await receipt();
      for (const [ref, body] of [
        [changedRef, { changed: true }],
        [changedRef, { changed: true, words: '' }],
        [changedRef, { changed: true, words: null }],
        [unchangedRef, { changed: false, words: ' \n ' }],
      ] as const)
        await http()
          .post(`${review}/${ref}/close`)
          .set('Cookie', cookie(reviewer))
          .send(body)
          .expect(422);
      for (const body of [
        { words: 'No change.' },
        { changed: 'yes', words: 'No change.' },
        { outcome: 'No change.' },
      ])
        await http()
          .post(`${review}/${unchangedRef}/close`)
          .set('Cookie', cookie(reviewer))
          .send(body)
          .expect(400);
      expect(await db.query('SELECT id FROM entity_messages')).toEqual([]);
      const isoDate: unknown = expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/);
      await http()
        .post(`${review}/${changedRef}/close`)
        .set('Cookie', cookie(reviewer))
        .send({ changed: true, words: 'We revoked the wallet link.' })
        .expect(200);
      await http()
        .post(`${review}/${unchangedRef}/close`)
        .set('Cookie', cookie(reviewer))
        .send({ changed: false, words: 'The record is right as it is.' })
        .expect(200);
      expect(
        await db.query(
          'SELECT template_key, recipient_kind, recipient_reference, recipient_email, template_values FROM entity_messages ORDER BY created_at, id',
        ),
      ).toEqual([
        {
          template_key: 'dispute_closed_changed',
          recipient_kind: 'dispute',
          recipient_reference: changedRef,
          recipient_email: 'private@example.org',
          template_values: {
            date: isoDate,
            entity: 'Intersect',
            words: 'We revoked the wallet link.',
          },
        },
        {
          template_key: 'dispute_closed_unchanged',
          recipient_kind: 'dispute',
          recipient_reference: unchangedRef,
          recipient_email: 'private@example.org',
          template_values: {
            date: isoDate,
            entity: 'Intersect',
            words: 'The record is right as it is.',
          },
        },
      ]);
      const closed = readBody<{ data: Array<ReviewDispute> }>(
        await http()
          .get(`${review}?state=closed`)
          .set('Cookie', cookie(reviewer))
          .expect(200),
      ).data;
      expect(
        closed.map(({ reference, changed, outcome }) => ({
          reference,
          changed,
          outcome,
        })),
      ).toEqual([
        {
          reference: changedRef,
          changed: true,
          outcome: 'We revoked the wallet link.',
        },
        {
          reference: unchangedRef,
          changed: false,
          outcome: 'The record is right as it is.',
        },
      ]);
      expect(
        await db.query<unknown[]>('SELECT * FROM entity_records ORDER BY id'),
      ).toEqual(records);
      expect(
        await db.query<unknown[]>(
          'SELECT * FROM entity_review_audit ORDER BY id',
        ),
      ).toEqual(audit);
    });
    it('R5 shows the entity on each dispute, and an open dispute has no outcome yet', async () => {
      const ref = await receipt();
      const entity = {
        id: 'ent_intersect',
        slug: 'intersect',
        name: 'Intersect',
        kind: 'member_based_organisation',
        initials: 'IN',
        logo: {
          light: '/images/funding-groups/intersect-0.png',
          dark: '/images/funding-groups/intersect-1.png',
          icon: null,
        },
        managers: 0,
      };
      const [row] = readBody<{ data: ReviewDispute[] }>(
        await http().get(review).set('Cookie', cookie(reviewer)).expect(200),
      ).data;
      expect(row).toMatchObject({ reference: ref, changed: null, entity });
      expect(row.entity).toHaveProperty('domain');
      expect(
        readBody<ReviewDispute>(
          await http()
            .get(`${review}/${ref}`)
            .set('Cookie', cookie(reviewer))
            .expect(200),
        ),
      ).toMatchObject({ reference: ref, changed: null, entity });
    });
    it('R5 rolls back state if audit fails', async () => {
      const ref = await receipt();
      await db.query(`CREATE FUNCTION refuse_dispute_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced audit failure'; END $$;
   CREATE TRIGGER refuse_dispute_audit BEFORE INSERT ON entity_dispute_reviews FOR EACH ROW EXECUTE FUNCTION refuse_dispute_audit();`);
      try {
        await http()
          .post(`${review}/${ref}/close`)
          .set('Cookie', cookie(reviewer))
          .send({ changed: false, words: 'Nothing changed' })
          .expect(500);
        expect(
          readBody<DisputeRow>(
            await http()
              .get(`${review}/${ref}`)
              .set('Cookie', cookie(reviewer))
              .expect(200),
          ).state,
        ).toBe('open');
      } finally {
        await db.query(
          'DROP TRIGGER refuse_dispute_audit ON entity_dispute_reviews; DROP FUNCTION refuse_dispute_audit()',
        );
      }
    });
    it('R4 rolls back quota and dispute together when persistence fails', async () => {
      await db.query(`CREATE FUNCTION refuse_dispute() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced dispute failure'; END $$;
        CREATE TRIGGER refuse_dispute BEFORE INSERT ON entity_disputes FOR EACH ROW EXECUTE FUNCTION refuse_dispute();`);
      try {
        await http().post(base).send(body).expect(500);
        expect(
          await db.query('SELECT * FROM entity_dispute_rate_events'),
        ).toHaveLength(0);
        expect(
          await db.query('SELECT reference FROM entity_disputes'),
        ).toHaveLength(0);
      } finally {
        await db.query(
          'DROP TRIGGER refuse_dispute ON entity_disputes; DROP FUNCTION refuse_dispute()',
        );
      }
      await receipt();
    });
    it('R6 fails closed for claim attachments until #508 can prove claimant and declined state', async () => {
      await http()
        .post(base)
        .send({ ...body, claimId: 'forged-claim' })
        .expect(401);
      await http()
        .post(base)
        .set('Cookie', cookie(other, 2))
        .send({ ...body, claimId: 'forged-claim' })
        .expect(503);
      expect(
        await db.query('SELECT reference FROM entity_disputes'),
      ).toHaveLength(0);
    });
    it('R7 caps request bytes before parsing, validates targets and keeps origin checks', async () => {
      for (const path of [base, '/ENTITIES/intersect/DISPUTES'])
        await http()
          .post(path)
          .send({ ...body, text: 'a'.repeat(40000) })
          .expect(413);
      await http().post('/entities/missing/disputes').send(body).expect(404);
      await request(app.getHttpServer() as Server)
        .post(base)
        .send(body)
        .expect(403);
    });
    it('R7 migration down/up works without changing public entities', async () => {
      const m = new EntityDisputes1796422000000();
      const queues = new EntityReviewQueues1796424400000();
      await db.transaction(async (q) => {
        await queues.down(q as never);
        await m.down(q as never);
        await m.up(q as never);
        await q.query(
          "ALTER TABLE entity_disputes ADD COLUMN message_locale text NOT NULL DEFAULT 'en'",
        );
        await queues.up(q as never);
      });
      const ref = await receipt();
      await http()
        .post(`${review}/${ref}/close`)
        .set('Cookie', cookie(reviewer))
        .send({ changed: true, words: 'Revoked.' })
        .expect(200);
    });
  },
);
