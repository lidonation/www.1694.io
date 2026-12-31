import { EntityAwardsModule } from '../src/entity-registry/entity-awards.module';
import { fakeEntityAwardsModule } from './entity-awards.fake';
import { RuntimeConfigService } from '../src/runtime-config/runtime-config.service';
import { EntityClaimEnded1796424600000 } from '../src/migrations/1796424600000-EntityClaimEnded';
import { EntityMessages1796424300000 } from '../src/migrations/1796424300000-EntityMessages';
import { EntityReviewQueues1796424400000 } from '../src/migrations/1796424400000-EntityReviewQueues';
import { EntityDisputes1796422000000 } from '../src/migrations/1796422000000-EntityDisputes';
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
import type { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { bech32 } from 'bech32';
import { EntityClaimsModule } from '../src/entity-claims/entity-claims.module';
import { ClaimMailService } from '../src/entity-claims/claim-mail.service';
import { EntityReviewerPolicy } from '../src/auth/entity-reviewer.policy';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import {
  configureSessionSecurity,
  SESSION_COOKIE,
} from '../src/auth/session-cookie';
import { EntityRegistry1796400000000 } from '../src/migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../src/migrations/1796425500000-EntityMerges';
import { EntityReviewAudit1796421000000 } from '../src/migrations/1796421000000-EntityReviewAudit';
import { EntityRecordTemplates1796424200000 } from '../src/migrations/1796424200000-EntityRecordTemplates';
import { EntityWalletLinks1796424000000 } from '../src/migrations/1796424000000-EntityWalletLinks';
import { EntityClaims1796422000000 } from '../src/migrations/1796422000000-EntityClaims';
import catalogue from '../src/entity-registry/data/public-record-2026-11-19.json';
import type { OwnEntityClaim } from '../src/entity-claims/entity-claims.contract';
import { ENTITY_RECORD_SQL } from '../src/entity-registry/entity-profile.sql';
import { publicEntityChanges } from '../src/entity-registry/entity-profile.contract';
import { GatewayActionsModule } from '../src/governance/gateway-actions.module';
import { fakeGateway, fakeGatewayModule } from './gateway-actions.fake';

const databaseUrl =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const stake = (n: number) =>
  bech32.encode(
    'stake_test',
    bech32.toWords(Uint8Array.from([0xe0, ...new Array<number>(28).fill(n)])),
  );
const actors = [stake(1), stake(2), stake(3), stake(4), stake(5)];
const origin = 'https://preview.1694.io';
const entityId = 'ent_claim_test';
const form = {
  name: 'Private Person',
  role: 'Director',
  email: 'person@example.org',
  publishedCodeUrl: 'https://example.org/code',
  note: 'Private note',
  authorised: true,
};

describe.skipIf(!databaseUrl)(
  'entity claims: session HTTP and PostgreSQL lifecycle',
  () => {
    let db: DataSource, admin: DataSource, app: INestApplication;
    const schema = `claims_${randomUUID().replaceAll('-', '')}`;
    const jwt = new JwtService({ secret: 'claim-test-only' });
    const lists = {
      mainnet: [] as string[],
      preview: [actors[0]],
      preprod: [] as string[],
    };
    const config = new ConfigService({
      CARDANO_NETWORK: 'preview',
      JWT_SECRET: 'claim-test-only',
    });
    const deliveries: Array<{
      to: string;
      entity: string;
      id: string;
      token: string;
    }> = [];
    const send = vi.fn(
      async (to: string, entity: string, id: string, token: string) => {
        deliveries.push({ to, entity, id, token });
      },
    );
    const cookies = (i: number, patch = {}) =>
      `${SESSION_COOKIE}=${jwt.sign({ sub: i + 1, stakeKey: actors[i], loginMethod: 'hot_wallet', browserWalletChallengeVerified: true, ...patch }, { expiresIn: '1h' })}`;
    const http = () => request(app.getHttpServer() as Server);
    const post = (url: string, i = 1) =>
      http().post(url).set('Origin', origin).set('Cookie', cookies(i));
    const code = async (i = 1, slug = 'claim-test') =>
      (await post(`/entities/${slug}/claims/code`, i).expect(201)).body
        .code as string;
    const start = async (i = 1, slug = 'claim-test', extra = {}) =>
      (
        await post(`/entities/${slug}/claims`, i)
          .send({ ...form, ...extra, code: await code(i, slug) })
          .expect(201)
      ).body as OwnEntityClaim;
    const confirm = async (id: string) => {
      const delivery = deliveries.findLast((d) => d.id === id);
      await http()
        .post(`/entity-claims/${id}/confirm`)
        .set('Origin', origin)
        .send({ token: delivery.token })
        .expect(200);
    };
    const decide = (id: string, decision: string, extra = {}) =>
      post(`/entity-review/claims/${id}/decide`, 0).send({
        decision,
        ...extra,
      });
    const cool = () => db.query('DELETE FROM entity_claim_rate_event');
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: databaseUrl,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: databaseUrl,
        extra: {
          max: 2,
          connectionTimeoutMillis: 1000,
          options: `-c search_path=${schema}`,
        },
      }).initialize();
      await db.transaction(async (m) => {
        await m.query('CREATE TABLE funding_groups(slug text PRIMARY KEY)');
        for (const slug of new Set(catalogue.entities.flatMap((e) => e.groups)))
          await m.query('INSERT INTO funding_groups VALUES($1)', [slug]);
        await new EntityRegistry1796400000000().up(m as never);
        await new EntityMerges1796425500000().up(m as never);
        await new EntityReviewAudit1796421000000().up(m as never);
        await new EntityClaims1796422000000().up(m as never);
        await new EntityWalletLinks1796424000000().up(m as never);
        await new EntityRecordTemplates1796424200000().up(m as never);
        await new EntityDisputes1796422000000().up(m as never);
        await new EntityMessages1796424300000().up(m as never);
        await new EntityReviewQueues1796424400000().up(m as never);
        await new EntityClaimEnded1796424600000().up(m as never);
        for (const [id, slug] of [
          [entityId, 'claim-test'],
          ['ent_no_domain', 'no-domain'],
          ['ent_unrelated', 'unrelated'],
        ]) {
          await m.query(
            "INSERT INTO entities(id,slug,kind) VALUES($1,$2,'company')",
            [id, slug],
          );
          await m.query(
            'INSERT INTO entity_slugs(slug,entity_id) VALUES($1,$2)',
            [slug, id],
          );
        }
        await m.query(
          `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence) VALUES($1,'website','"https://www.example.org"','public_record',CURRENT_DATE,'Public site')`,
          [entityId],
        );
      });
      const source = Object.create(db) as DataSource;
      source.getRepository = (() => ({
        findOne: ({ where }: { where: { id: number; stakeKey: string } }) => {
          return actors[where.id - 1] === where.stakeKey
            ? { id: where.id, stakeKey: where.stakeKey }
            : null;
        },
      })) as never;
      const module = await Test.createTestingModule({
        imports: [EntityClaimsModule],
        providers: [JwtStrategy, ConfigService],
      })
        .overrideModule(EntityAwardsModule)
        .useModule(fakeEntityAwardsModule())
        .overrideModule(GatewayActionsModule)
        .useModule(fakeGatewayModule(fakeGateway()))
        .overrideProvider(ClaimMailService)
        .useValue({ send })
        .overrideProvider(ConfigService)
        .useValue(config)
        .overrideProvider(EntityReviewerPolicy)
        .useValue(new EntityReviewerPolicy(config, lists))
        .useMocker((token) =>
          token === getDataSourceToken()
            ? source
            : token === RuntimeConfigService
              ? { isEnabled: () => true }
              : undefined,
        )
        .compile();
      app = module.createNestApplication({ logger: false });
      configureSessionSecurity(app, origin);
      await app.init();
    });
    beforeEach(async () => {
      await db.query('DELETE FROM entity_messages');
      await db.query('DELETE FROM entity_claims');
      await db.query('DELETE FROM entity_claim_codes');
      await db.query('UPDATE entities SET approved_claim_count=0');
      await cool();
      deliveries.length = 0;
      send.mockClear();
      lists.preview = [actors[0]];
    });
    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      if (admin) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });

    it('authenticates writes, hides reviewer routes, and never derives identity from request fields', async () => {
      await http()
        .post('/entities/claim-test/claims/code')
        .set('Origin', origin)
        .expect(401);
      const anon = await http()
        .get('/entities/claim-test/me?stakeKey=forged')
        .expect(200);
      expect(anon.body).toEqual({
        state: 'not_signed_in',
        claimPending: false,
      });
      expect(anon.headers['cache-control']).toBe('no-store');
      await post('/entities/claim-test/claims/code')
        .set('Origin', 'https://evil.example')
        .expect(403);
      await http()
        .get('/entities/claim-test/me')
        .set('Cookie', cookies(1, { stakeKey: actors[2] }))
        .expect(200)
        .expect((res) => expect(res.body.state).toBe('not_signed_in'));
      for (const url of [
        '/entity-review/claims',
        `/entity-review/claims/${randomUUID()}`,
      ]) {
        await http().get(url).expect(404);
        const denied = await http()
          .get(url)
          .set('Cookie', cookies(1))
          .expect(404);
        expect(denied.headers['cache-control']).toBe('no-store');
      }
      await post(`/entity-review/claims/${randomUUID()}/decide`)
        .send({ decision: 'approve' })
        .expect(404);
      await http()
        .get('/entities/not-real/me')
        .set('Cookie', cookies(1))
        .expect(404);
    });

    it('issues a stable session-bound code, refuses foreign evidence and serializes one open claim', async () => {
      const issued = await code();
      expect(issued).toMatch(/^1694-claim-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(await code()).toBe(issued);
      await post('/entities/claim-test/claims', 2)
        .send({ ...form, code: issued, stakeKey: actors[1] })
        .expect(400);
      await cool();
      const results = await Promise.all(
        [1, 2].map(() =>
          post('/entities/claim-test/claims').send({ ...form, code: issued }),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => [409, 429].includes(r.status))).toHaveLength(
        1,
      );
      expect(send).toHaveBeenCalledTimes(1);
      await post('/entities/claim-test/claims/code').expect(409);
      expect(
        await db.query('SELECT * FROM entity_claim_codes WHERE entity_id=$1', [
          entityId,
        ]),
      ).toHaveLength(0);
    });

    it('names domain errors, accepts a note only for no-domain entities, and rejects unauthorised or wallet-only proof', async () => {
      const issued = await code();
      for (const email of [
        'person@evil.org',
        'person@sub.example.org',
        'person@example.org.evil.org',
      ]) {
        await cool();
        const response = await post('/entities/claim-test/claims')
          .send({ ...form, email, code: issued })
          .expect(400);
        expect(response.body.issues[0].path).toBe('email');
      }
      await cool();
      await post('/entities/claim-test/claims')
        .send({ ...form, code: issued, authorised: false })
        .expect(400);
      await post('/entities/claim-test/claims')
        .send({ claimProof: {}, stakeKey: actors[1] })
        .expect(400);
      const noDomain = await code(2, 'no-domain');
      await post('/entities/no-domain/claims', 2)
        .send({ ...form, note: '', code: noDomain })
        .expect(400);
      await cool();
      await post('/entities/no-domain/claims', 2)
        .send({
          ...form,
          note: 'A community without its own domain',
          code: noDomain,
        })
        .expect(201);
    });

    it('keeps form data and tokens private, and shows reviewers a claim waiting for its email without letting them decide it', async () => {
      const details = await db.query(
        'SELECT * FROM entity_details WHERE entity_id=$1',
        [entityId],
      );
      const claim = await start();
      expect(claim).toMatchObject({
        state: 'submitted',
        emailConfirmedAt: null,
        reason: null,
      });
      expect(claim).not.toHaveProperty('token_hash');
      const stored = await db.query<{ token_hash: string }[]>(
        'SELECT token_hash FROM entity_claims WHERE id=$1',
        [claim.id],
      );
      expect(stored[0].token_hash).not.toBe(deliveries[0].token);
      expect(send).toHaveBeenCalledWith(
        form.email,
        'claim-test',
        claim.id,
        expect.any(String),
        'en',
      );
      const time: unknown = expect.any(String);
      const waiting = {
        id: claim.id,
        state: 'submitted',
        queueState: 'waiting_for_email',
        emailConfirmedAt: null,
        emailLinkSentAt: time,
        emailLinkExpiresAt: time,
        reviewStartedBy: null,
      };
      const list = await http()
        .get('/entity-review/claims')
        .set('Cookie', cookies(0))
        .expect(200);
      expect(list.body).toMatchObject({ data: [waiting], totalItems: 1 });
      const [row] = (list.body as { data: Array<Record<string, string>> }).data;
      expect(
        Date.parse(row.emailLinkExpiresAt) - Date.parse(row.emailLinkSentAt),
      ).toBe(24 * 60 * 60 * 1000);
      expect(
        (
          await http()
            .get(`/entity-review/claims/${claim.id}`)
            .set('Cookie', cookies(0))
            .expect(200)
        ).body,
      ).toMatchObject(waiting);
      const before = await db.query<unknown[]>(
        'SELECT state, review_started_at, review_started_by FROM entity_claims WHERE id=$1',
        [claim.id],
      );
      for (const [decision, extra] of [
        ['start_review', {}],
        ['approve', {}],
        ['decline', { reason: 'No code on the site.' }],
      ] as const)
        await decide(claim.id, decision, extra).expect(409);
      expect(
        await db.query(
          'SELECT state, review_started_at, review_started_by FROM entity_claims WHERE id=$1',
          [claim.id],
        ),
      ).toEqual(before);
      expect(await db.query('SELECT id FROM entity_messages')).toEqual([]);
      expect(
        await db.query(
          `SELECT id FROM entity_review_audit WHERE details->>'claimId'=$1`,
          [claim.id],
        ),
      ).toEqual([]);
      await http()
        .get(`/entity-claims/${claim.id}`)
        .set('Cookie', cookies(2))
        .expect(404);
      await post(`/entity-claims/${claim.id}/resend`, 2).expect(404);
      expect(
        (
          await http()
            .get('/entities/claim-test/me')
            .set('Cookie', cookies(2))
            .expect(200)
        ).body,
      ).toEqual({ state: 'no_claim', claimPending: false });
      expect(
        await db.query('SELECT * FROM entity_details WHERE entity_id=$1', [
          entityId,
        ]),
      ).toEqual(details);
      const own = await http()
        .get('/entities/claim-test/me')
        .set('Cookie', cookies(1))
        .expect(200);
      expect(own.body).toMatchObject({
        state: 'claim',
        claim: { id: claim.id, email: form.email },
      });
      expect(own.headers['cache-control']).toBe('no-store');
    });

    it('confirms once, expires, binds to a claim and replaces the token only on successful resend', async () => {
      const claim = await start();
      const first = deliveries[0].token;
      await http()
        .post(`/entity-claims/${randomUUID()}/confirm`)
        .set('Origin', origin)
        .send({ token: first })
        .expect(400);
      await db.query(
        "UPDATE entity_claims SET token_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
        [claim.id],
      );
      await http()
        .post(`/entity-claims/${claim.id}/confirm`)
        .set('Origin', origin)
        .send({ token: first })
        .expect(400);
      await post(`/entity-claims/${claim.id}/resend`).expect(429);
      await cool();
      await post(`/entity-claims/${claim.id}/resend`).expect(200);
      await http()
        .post(`/entity-claims/${claim.id}/confirm`)
        .set('Origin', origin)
        .send({ token: first })
        .expect(400);
      const second = deliveries.at(-1).token;
      const attempts = await Promise.all(
        [1, 2].map(() =>
          http()
            .post(`/entity-claims/${claim.id}/confirm`)
            .set('Origin', origin)
            .send({ token: second }),
        ),
      );
      expect(attempts.map((r) => r.status).sort()).toEqual([200, 400]);
      const queue = await http()
        .get('/entity-review/claims')
        .set('Cookie', cookies(0))
        .expect(200);
      expect(queue.body).toMatchObject({
        totalItems: 1,
        currentPage: 1,
        itemsPerPage: 24,
        totalPages: 1,
      });
      expect(queue.body.data).toHaveLength(1);
      expect(
        (await http().get('/entities/claim-test/me').expect(200)).body,
      ).toEqual({ state: 'not_signed_in', claimPending: true });
    });

    it('supports submitted → in review → approved and two independent managers', async () => {
      const first = await start();
      await confirm(first.id);
      await decide(first.id, 'start_review')
        .expect(200)
        .expect((r) => expect(r.body.state).toBe('in_review'));
      // A decided claim has left the queue, so it carries no queue state.
      await decide(first.id, 'approve')
        .expect(200)
        .expect((r) =>
          expect(r.body).toMatchObject({
            state: 'approved',
            queueState: null,
            reviewStartedBy: actors[0],
          }),
        );
      expect(
        (
          await http()
            .get(`/entity-review/claims/${first.id}`)
            .set('Cookie', cookies(0))
            .expect(200)
        ).body.queueState,
      ).toBeNull();
      const own = await http()
        .get('/entities/claim-test/me')
        .set('Cookie', cookies(1))
        .expect(200);
      expect(own.body).toMatchObject({
        state: 'manager',
        claim: {
          state: 'approved',
          emailConfirmedAt: expect.any(String),
          reviewStartedAt: expect.any(String),
          decidedAt: expect.any(String),
        },
      });
      expect(
        (
          await http()
            .get('/entities/claim-test/me')
            .set('Cookie', cookies(2))
            .expect(200)
        ).body,
      ).toEqual({ state: 'managed_by_another', claimPending: false });
      const second = await start(2, 'claim-test', { locale: 'ja' });
      await confirm(second.id);
      await decide(second.id, 'start_review').expect(200);
      await decide(second.id, 'approve').expect(200);
      expect(
        (
          await http()
            .get('/entities/claim-test/me')
            .set('Cookie', cookies(2))
            .expect(200)
        ).body.state,
      ).toBe('manager');
      expect(
        (
          await http()
            .get('/entities/unrelated/me')
            .set('Cookie', cookies(1))
            .expect(200)
        ).body.state,
      ).toBe('no_claim');
      expect(
        (
          await db.query(
            'SELECT approved_claim_count,status FROM entities WHERE id=$1',
            [entityId],
          )
        )[0],
      ).toEqual({ approved_claim_count: 2, status: 'claimed' });
      await decide(second.id, 'approve').expect(409);
      const messages = await db.query<
        {
          template_key: string;
          recipient_reference: string;
          locale: string;
          template_values: Record<string, unknown>;
        }[]
      >(
        'SELECT template_key, recipient_reference, locale, template_values FROM entity_messages ORDER BY created_at, id',
      );
      expect(
        messages.map((row) => [row.template_key, row.recipient_reference]),
      ).toEqual([
        ['claim_review_started', first.id],
        ['claim_approved', first.id],
        ['someone_asked', first.id],
        ['claim_review_started', second.id],
        ['claim_approved', second.id],
        ['second_manager_approved', first.id],
      ]);
      expect(JSON.stringify(messages)).not.toContain(actors[0]);
      expect(
        messages.find((row) => row.recipient_reference === second.id)?.locale,
      ).toBe('ja');

      const publicRows = await db.query(ENTITY_RECORD_SQL, [
        entityId,
        publicEntityChanges,
        100,
        0,
      ]);
      expect(publicRows[0].data.slice(0, 2)).toEqual([
        expect.objectContaining({
          key: 'second_manager_approved',
          params: {},
          author: 'Lido Nation',
        }),
        expect.objectContaining({
          key: 'claim_approved',
          params: {},
          author: 'Lido Nation',
        }),
      ]);
      expect(JSON.stringify(publicRows)).not.toContain('Private Person');
      expect(JSON.stringify(publicRows)).not.toContain(actors[0]);
    });

    it('declines with a private reason and date, permits retry and never reveals rejection to visitors', async () => {
      const claim = await start();
      await confirm(claim.id);
      await decide(claim.id, 'decline').expect(422);
      await decide(claim.id, 'decline', { reason: ' ' }).expect(422);
      await decide(claim.id, 'decline', { reason: 7 }).expect(400);
      await decide(claim.id, 'start_review').expect(200);
      await decide(claim.id, 'decline', {
        reason: 'The site did not publish your code.',
      }).expect(200);
      const own = await http()
        .get('/entities/claim-test/me')
        .set('Cookie', cookies(1))
        .expect(200);
      expect(own.body.claim).toMatchObject({
        state: 'declined',
        reason: 'The site did not publish your code.',
        decidedAt: expect.any(String),
      });
      const [declined] = await db.query<
        { locale: string; template_values: Record<string, string> }[]
      >(
        "SELECT locale, template_values FROM entity_messages WHERE template_key='claim_declined' AND recipient_reference=$1",
        [claim.id],
      );
      expect(declined).toEqual({
        locale: 'en',
        template_values: {
          date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          reason: 'The site did not publish your code.',
          profileUrl: 'https://preview.1694.io/en/entities/claim-test',
          disputeUrl: 'https://preview.1694.io/en/entities/claim-test/dispute',
        },
      });
      expect(
        (await http().get('/entities/claim-test/me').expect(200)).body,
      ).toEqual({ state: 'not_signed_in', claimPending: false });
      await cool();
      expect((await start()).id).not.toBe(claim.id);
    });

    it('rolls back the decision, count, Record and audit when the outbox insert fails', async () => {
      const claim = await start();
      await confirm(claim.id);
      await decide(claim.id, 'start_review').expect(200);
      await db.query('DELETE FROM entity_messages');
      const before = await db.query(
        'SELECT * FROM entity_records WHERE entity_id=$1',
        [entityId],
      );
      await db.query(
        `CREATE FUNCTION fail_claim_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test audit failure'; END $$; CREATE TRIGGER fail_claim_audit AFTER INSERT ON entity_messages FOR EACH ROW EXECUTE FUNCTION fail_claim_audit()`,
      );
      try {
        await decide(claim.id, 'approve').expect(500);
      } finally {
        await db.query(
          'DROP TRIGGER fail_claim_audit ON entity_messages; DROP FUNCTION fail_claim_audit()',
        );
      }
      expect(
        (
          await db.query('SELECT state FROM entity_claims WHERE id=$1', [
            claim.id,
          ])
        )[0].state,
      ).toBe('in_review');
      expect(
        (
          await db.query(
            'SELECT approved_claim_count FROM entities WHERE id=$1',
            [entityId],
          )
        )[0].approved_claim_count,
      ).toBe(0);
      expect(
        await db.query('SELECT * FROM entity_records WHERE entity_id=$1', [
          entityId,
        ]),
      ).toEqual(before);
      expect(await db.query('SELECT id FROM entity_messages')).toEqual([]);
      expect(
        await db.query(
          `SELECT decision FROM entity_review_audit WHERE details->>'claimId'=$1`,
          [claim.id],
        ),
      ).toEqual([{ decision: 'claim_start_review' }]);
    });

    it('limits concurrent email resends and code issuance across replicas; SMTP failure leaves no open claim', async () => {
      const issued = await code();
      send.mockRejectedValueOnce(new Error('SMTP failed'));
      await post('/entities/claim-test/claims')
        .send({ ...form, code: issued })
        .expect(500);
      expect(await db.query('SELECT * FROM entity_claims')).toHaveLength(0);
      expect((await db.query('SELECT * FROM entity_claim_codes'))[0].code).toBe(
        issued,
      );
      await cool();
      const claim = await start();
      await cool();
      const attempts = await Promise.all(
        [1, 2].map(() => post(`/entity-claims/${claim.id}/resend`)),
      );
      expect(attempts.map((r) => r.status).sort()).toEqual([200, 429]);
      await cool();
      const results = await Promise.all(
        Array.from({ length: 7 }, () =>
          post('/entities/unrelated/claims/code', 3),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(5);
      expect(results.filter((r) => r.status === 429)).toHaveLength(2);
      await db.query(
        "UPDATE entity_claim_rate_event SET created_at=clock_timestamp()-interval '61 seconds'",
      );
      await post('/entities/unrelated/claims/code', 3).expect(201);
    });

    it('keeps the entity row unlocked while a submission waits on SMTP', async () => {
      const issued = await code();
      let release!: () => void;
      let entered!: () => void;
      const sending = new Promise<void>((resolve) => (entered = resolve));
      send.mockImplementationOnce(
        async (to: string, entity: string, id: string, token: string) => {
          entered();
          await new Promise<void>((resolve) => (release = resolve));
          deliveries.push({ to, entity, id, token });
        },
      );
      const pending = post('/entities/claim-test/claims')
        .send({ ...form, code: issued })
        .then((res) => res);
      await sending;
      try {
        await admin.transaction(async (m) => {
          await m.query(
            `SELECT id FROM "${schema}".entities WHERE id=$1 FOR UPDATE NOWAIT`,
            [entityId],
          );
        });
        expect(await code(2)).toMatch(/^1694-claim-/);
      } finally {
        release();
      }
      expect((await pending).status).toBe(201);
    });

    it('rejects expired issued codes and preserves the earlier confirmation after a failed resend', async () => {
      const issued = await code();
      await db.query(
        "UPDATE entity_claim_codes SET expires_at=clock_timestamp()-interval '1 second'",
      );
      await post('/entities/claim-test/claims')
        .send({ ...form, code: issued })
        .expect(400);
      await cool();
      const claim = await start();
      const token = deliveries.at(-1).token;
      await cool();
      send.mockRejectedValueOnce(new Error('synthetic SMTP failure'));
      await post(`/entity-claims/${claim.id}/resend`).expect(500);
      await http()
        .post(`/entity-claims/${claim.id}/confirm`)
        .set('Origin', origin)
        .send({ token })
        .expect(200);
      await post(`/entity-claims/${claim.id}/resend`).expect(429);
    });

    it('enforces simultaneous manager approvals and the one-approved-claim database constraint', async () => {
      const a = await start(1);
      const b = await start(2);
      await confirm(a.id);
      await confirm(b.id);
      await decide(a.id, 'start_review').expect(200);
      await decide(b.id, 'start_review').expect(200);
      await Promise.all([
        decide(a.id, 'approve').expect(200),
        decide(b.id, 'approve').expect(200),
      ]);
      const [row] = await db.query<{ approved_claim_count: number }[]>(
        'SELECT approved_claim_count FROM entities WHERE id=$1',
        [entityId],
      );
      expect(row.approved_claim_count).toBe(2);
      await post('/entities/claim-test/claims/code').expect(409);
      expect(
        (
          await http()
            .get('/entities/claim-test/me')
            .set('Cookie', cookies(1))
            .expect(200)
        ).body.state,
      ).toBe('manager');
    });

    it('keeps a decline reason equal to approval copy out of the public Record', async () => {
      const claim = await start();
      await confirm(claim.id);
      const [before] = await db.query<{ total: string }[]>(ENTITY_RECORD_SQL, [
        entityId,
        publicEntityChanges,
        100,
        0,
      ]);
      const recordsBefore = await db.query(
        'SELECT count(*) FROM entity_records',
      );
      await decide(claim.id, 'start_review').expect(200);
      await decide(claim.id, 'decline', { reason: 'Claim approved' }).expect(
        200,
      );
      const [after] = await db.query<{ total: string }[]>(ENTITY_RECORD_SQL, [
        entityId,
        publicEntityChanges,
        100,
        0,
      ]);
      expect(after.total).toBe(before.total);
      expect(await db.query('SELECT count(*) FROM entity_records')).toEqual(
        recordsBefore,
      );
      expect(
        await db.query(
          `SELECT decision,record_id FROM entity_review_audit WHERE details->>'claimId'=$1 ORDER BY id`,
          [claim.id],
        ),
      ).toEqual([
        { decision: 'claim_start_review', record_id: null },
        { decision: 'claim_decline', record_id: null },
      ]);
    });

    it('reverses and reapplies the claims migration without touching entity identities or public details', async () => {
      const before = await db.query(
        'SELECT * FROM entity_details ORDER BY entity_id,field',
      );
      await new EntityClaimEnded1796424600000().down(db as never);
      await new EntityReviewQueues1796424400000().down(db as never);
      await new EntityMessages1796424300000().down(db as never);
      await new EntityClaims1796422000000().down(db as never);
      const [absent] = await db.query<{ table: string | null }[]>(
        "SELECT to_regclass('entity_claims')::text AS table",
      );
      expect(absent.table).toBeNull();
      await new EntityClaims1796422000000().up(db as never);
      await new EntityMessages1796424300000().up(db as never);
      await new EntityReviewQueues1796424400000().up(db as never);
      await new EntityClaimEnded1796424600000().up(db as never);
      expect(
        await db.query('SELECT * FROM entity_details ORDER BY entity_id,field'),
      ).toEqual(before);
      expect(await code()).toMatch(/^1694-claim-/);
    });

    it('refuses Approve and Decline until a review is started, and any reviewer may decide one another started', async () => {
      lists.preview = [actors[0], actors[4]];
      const claim = await start();
      await confirm(claim.id);
      await decide(claim.id, 'approve').expect(409);
      await decide(claim.id, 'decline', { reason: 'Too early.' }).expect(409);
      expect(
        (
          await db.query<{ state: string }[]>(
            'SELECT state FROM entity_claims WHERE id=$1',
            [claim.id],
          )
        )[0].state,
      ).toBe('submitted');
      await decide(claim.id, 'start_review').expect(200);
      await decide(claim.id, 'start_review').expect(409);
      await post(`/entity-review/claims/${claim.id}/decide`, 4)
        .send({ decision: 'approve' })
        .expect(200);
      expect(
        await db.query(
          `SELECT reviewer_stake_address AS reviewer, decision FROM entity_review_audit WHERE details->>'claimId'=$1 ORDER BY id`,
          [claim.id],
        ),
      ).toEqual([
        { reviewer: actors[0], decision: 'claim_start_review' },
        { reviewer: actors[4], decision: 'claim_approve' },
      ]);
    });

    it('carries the entity, its managers and domain, and who started the review, to reviewers only', async () => {
      const manager = await start(2);
      await confirm(manager.id);
      await decide(manager.id, 'start_review').expect(200);
      await decide(manager.id, 'approve').expect(200);
      const claim = await start();
      await confirm(claim.id);
      await decide(claim.id, 'start_review').expect(200);
      const entity = {
        id: entityId,
        slug: 'claim-test',
        name: 'claim-test',
        kind: 'company',
        initials: 'CT',
        logo: null,
        managers: 1,
        domain: 'example.org',
      };
      const item = {
        id: claim.id,
        state: 'in_review',
        queueState: 'in_review',
        stakeKey: actors[1],
        reviewStartedBy: actors[0],
        emailLinkSentAt: null,
        emailLinkExpiresAt: null,
        entity,
      };
      const list = await http()
        .get('/entity-review/claims')
        .set('Cookie', cookies(0))
        .expect(200);
      expect((list.body as { data: unknown[] }).data).toEqual([
        expect.objectContaining(item),
      ]);
      expect(
        (
          await http()
            .get(`/entity-review/claims/${claim.id}`)
            .set('Cookie', cookies(0))
            .expect(200)
        ).body,
      ).toEqual(expect.objectContaining(item));
      const own = await http()
        .get(`/entity-claims/${claim.id}`)
        .set('Cookie', cookies(1))
        .expect(200);
      const me = await http()
        .get('/entities/claim-test/me')
        .set('Cookie', cookies(1))
        .expect(200);
      for (const body of [
        own.body as object,
        (me.body as { claim: object }).claim,
      ]) {
        expect(body).toMatchObject({ id: claim.id, state: 'in_review' });
        expect(JSON.stringify(body)).not.toContain(actors[0]);
        expect(body).not.toHaveProperty('reviewStartedBy');
        expect(body).not.toHaveProperty('entity');
      }
      expect(
        (
          await db.query<{ checked_domain: string | null }[]>(
            'SELECT checked_domain FROM entity_claims WHERE id=$1',
            [claim.id],
          )
        )[0].checked_domain,
      ).toBe('example.org');
      await cool();
      const noDomain = await start(1, 'no-domain', {
        email: 'person@elsewhere.example',
        note: 'We have no website.',
      });
      expect(
        (
          await db.query<{ checked_domain: string | null }[]>(
            'SELECT checked_domain FROM entity_claims WHERE id=$1',
            [noDomain.id],
          )
        )[0].checked_domain,
      ).toBeNull();
    });

    it('tells each manager, and only them, when a claim on their profile is confirmed', async () => {
      for (const i of [1, 2]) {
        const manager = await start(i);
        await confirm(manager.id);
        await decide(manager.id, 'start_review').expect(200);
        await decide(manager.id, 'approve').expect(200);
      }
      await db.query('DELETE FROM entity_messages');
      const records = await db.query<unknown[]>(
        'SELECT * FROM entity_records ORDER BY id',
      );
      const audit = await db.query<unknown[]>(
        'SELECT * FROM entity_review_audit ORDER BY id',
      );
      const managers = await db.query<{ id: string }[]>(
        "SELECT id::text FROM entity_claims WHERE state='approved' ORDER BY id",
      );
      const claim = await start(3);
      expect(await db.query('SELECT id FROM entity_messages')).toEqual([]);
      await confirm(claim.id);
      const messages = await db.query<
        { template_key: string; recipient_reference: string }[]
      >(
        'SELECT template_key, recipient_reference FROM entity_messages ORDER BY recipient_reference',
      );
      expect(messages).toEqual(
        managers.map(({ id }) => ({
          template_key: 'someone_asked',
          recipient_reference: id,
        })),
      );
      expect(
        await db.query('SELECT * FROM entity_records ORDER BY id'),
      ).toEqual(records);
      expect(
        await db.query('SELECT * FROM entity_review_audit ORDER BY id'),
      ).toEqual(audit);
    });

    it('removes reviewer access on the next request while its session remains valid', async () => {
      await http()
        .get('/entity-review/claims')
        .set('Cookie', cookies(0))
        .expect(200);
      lists.preview = [];
      await http()
        .get('/entity-review/claims')
        .set('Cookie', cookies(0))
        .expect(404);
    });
  },
);
