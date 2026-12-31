import { GithubRepositories1798509600000 } from '../src/migrations/1798509600000-GithubRepositories';
import { EntityWorkRequests1798610400000 } from '../src/migrations/1798610400000-EntityWorkRequests';
import { EntityAwardsModule } from '../src/entity-registry/entity-awards.module';
import { fakeEntityAwardsModule } from './entity-awards.fake';
import { EntityDRepLinks1798200838000 } from '../src/migrations/1798200838000-EntityDRepLinks';
import { EntityWorkRecords1798452000000 } from '../src/migrations/1798452000000-EntityWorkRecords';
import { EntityActionTies1796424700000 } from '../src/migrations/1796424700000-EntityActionTies';
import { EntityMessages1796424300000 } from '../src/migrations/1796424300000-EntityMessages';
import { EntityClaims1796422000000 } from '../src/migrations/1796422000000-EntityClaims';
import { EntityDisputes1796422000000 } from '../src/migrations/1796422000000-EntityDisputes';
import catalogue from '../src/entity-registry/data/public-record-2026-11-19.json';
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { bech32 } from 'bech32';
import { EntityReviewModule } from '../src/entity-review/entity-review.module';
import {
  readActionEntity,
  readDRepEntity,
} from '../src/entity-registry/entity-attribution.reader';
import { seedEntityCatalogue } from '../src/entity-registry/entity-registry.seed';
import { TIED_ACTIONS_SQL } from '../src/entity-wallet-links/entity-wallet-links.sql';
import { readPublicLinks } from '../src/entity-wallet-links/entity-wallet-links.public';
import { EntityDetails1796423000000 } from '../src/migrations/1796423000000-EntityDetails';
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
import { EntityTieRoles1797001008000 } from '../src/migrations/1797001008000-EntityTieRoles';
import {
  ENTITY_ACTIONS_SQL,
  ENTITY_RECORD_SQL,
} from '../src/entity-registry/entity-profile.sql';
import { publicEntityChanges } from '../src/entity-registry/entity-profile.contract';
import { canonicalActionId } from '../src/proposals/proposal-votes.service';
import { GatewayActionsModule } from '../src/governance/gateway-actions.module';
import {
  chainAction,
  fakeGateway,
  fakeGatewayModule,
} from './gateway-actions.fake';

const databaseUrl =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const stake = (n: number, network = 0) =>
  bech32.encode(
    network ? 'stake' : 'stake_test',
    bech32.toWords(
      Uint8Array.from([0xe0 | network, ...new Array<number>(28).fill(n)]),
    ),
  );
const drepBech32 = (bytes: Uint8Array) =>
  bech32.encode('drep', bech32.toWords(bytes));
const reviewer = stake(1),
  other = stake(2),
  manager = stake(3);
const id = 'ent_intersect';
const base = `/entity-review/entities/${id}/ties`;
const tie = {
  kind: 'action' as const,
  actionRef: `${'a'.repeat(64)}#0`,
  basis: 'Checked announcement',
};
const gateway = fakeGateway(
  [
    chainAction(tie.actionRef, {
      governance_type: 'treasury_withdrawals',
      submitted_at: '2026-11-02T00:00:00Z',
      return_address: manager,
    }),
  ],
  {
    [tie.actionRef]: {
      body: { title: ' Snapshot title ' },
      authors: [{ name: { '@value': 'Ada' } }, { name: 'Bob' }, { name: 24 }],
    },
  },
);
/** The gateway knows one DRep, in either spelling, and cannot answer for another. */
const drep = {
  id: drepBech32(Uint8Array.from([0x22, ...new Array<number>(28).fill(7)])),
  legacyId: drepBech32(new Uint8Array(28).fill(7)),
  unreadable: drepBech32(new Uint8Array(28).fill(9)),
};
const gatewayDReps = {
  canonicalId: (value: string) =>
    value === drep.unreadable
      ? Promise.reject(new ServiceUnavailableException())
      : Promise.resolve(
          [drep.id, drep.legacyId].includes(value) ? drep.id : null,
        ),
};
const proposal = {
  kind: 'proposal' as const,
  proposalSource: 'group/test/cycle/one',
  proposalId: 'p1',
  basis: 'Checked proposal',
};

