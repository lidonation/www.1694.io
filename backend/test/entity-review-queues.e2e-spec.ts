import { EntityWorkRequests1798610400000 } from '../src/migrations/1798610400000-EntityWorkRequests';
import { EntityAwardsModule } from '../src/entity-registry/entity-awards.module';
import { fakeEntityAwardsModule } from './entity-awards.fake';
import { RuntimeConfigService } from '../src/runtime-config/runtime-config.service';
import { EntityActionTies1796424700000 } from '../src/migrations/1796424700000-EntityActionTies';
import { EntityClaimEnded1796424600000 } from '../src/migrations/1796424600000-EntityClaimEnded';
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
import catalogue from '../src/entity-registry/data/public-record-2026-11-19.json';
import { EntityReviewModule } from '../src/entity-review/entity-review.module';
import { EntityClaimsModule } from '../src/entity-claims/entity-claims.module';
import { EntityDisputesModule } from '../src/entity-disputes/entity-disputes.module';
import { EntityDetailsModule } from '../src/entity-details/entity-details.module';
import { ClaimMailService } from '../src/entity-claims/claim-mail.service';
import { PrivateUploadStore } from '../src/attachment/private-upload.store';
import { GatewayActionsModule } from '../src/governance/gateway-actions.module';
import { fakeGateway, fakeGatewayModule } from './gateway-actions.fake';
import { EntityReviewerPolicy } from '../src/auth/entity-reviewer.policy';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import {
  configureSessionSecurity,
  SESSION_COOKIE,
} from '../src/auth/session-cookie';
import type { ReviewQueueCounts } from '../src/entity-review/entity-review.contract';
import { EntityRegistry1796400000000 } from '../src/migrations/1796400000000-EntityRegistry';
import { EntityReviewAudit1796421000000 } from '../src/migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../src/migrations/1796422000000-EntityClaims';
import { EntityDisputes1796422000000 } from '../src/migrations/1796422000000-EntityDisputes';
import { EntityDetails1796423000000 } from '../src/migrations/1796423000000-EntityDetails';
import { EntityWalletLinks1796424000000 } from '../src/migrations/1796424000000-EntityWalletLinks';
import { EntityRecordTemplates1796424200000 } from '../src/migrations/1796424200000-EntityRecordTemplates';
import { EntityMessages1796424300000 } from '../src/migrations/1796424300000-EntityMessages';
import { EntityReviewQueues1796424400000 } from '../src/migrations/1796424400000-EntityReviewQueues';

const databaseUrl =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const stake = (n: number) =>
  bech32.encode(
    'stake_test',
    bech32.toWords(Uint8Array.from([0xe0, ...new Array<number>(28).fill(n)])),
  );
const [reviewer, visitor, manager] = [stake(1), stake(2), stake(3)];
const origin = 'https://preview.1694.io';

describe.skipIf(!databaseUrl)('the review queues’ counts', () => {
  let db: DataSource, admin: DataSource, app: INestApplication;
  const schema = `queues_${randomUUID().replaceAll('-', '')}`;
  const config = new ConfigService({
    CARDANO_NETWORK: 'preview',
    JWT_SECRET: 'queues-test-only',
  });
  const accounts = [reviewer, visitor, manager];
  const jwt = new JwtService({ secret: 'queues-test-only' });
  const cookie = (stakeKey: string) =>
    `${SESSION_COOKIE}=${jwt.sign({ sub: accounts.indexOf(stakeKey) + 1, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`;
  const http = () => request(app.getHttpServer() as Server);
  const get = (path: string, stakeKey = reviewer) =>
    http().get(path).set('Cookie', cookie(stakeKey));
  const claim = (
    entity: string,
    stakeKey: string,
    state: string,
    confirmed = true,
  ) =>
    db.query(
      `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,review_started_at,decided_at,token_hash,token_expires_at)
       VALUES($1,$2,$3,$4,'Person','Director','person@example.org','https://example.org/code',true,$5,
         ${confirmed ? 'now()' : 'NULL'},
         CASE WHEN $5 IN ('in_review','approved') THEN now() END,
         CASE WHEN $5 IN ('approved','declined') THEN now() END,
         ${confirmed ? 'NULL' : "'hash'"},${confirmed ? 'NULL' : "now()+interval '1 day'"})`,
      [randomUUID(), entity, stakeKey, randomUUID(), state],
    );
  const dispute = (entity: string, network: string, closed = false) =>
    db.query(
      `INSERT INTO entity_disputes(reference,entity_id,network,subject,text,email,state,closed_at,outcome,closed_with_change)
       VALUES($1,$2,$3,'other','Wrong.','person@example.org',$4,$5,$6,$7)`,
      [
        `dsp_${randomUUID()}`,
        entity,
        network,
        closed ? 'closed' : 'open',
        closed ? new Date() : null,
        closed ? 'Checked.' : null,
        closed ? false : null,
      ],
    );
  const change = (entity: string, field: string, state = 'pending') =>
    db.query(
      `INSERT INTO entity_detail_changes(id,entity_id,field,old_value,new_value,submitted_by,state,decided_at)
       VALUES($1,$2,$3,NULL,'"New"'::jsonb,$4,$5,CASE WHEN $5='pending' THEN NULL ELSE now() END)`,
      [randomUUID(), entity, field, manager, state],
    );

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
      await m.query('CREATE TABLE funding_groups(slug text PRIMARY KEY)');
      for (const slug of new Set(catalogue.entities.flatMap((e) => e.groups)))
        await m.query('INSERT INTO funding_groups VALUES($1)', [slug]);
      for (const migration of [
        EntityRegistry1796400000000,
        EntityReviewAudit1796421000000,
        EntityClaims1796422000000,
        EntityDisputes1796422000000,
        EntityDetails1796423000000,
        EntityWalletLinks1796424000000,
        EntityRecordTemplates1796424200000,
        EntityMessages1796424300000,
        EntityReviewQueues1796424400000,
        EntityClaimEnded1796424600000,
        EntityActionTies1796424700000,
        EntityWorkRequests1798610400000,
      ])
        await new migration().up(m as never);
    });
    const source = Object.create(db) as DataSource;
    source.getRepository = (() => ({
      findOne: ({ where }: { where: { id: number; stakeKey: string } }) =>
        accounts[where.id - 1] === where.stakeKey
          ? { id: where.id, stakeKey: where.stakeKey }
          : null,
    })) as never;
    const module = await Test.createTestingModule({
      imports: [
        EntityReviewModule,
        EntityClaimsModule,
        EntityDisputesModule,
        EntityDetailsModule,
      ],
      providers: [JwtStrategy, ConfigService],
    })
      .overrideModule(EntityAwardsModule)
      .useModule(fakeEntityAwardsModule())
      .overrideModule(GatewayActionsModule)
      .useModule(fakeGatewayModule(fakeGateway()))
      .overrideProvider(ClaimMailService)
      .useValue({ send: () => Promise.resolve() })
      .overrideProvider(PrivateUploadStore)
      .useValue({})
      .overrideProvider(ConfigService)
      .useValue(config)
      .overrideProvider(EntityReviewerPolicy)
      .useValue(
        new EntityReviewerPolicy(config, {
          mainnet: [],
          preview: [reviewer],
          preprod: [],
        }),
      )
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
  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('answers 404 to a visitor, a signed-in account and a manager', async () => {
    await claim('ent_intersect', manager, 'approved');
    for (const call of [
      http().get('/entity-review/queues'),
      get('/entity-review/queues', visitor),
      get('/entity-review/queues', manager),
    ])
      await call.expect(404).expect('Cache-Control', 'no-store');
  });

  it('counts what waits in each queue, as the lists show it', async () => {
    const [first, second] = catalogue.entities.map((e) => e.id);
    await claim(first, stake(10), 'submitted', false);
    await claim(first, stake(11), 'submitted');
    await claim(second, stake(12), 'in_review');
    await claim(second, stake(13), 'declined');
    await dispute(first, 'preview');
    await dispute(second, 'preview');
    await dispute(second, 'preview', true);
    await dispute(first, 'mainnet');
    await change(first, 'name');
    await change(first, 'website');
    await change(second, 'logo');
    await change(second, 'name', 'approved');
    const response = await get('/entity-review/queues')
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const counts = response.body as ReviewQueueCounts;
    expect(counts).toEqual({
      claims: 3,
      disputes: 2,
      changes: 2,
      plutus: 0,
      ties: 0,
      treasury: 0,
      kinds: 0,
      total: 7,
    });
    const claims = (await get('/entity-review/claims').expect(200)).body as {
      totalItems: number;
    };
    const disputes = (await get('/entity-review/disputes').expect(200))
      .body as { data: unknown[] };
    const changes = (await get('/entity-review/details').expect(200)).body as {
      totalItems: number;
    };
    expect({
      claims: claims.totalItems,
      disputes: disputes.data.length,
      changes: changes.totalItems,
    }).toEqual({ claims: 3, disputes: 2, changes: 2 });
  });
});