describe.skipIf(!databaseUrl)(
  'entity review: HTTP sessions and PostgreSQL decisions',
  () => {
    let db: DataSource, admin: DataSource, app: INestApplication;
    const schema = `review_${randomUUID().replaceAll('-', '')}`;
    const config: Record<string, string> = {
      CARDANO_NETWORK: 'preview',
      JWT_SECRET: 'entity-review-test-only',
    };
    const lists = {
      mainnet: [] as string[],
      preview: [reviewer],
      preprod: [] as string[],
    };
    const signatures = new Map(
      [reviewer, other, manager].map((stakeKey, i) => [
        i + 1,
        { id: i + 1, stakeKey },
      ]),
    );
    const jwt = new JwtService({ secret: config.JWT_SECRET });
    const cookie = (stakeKey: string, id = 1, expiresIn = '1h') =>
      `${SESSION_COOKIE}=${jwt.sign({ sub: id, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: expiresIn as '1h' })}`;
    const http = () =>
      request
        .agent(app.getHttpServer() as Server)
        .set('Origin', 'https://preview.1694.io');
    const origin = 'https://preview.1694.io';
    const counts = async () => ({
      ties: await db.query<unknown[]>(
        'SELECT * FROM entity_governance_actions WHERE action_ref=$1',
        [tie.actionRef],
      ),
      records: await db.query<unknown[]>(
        "SELECT * FROM entity_records WHERE author='Lido Nation'",
      ),
      audit: await db.query<unknown[]>('SELECT * FROM entity_review_audit'),
    });
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: databaseUrl,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: databaseUrl,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      await db.transaction(async (m) => {
        await m.query(
          `CREATE TABLE funding_groups(slug text PRIMARY KEY,record jsonb NOT NULL DEFAULT '{}')`,
        );
        for (const slug of new Set(
          catalogue.entities.flatMap((e) => e.groups),
        )) {
          await m.query('INSERT INTO funding_groups VALUES($1)', [slug]);
        }
        await new EntityRegistry1796400000000().up(m as never);
        await new EntityMerges1796425500000().up(m as never);
        await new EntityReviewAudit1796421000000().up(m as never);
        await new EntityWalletLinks1796424000000().up(m as never);
        await new EntityRecordTemplates1796424200000().up(m as never);
        await new EntityClaims1796422000000().up(m as never);
        await new EntityDisputes1796422000000().up(m as never);
        await new EntityMessages1796424300000().up(m as never);
        await new EntityDetails1796423000000().up(m as never);
        await new EntityActionTies1796424700000().up(m as never);
        await new EntityActionTies1796424700000().down(m as never);
        await new EntityActionTies1796424700000().up(m as never);
        await new EntityTieRoles1797001008000().up(m as never);
        await new EntityDRepLinks1798200838000().up(m as never);
        await new EntityWorkRecords1798452000000().up(m as never);
        await new GithubRepositories1798509600000().up(m as never);
        await new EntityWorkRequests1798610400000().up(m as never);
        await new EntityWorkRequests1798610400000().down(m as never);
        await new EntityWorkRequests1798610400000().up(m as never);
        await m.query(
          'UPDATE entities SET approved_claim_count=1 WHERE id=$1',
          [id],
        );
      });
      await db.query(
        `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,decided_at)
        VALUES($1,$2,$3,'tie-claim','Manager','Director','manager@example.test','https://example.test',true,'approved',now(),now())`,
        [randomUUID(), id, manager],
      );
      const source = Object.create(db) as DataSource;
      source.getRepository = (() => ({
        findOne: vi.fn(
          ({ where }: { where: { id: number; stakeKey: string } }) => {
            const s = signatures.get(where.id);
            return s?.stakeKey === where.stakeKey ? s : null;
          },
        ),
      })) as never;
      const module = await Test.createTestingModule({
        imports: [EntityReviewModule],
        providers: [JwtStrategy, ConfigService],
      })
        .overrideModule(EntityAwardsModule)
        .useModule(
          fakeEntityAwardsModule({
            namesOf: () =>
              Promise.resolve({ named: () => null, nameOf: () => null }),
          }),
        )
        .overrideModule(GatewayActionsModule)
        .useModule(
          fakeGatewayModule(gateway, undefined, undefined, gatewayDReps),
        )
        .overrideProvider(EntityReviewerPolicy)
        .useValue(
          new EntityReviewerPolicy(
            { get: (key: string) => config[key] } as ConfigService,
            lists,
          ),
        )
        .overrideProvider(ConfigService)
        .useValue({ get: (key: string) => config[key] })
        .useMocker((token) =>
          token === getDataSourceToken() ? source : undefined,
        )
        .compile();
      app = module.createNestApplication({ logger: false });
      configureSessionSecurity(app, origin);
      await app.init();
    });
    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    it('conceals every route from visitors, ordinary accounts, managers and invalid sessions, even malformed input', async () => {
      for (const session of [
        undefined,
        cookie(other, 2),
        cookie(manager, 3),
        cookie(reviewer, 1, '-1s'),
        cookie(reviewer, 99),
        'bad-cookie',
      ]) {
        for (const method of ['get', 'post', 'delete'] as const) {
          const call = http()[method](base);
          if (session) call.set('Cookie', session);
          if (method !== 'get')
            call.send({ nonsense: 'not validated before authorization' });
          const denied = await call
            .expect(404)
            .expect('Cache-Control', 'no-store');
          // Same body Nest sends for a route that does not exist.
          expect(denied.body).toEqual({
            message: `Cannot ${method.toUpperCase()} ${base}`,
            error: 'Not Found',
            statusCode: 404,
          });
        }
      }
      const unrouted = await http().get(`${base}/absent`).expect(404);
      expect(unrouted.body).toEqual({
        message: `Cannot GET ${base}/absent`,
        error: 'Not Found',
        statusCode: 404,
      });
    });
    it('checks the live list, canonical spelling and network on each request without changing the JWT', async () => {
      const session = cookie(reviewer);
      await http().get(base).set('Cookie', session).expect(200);
      // The strategy has validated this session; canonical matching is independent of spelling.
      signatures.set(1, { id: 1, stakeKey: reviewer.toUpperCase() });
      await http()
        .get(base)
        .set('Cookie', cookie(reviewer.toUpperCase()))
        .expect(200);
      signatures.set(1, { id: 1, stakeKey: reviewer });
      lists.preview = [];
      await http().get(base).set('Cookie', session).expect(404);
      lists.preview = [reviewer];
      config.CARDANO_NETWORK = 'preprod';
      await http().get(base).set('Cookie', session).expect(404);
      config.CARDANO_NETWORK = 'unknown';
      await http().get(base).set('Cookie', session).expect(404);
      config.CARDANO_NETWORK = 'preview';
    });
    it('accepts a private manager request and supports one reviewer decision', async () => {
      const path = '/entities/intersect/tie-requests';
      const queue = '/entity-review/ties';
      const input = {
        actionId: canonicalActionId(tie.actionRef),
        statement: 'Please check this',
        evidenceUrl: 'https://example.test/evidence',
      };
      const send = (payload: typeof input, session = cookie(manager, 3)) =>
        http().post(path).set('Cookie', session).send(payload);
      await http().post(path).send(input).expect(401);
      await send(input, cookie(other, 2)).expect(404);
      for (const evidenceUrl of ['http://example.test', 'our report'])
        await send({ ...input, evidenceUrl }).expect(400);
      await send({ ...input, actionId: `${'f'.repeat(64)}#0` }).expect(404);
      const before = await counts();
      const submissions = await Promise.all([send(input), send(input)]);
      expect(submissions.map((r) => r.status).sort()).toEqual([201, 409]);
      const requestId = (
        submissions.find((r) => r.status === 201)?.body as { id: string }
      ).id;
      await send(input).expect(409);
      await send(input).expect(409);
      await send(input).expect(429);
      expect(await counts()).toEqual(before);
      await http().get(queue).set('Cookie', cookie(manager, 3)).expect(404);
      const detail = await http()
        .get(`${queue}/${requestId}`)
        .set('Cookie', cookie(reviewer))
        .expect(200);
      expect(detail.body).toMatchObject({
        id: requestId,
        statement: input.statement,
        evidenceUrl: input.evidenceUrl,
        action: {
          id: input.actionId,
          title: ' Snapshot title ',
          authors: ['Ada', 'Bob'],
          tiedEntities: [],
        },
        chain: { linkInForce: false },
      });
      const [old, unrelated] = await db.query<{ id: string }[]>(
        `INSERT INTO entity_tie_requests(entity_id,claim_id,network,action_ref,statement,submitted_at)
        SELECT $1,id,x.network,x.ref,'Fixture',timestamp '2026-01-01' FROM entity_claims
        CROSS JOIN (VALUES('preview',$2),('preprod',$3)) x(network,ref) WHERE stake_key=$4 RETURNING id`,
        [id, `${'b'.repeat(64)}#0`, tie.actionRef, manager],
      );
      const list = await http()
        .get(queue)
        .set('Cookie', cookie(reviewer))
        .expect(200)
        .expect('Cache-Control', 'no-store');
      expect((list.body as Array<{ id: string }>).map((r) => r.id)).toEqual([
        old.id,
        requestId,
      ]);
      await http()
        .get(`${queue}/${unrelated.id}`)
        .set('Cookie', cookie(reviewer))
        .expect(404);
      await http()
        .get('/entity-review/queues')
        .set('Cookie', cookie(reviewer))
        .expect(200)
        .expect((res) => {
          expect(res.body).toMatchObject({ ties: 2, total: 2 });
        });
      await http()
        .get('/entity-review/entities?q=Intersect')
        .set('Cookie', cookie(reviewer))
        .expect(200)
        .expect((res) => {
          expect(res.body).toMatchObject({
            data: expect.arrayContaining([
              expect.objectContaining({
                waiting: { ties: 2, claims: 0, changes: 0 },
              }),
            ]),
          });
        });
      await db.query('DELETE FROM entity_tie_requests WHERE id IN ($1,$2)', [
        old.id,
        unrelated.id,
      ]);
      const decide = (body: { decision: string; reason?: string }) =>
        http()
          .post(`${queue}/${requestId}/decision`)
          .set('Cookie', cookie(reviewer))
          .send(body);
      await decide({ decision: 'refuse' }).expect(422);
      await decide({
        decision: 'refuse',
        reason: 'No evidence of authorship',
      }).expect(200);
      await decide({ decision: 'tie' }).expect(404);
      expect(
        await db.query(
          `SELECT decision,reason,record_id FROM entity_review_audit WHERE decision='tie_refused'`,
        ),
      ).toEqual([
        {
          decision: 'tie_refused',
          reason: 'No evidence of authorship',
          record_id: null,
        },
      ]);
      expect(await counts()).toMatchObject({
        ties: before.ties,
        records: before.records,
      });
      expect(
        await db.query(
          `SELECT template_key,template_values FROM entity_messages ORDER BY id`,
        ),
      ).toEqual([
        {
          template_key: 'tie_refused',
          template_values: {
            title: 'Snapshot title',
            reason: 'No evidence of authorship',
          },
        },
      ]);
    });
    it('takes requests about work from managers only, and shows them to reviewers only', async () => {
      const path = '/entities/intersect/tie-requests';
      const input = {
        kind: 'suggest_work',
        work: {
          kind: 'github_repository',
          address: 'https://github.com/IntersectMBO/Plutus',
        },
        evidenceUrl: 'https://example.test/evidence',
      };
      await db.query('DELETE FROM entity_claim_rate_event');
      const github = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(() =>
          Promise.resolve(new Response('', { status: 200 })),
        );
      const send = (payload: object, session = cookie(manager, 3)) =>
        http().post(path).set('Cookie', session).send(payload);
      await http().post(path).send(input).expect(401);
      await send(input, cookie(other, 2)).expect(404);
      for (const bad of [
        { ...input, evidenceUrl: undefined },
        { ...input, evidenceUrl: 'our report' },
        { ...input, evidenceUrl: 'http://example.test' },
        { ...input, kind: 'other' },
        { ...input, extra: true },
        { ...input, kind: 'report_link', work: { kind: 'other', ref: 'a/b' } },
      ])
        await send(bad).expect(400);
      expect(github).not.toHaveBeenCalled();
      const refused = await send({
        ...input,
        work: { ...input.work, address: 'https://example.test/a/b' },
      }).expect(422);
      expect(refused.body).toMatchObject({
        message: expect.stringContaining('GitHub repository'),
      });
      const { body } = await send(input).expect(201);
      github.mockRestore();
      expect(body).toEqual({
        id: expect.any(String),
        kind: 'suggest_work',
        submittedAt: expect.any(String),
      });
      const queue = '/entity-review/ties';
      await http().get(queue).set('Cookie', cookie(manager, 3)).expect(404);
      await http()
        .get('/entity-review/queues')
        .set('Cookie', cookie(reviewer))
        .expect(200)
        .expect((res) => expect(res.body).toMatchObject({ ties: 1 }));
      const decision = (session: string) =>
        http()
          .post(`${queue}/${body.id}/decision`)
          .set('Cookie', session)
          .send({ decision: 'refuse', reason: 'Not theirs' });
      await decision(cookie(manager, 3)).expect(404);
      await decision(cookie(reviewer)).expect(200, { recordId: null });
      await db.query('DELETE FROM entity_messages');
      await db.query('DELETE FROM entity_claim_rate_event');
    });
    it('retires direct action writes but preserves proposal decisions and their audit', async () => {
      for (const method of ['post', 'delete'] as const) {
        await http()
          [method](base)
          .set('Cookie', cookie(reviewer))
          .send(tie)
          .expect(400);
        await http()
          [method](base)
          .set('Cookie', cookie(reviewer))
          .send({ ...proposal, basis: '  ' })
          .expect(400);
      }
      await http()
        .post(base)
        .set('Cookie', cookie(reviewer))
        .send({ ...proposal, network: 'mainnet', reviewer: other })
        .expect(200);
      await http()
        .post(base)
        .set('Cookie', cookie(reviewer))
        .send(proposal)
        .expect(409);
      const list = await http()
        .get(base)
        .set('Cookie', cookie(reviewer))
        .expect(200);
      expect(list.body).toMatchObject({
        data: expect.arrayContaining([
          {
            kind: 'proposal',
            proposalSource: proposal.proposalSource,
            proposalId: proposal.proposalId,
            basis: 'lido_nation',
            recordedOn: expect.any(String),
          },
        ]),
      });
      await db.query(
        `INSERT INTO entity_work_items(entity_id,kind,ref,basis,recorded_on,evidence)
        VALUES($1,'leaderboard_app','example','public_record','2026-12-29','Own site')`,
        [id],
      );
      await db.query(
        `INSERT INTO entity_work_links(entity_id,kind,ref,network,award_source,award_id,status,basis,recorded_on,evidence)
        VALUES($1,'leaderboard_app','example','preview',$2,$3,'suggested','public_record','2026-12-29','Own report')`,
        [id, proposal.proposalSource, proposal.proposalId],
      );
      await http()
        .delete(base)
        .set('Cookie', cookie(reviewer))
        .send(proposal)
        .expect(200);
      expect(await db.query('SELECT 1 FROM entity_work_links')).toEqual([]);
      await http()
        .delete(base)
        .set('Cookie', cookie(reviewer))
        .send(proposal)
        .expect(404);
      expect(
        await db.query(
          `SELECT decision,reviewer_stake_address,reason,network FROM entity_review_audit WHERE decision LIKE 'proposal_%' ORDER BY id`,
        ),
      ).toEqual([
        {
          decision: 'proposal_tied',
          reviewer_stake_address: reviewer,
          reason: proposal.basis,
          network: 'preview',
        },
        {
          decision: 'proposal_untied',
          reviewer_stake_address: reviewer,
          reason: proposal.basis,
          network: 'preview',
        },
      ]);
      await expect(
        db.query("UPDATE entity_review_audit SET reason='redacted'"),
      ).rejects.toThrow('append-only');
      await http()
        .get('/entity-review/entities/ent_missing/ties')
        .set('Cookie', cookie(reviewer))
        .expect(404);
    });
    it('lets only a reviewer link a DRep, with evidence, to one entity, and keeps an unlinked one out of later imports', async () => {
      const path = `/entity-review/entities/${id}/dreps`;
      const input = {
        drepId: drep.legacyId,
        statement: 'Its own site gives this DRep ID',
        evidenceUrl: 'https://example.test/drep',
      };
      const post = (url: string, body: object, session = cookie(reviewer)) =>
        http().post(url).set('Cookie', session).send(body);
      const entity = (network: string, drepId = drep.id) =>
        readDRepEntity(db, network, drepId);

      await http().post(path).send(input).expect(404);
      await post(path, input, cookie(other, 2)).expect(404);
      await post(path, input, cookie(manager, 3)).expect(404);
      for (const invalid of [
        { ...input, evidenceUrl: undefined },
        { ...input, evidenceUrl: 'http://example.test/drep' },
        { ...input, evidenceUrl: 'https://user:pass@example.test/drep' },
        { ...input, statement: '  ' },
        { ...input, drepId: 'drep_always_abstain' },
        { ...input, network: 'mainnet' },
      ])
        await post(path, invalid).expect(400);
      await post(path, { ...input, drepId: drepBech32(new Uint8Array(28)) })
        .expect(404)
        .expect('Cache-Control', 'no-store');
      await post(path, { ...input, drepId: drep.unreadable }).expect(503);
      expect(await entity('preview')).toBeNull();

      const attempts = await Promise.all([
        post(path, input),
        post('/entity-review/entities/ent_amaru/dreps', input),
      ]);
      expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
      const holder = attempts[0].status === 200 ? id : 'ent_amaru';
      const slug = holder.slice('ent_'.length);
      const held = `/entity-review/entities/${holder}/dreps`;
      expect(await entity('preview')).toMatchObject({ slug });
      expect(await entity('preview', drep.legacyId)).toMatchObject({ slug });
      expect(await entity('mainnet')).toBeNull();
      const page = await http()
        .get(`/entity-review/entities/${slug}`)
        .set('Cookie', cookie(reviewer))
        .expect(200);
      expect(page.body).toMatchObject({
        dreps: [
          {
            id: drep.id,
            basis: 'lido_nation',
            evidence: `${input.statement}\n${input.evidenceUrl}`,
          },
        ],
      });

      const unlink = `${held}/${drep.id}/unlink`;
      const reason = { reason: 'The site no longer names it' };
      await post(unlink, {}).expect(422);
      await post(unlink, reason, cookie(manager, 3)).expect(404);
      await post(unlink, reason).expect(200);
      await post(unlink, reason).expect(404);
      expect(await entity('preview')).toBeNull();

      const known = catalogue.entities.find((e) => e.id === holder);
      const link = {
        network: 'preview' as const,
        drepId: drep.id,
        basis: 'public_record' as const,
        recordedOn: '2026-12-24',
        evidence: 'Its own site',
      };
      const imported = (version: string) =>
        seedEntityCatalogue(db, {
          version,
          entities: [{ ...known, actions: [], groups: [], dreps: [link] }],
        });
      expect((await imported('drep-after-unlink')).tiesAdded).toBe(0);
      expect(await entity('preview')).toBeNull();
      await post(held, input).expect(200);
      // Unlinking accepts the older spelling too, and records the stored ID.
      await post(`${held}/${drep.legacyId}/unlink`, reason).expect(200);

      const records = await db.query<{ change: string; params: unknown }[]>(
        `SELECT change,params FROM entity_records WHERE entity_id=$1 AND change LIKE 'drep_%' ORDER BY id`,
        [holder],
      );
      expect(records).toEqual([
        { change: 'drep_linked', params: { drepId: drep.id } },
        { change: 'drep_unlinked', params: { drepId: drep.id, ...reason } },
        { change: 'drep_linked', params: { drepId: drep.id } },
        { change: 'drep_unlinked', params: { drepId: drep.id, ...reason } },
      ]);
      expect(
        await db.query(
          `SELECT decision,reason,details FROM entity_review_audit WHERE decision LIKE 'drep_%' ORDER BY id LIMIT 1`,
        ),
      ).toEqual([
        {
          decision: 'drep_linked',
          reason: input.statement,
          details: {
            kind: 'drep',
            drepId: drep.id,
            evidenceUrl: input.evidenceUrl,
          },
        },
      ]);
    });
    it('serializes queue decisions, preserves wallet links on untie and restores only through a new review', async () => {
      await db.query(
        `DELETE FROM entity_claim_rate_event WHERE kind='tie_request'`,
      );
      const path = '/entities/intersect/tie-requests';
      const queue = '/entity-review/ties';
      const untie = `/entity-review/entities/${id}/actions/${encodeURIComponent(tie.actionRef)}/untie`;
      const submit = () =>
        http()
          .post(path)
          .set('Cookie', cookie(manager, 3))
          .send({ actionId: tie.actionRef, statement: 'Private statement' });
      const decision = (requestId: string) => `${queue}/${requestId}/decision`;
      const approve = (requestId: string) =>
        http()
          .post(decision(requestId))
          .set('Cookie', cookie(reviewer))
          .send({ decision: 'tie' });
      const opened = await submit().expect(201);
      const requestId = (opened.body as { id: string }).id;
      await http()
        .get(path)
        .set('Cookie', cookie(manager, 3))
        .expect(200)
        .expect((res) => {
          expect(res.body).toEqual([
            {
              id: requestId,
              submittedAt: expect.any(String),
              action: expect.objectContaining({ ref: tie.actionRef }),
            },
          ]);
        });
      for (const endpoint of [queue, `${queue}/${requestId}`])
        await http().get(endpoint).set('Cookie', cookie(other, 2)).expect(404);
      for (const endpoint of [decision(requestId), untie])
        await http()
          .post(endpoint)
          .set('Cookie', cookie(other, 2))
          .send({})
          .expect(404);
      const before = await counts();
      await db.query(`CREATE FUNCTION refuse_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced audit failure'; END $$;
        CREATE TRIGGER refuse_audit BEFORE INSERT ON entity_review_audit FOR EACH ROW EXECUTE FUNCTION refuse_audit()`);
      try {
        await approve(requestId).expect(500);
        expect(await counts()).toEqual(before);
      } finally {
        await db.query(
          'DROP TRIGGER refuse_audit ON entity_review_audit; DROP FUNCTION refuse_audit()',
        );
      }
      const responses = await Promise.all([
        approve(requestId),
        approve(requestId),
      ]);
      expect(responses.map((r) => r.status).sort()).toEqual([200, 404]);
      expect(
        await readActionEntity(db, 'preview', tie.actionRef),
      ).toMatchObject({ slug: 'intersect', tie: { basis: 'lido_nation' } });
      await submit().expect(409);
      const readProfileActions = async () => {
        const [row] = await db.query<{ data: unknown[] }[]>(
          ENTITY_ACTIONS_SQL,
          [id, 'preview', 100, 0],
        );
        return row.data;
      };
      expect(await readProfileActions()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: tie.actionRef, basis: 'lido_nation' }),
        ]),
      );
      expect(
        await db.query(
          `SELECT template_key,template_values FROM entity_messages WHERE template_key='action_tied'`,
        ),
      ).toEqual([
        {
          template_key: 'action_tied',
          template_values: { title: 'Snapshot title' },
        },
      ]);
      await db.query(
        `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence) VALUES($1,'preprod',$2,'public_record',CURRENT_DATE,'fixture')`,
        [id, tie.actionRef],
      );
      const attempt = randomUUID();
      await db.query(
        `INSERT INTO entity_wallet_link_attempts(id,entity_id,network,action_ref,stake_address,issued_to,issued_at,expires_at,state,decided_at)
        VALUES($1,$2,'preview',$3,$4,$4,now(),now()+interval '1 minute','proved',now())`,
        [attempt, id, tie.actionRef, manager],
      );
      await db.query(
        `INSERT INTO entity_wallet_links(id,entity_id,network,action_ref,stake_address,address_kind,state,method,proved_at,attempt_id)
        VALUES($1,$2,'preview',$3,$4,'key','linked','signed_message',now(),$5)`,
        [randomUUID(), id, tie.actionRef, manager, attempt],
      );
      await db.query(
        `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,decided_at)
        VALUES($1,$2,$3,'second-tie-claim','Second manager','Director','second@example.test','https://example.test',true,'approved',now(),now())`,
        [randomUUID(), id, other],
      );
      await http()
        .post(untie)
        .set('Cookie', cookie(reviewer))
        .send({ reason: '  ' })
        .expect(422);
      const reason = 'Not supported by the evidence';
      const importer = db.createQueryRunner();
      await importer.connect();
      await importer.startTransaction('REPEATABLE READ');
      try {
        // Establish a snapshot that predates the untie.
        await importer.query('SELECT id FROM entities WHERE id=$1', [id]);
        await http()
          .post(untie)
          .set('Cookie', cookie(reviewer))
          .send({ reason })
          .expect(200);
        await expect(
          importer.query(
            `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
          VALUES($1,'preview',$2,'public_record',CURRENT_DATE,'stale reader') ON CONFLICT DO NOTHING`,
            [id, tie.actionRef],
          ),
        ).rejects.toMatchObject({ driverError: { code: '40001' } });
      } finally {
        await importer.rollbackTransaction();
        await importer.release();
      }
      expect(await readActionEntity(db, 'preview', tie.actionRef)).toBeNull();
      expect(await readProfileActions()).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: tie.actionRef }),
        ]),
      );
      expect(
        await readActionEntity(db, 'preprod', tie.actionRef),
      ).toMatchObject({ tie: { basis: 'public_record' } });
      expect(
        await db.query(TIED_ACTIONS_SQL, [id, 'preview', tie.actionRef]),
      ).toEqual([]);
      expect(await readPublicLinks(db, id, 'preview', gateway)).toHaveLength(1);
      const lookup = await http()
        .get('/entity-review/entities/intersect')
        .set('Cookie', cookie(reviewer))
        .expect(200);
      expect(lookup.body).toMatchObject({
        untiedActions: [
          {
            ref: tie.actionRef,
            id: canonicalActionId(tie.actionRef),
            title: ' Snapshot title ',
            reason,
            untiedAt: expect.any(String),
          },
        ],
      });
      for (const basis of ['public_record', 'action_metadata', 'lido_nation'])
        await expect(
          db.query(
            `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
        VALUES($1,'preview',$2,$3,CURRENT_DATE,'fixture')`,
            [id, tie.actionRef, basis],
          ),
        ).rejects.toThrow('This action was untied');
      const intersect = catalogue.entities.find((e) => e.id === id);
      expect(intersect).toBeDefined();
      // The import adds missing ties to an existing entity but skips one a reviewer untied; the
      // trigger checked above stops any other writer from restoring it.
      const replay = await seedEntityCatalogue(db, {
        version: 'tie-replay',
        entities: [
          {
            ...intersect,
            actions: [
              {
                network: 'preview',
                actionRef: tie.actionRef,
                basis: 'action_metadata',
                recordedOn: '2026-11-19',
                evidence: 'fixture',
              },
            ],
          },
        ],
      });
      expect(replay).toEqual({ created: 0, tiesAdded: 0 });
      expect(await readActionEntity(db, 'preview', tie.actionRef)).toBeNull();
      const [record] = await db.query<Array<{ data: unknown[] }>>(
        ENTITY_RECORD_SQL,
        [id, [...publicEntityChanges], 100, 0],
      );
      expect(record.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            key: 'action_tied',
            params: { title: 'Snapshot title' },
            author: 'Lido Nation',
          }),
          expect.objectContaining({
            key: 'action_untied',
            params: { title: 'Snapshot title', reason },
            author: 'Lido Nation',
          }),
        ]),
      );
      expect(JSON.stringify(record)).not.toContain('Private statement');
      const messages = await db.query<unknown[]>(
        `SELECT recipient_email,template_values FROM entity_messages WHERE template_key='action_untied' ORDER BY recipient_email`,
      );
      expect(messages).toEqual(
        ['manager@example.test', 'second@example.test'].map((email) => ({
          recipient_email: email,
          template_values: {
            title: 'Snapshot title',
            reason,
            date: expect.any(String),
          },
        })),
      );
      const reopened = await submit().expect(201);
      const next = (reopened.body as { id: string }).id;
      const detail = await http()
        .get(`${queue}/${next}`)
        .set('Cookie', cookie(reviewer))
        .expect(200);
      expect(detail.body).toMatchObject({
        action: {
          kind: 'treasury-withdrawal',
          submittedAt: '2026-11-02T00:00:00.000Z',
        },
        chain: { returnAddress: manager, linkInForce: true },
      });
      await approve(next).expect(200);
      expect(
        await readActionEntity(db, 'preview', tie.actionRef),
      ).toMatchObject({ tie: { basis: 'lido_nation' } });
      expect(
        await db.query(
          'SELECT * FROM entity_untied_actions WHERE entity_id=$1 AND network=$2 AND action_ref=$3',
          [id, 'preview', tie.actionRef],
        ),
      ).toEqual([]);
    });
    it('refuses to roll back the template schema after snapshots have been recorded', async () => {
      const runner = db.createQueryRunner();
      try {
        await expect(
          new EntityRecordTemplates1796424200000().down(runner),
        ).rejects.toThrow('roll forward to preserve history');
        await expect(
          new EntityActionTies1796424700000().down(runner),
        ).rejects.toThrow('roll forward to preserve history');
      } finally {
        await runner.release();
      }
    });
    it('the original audit migration down removes only private review storage and up recreates it', async () => {
      const records = await db.query<unknown[]>(
        'SELECT * FROM entity_records ORDER BY id',
      );
      await new EntityReviewAudit1796421000000().down(db.createQueryRunner());
      expect(
        await db.query<unknown[]>('SELECT * FROM entity_records ORDER BY id'),
      ).toEqual(records);
      await new EntityReviewAudit1796421000000().up(db.createQueryRunner());
    });
  },
);
