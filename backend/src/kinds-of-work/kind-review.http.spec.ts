import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import {
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { bech32 } from 'bech32';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fakeEntityAwardsModule } from '../../test/entity-awards.fake';
import {
  chainAction,
  fakeGateway,
  fakeGatewayModule,
} from '../../test/gateway-actions.fake';
import {
  createTreasuryTables,
  loadTreasuryLedger,
} from '../../test/treasury-ledger';
import { EntityReviewerPolicy } from '../auth/entity-reviewer.policy';
import {
  configureSessionSecurity,
  SESSION_COOKIE,
} from '../auth/session-cookie';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import { EntityAwardsModule } from '../entity-registry/entity-awards.module';
import type { ReviewQueueCounts } from '../entity-review/entity-review.contract';
import { EntityReviewModule } from '../entity-review/entity-review.module';
import { canonicalActionId } from '../governance/action-id';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityReviewAudit1796421000000 } from '../migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../migrations/1796422000000-EntityClaims';
import { EntityDisputes1796422000000 } from '../migrations/1796422000000-EntityDisputes';
import { EntityDetails1796423000000 } from '../migrations/1796423000000-EntityDetails';
import { EntityWalletLinks1796424000000 } from '../migrations/1796424000000-EntityWalletLinks';
import { EntityRecordTemplates1796424200000 } from '../migrations/1796424200000-EntityRecordTemplates';
import { EntityMessages1796424300000 } from '../migrations/1796424300000-EntityMessages';
import { EntityReviewQueues1796424400000 } from '../migrations/1796424400000-EntityReviewQueues';
import { EntityClaimEnded1796424600000 } from '../migrations/1796424600000-EntityClaimEnded';
import { EntityActionTies1796424700000 } from '../migrations/1796424700000-EntityActionTies';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import record from './data/kinds-of-work-2027-01-01.json';
import {
  workItemId,
  type KindReviewDetail,
  type KindReviewPage,
  type WorkKey,
} from './kinds-of-work.contract';
import { readKindOfWork } from './kinds-of-work.reader';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const stake = (n: number) =>
  bech32.encode(
    'stake',
    bech32.toWords(Uint8Array.from([0xe1, ...new Array<number>(28).fill(n)])),
  );
const [reviewer, second, visitor] = [stake(1), stake(2), stake(3)];
const origin = 'https://www.1694.io';
const key = (subject: string, ref: string, instanceId: string = null) =>
  ({ subject, ref, instanceId }) as WorkKey;
const dingo = key(
  'project',
  record.entries.find((e) => !e.reviewer).ref,
  record.entries.find((e) => !e.reviewer).instanceId,
);
const named = (ref: string) =>
  key(
    'project',
    ref,
    record.entries.find((entry) => entry.ref === ref).instanceId,
  );
/** Its ID has commas and brackets. */
const builders = named('EC-0013(1,2,7)-25');
const mithril = key(
  'action',
  record.entries.find((e) => e.subject === 'action').ref,
);
const newAction = key('action', `${'b'.repeat(64)}#1`);
const closed = `${'c'.repeat(64)}#0`;
const budget = key('proposal', '69a1b2c3d4e5f60718293a4b');

describe.skipIf(!url)('the kinds of work queue (#941, Postgres)', () => {
  const schema = `kind_review_${randomUUID().replaceAll('-', '')}`;
  const accounts = [reviewer, second, visitor];
  const config = new ConfigService({
    CARDANO_NETWORK: 'mainnet',
    JWT_SECRET: 'kinds-test-only',
  });
  const jwt = new JwtService({ secret: 'kinds-test-only' });
  let admin: DataSource, db: DataSource, app: INestApplication;
  let down = false;

  const http = (
    method: 'get' | 'post',
    path = '',
    stakeKey: string | null = reviewer,
  ) => {
    const call = request(app.getHttpServer() as Server)
      [method](`/entity-review/kinds${path}`)
      .set('Origin', origin);
    return stakeKey
      ? call.set(
          'Cookie',
          `${SESSION_COOKIE}=${jwt.sign({ sub: accounts.indexOf(stakeKey) + 1, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`,
        )
      : call;
  };
  const path = (item: WorkKey) => `/${encodeURIComponent(workItemId(item))}`;
  const read = async (item: WorkKey) =>
    (await http('get', path(item)).expect(200)).body as KindReviewDetail;
  const list = async (query = '?pageSize=100') =>
    (await http('get', query).expect(200)).body as KindReviewPage;
  const decide = (item: WorkKey, input: object, stakeKey = reviewer) =>
    http('post', `${path(item)}/decision`, stakeKey).send({
      note: 'Most of the money pays for this.',
      revision: null,
      ...input,
    });
  const published = (item: WorkKey) => readKindOfWork(db, 'mainnet', item);
  const counts = async () =>
    (
      await request(app.getHttpServer() as Server)
        .get('/entity-review/queues')
        .set('Cookie', http('get').get('Cookie'))
        .expect(200)
    ).body as ReviewQueueCounts;

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.transaction(async ({ queryRunner }) => {
      for (const migration of [
        FundingGroups1796175000000,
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
        EntityMerges1796425500000,
        BudgetUpstreamStorage1797001009000,
      ])
        await new migration().up(queryRunner);
    });
    await createTreasuryTables(db);
    await loadTreasuryLedger(db);
    const withdrawal = (ref: string, over = {}) =>
      chainAction(ref, { governance_type: 'treasury_withdrawals', ...over });
    const gateway = fakeGateway(
      [
        withdrawal(mithril.ref),
        withdrawal(newAction.ref, { submitted_at: '2026-12-30T00:00:00Z' }),
        withdrawal(closed, { enacted_epoch: 600 }),
        chainAction(`${'e'.repeat(64)}#0`),
      ],
      {
        [newAction.ref]: {
          body: { title: 'A new request', abstract: 'It asks for ada.' },
        },
      },
    );
    const listActions = gateway.listActions.bind(gateway);
    gateway.listActions = (filter) =>
      down
        ? Promise.reject(new ServiceUnavailableException('test'))
        : listActions(filter);
    const source = Object.create(db) as DataSource;
    source.getRepository = (() => ({
      findOne: ({ where }: { where: { id: number; stakeKey: string } }) =>
        accounts[where.id - 1] === where.stakeKey
          ? { id: where.id, stakeKey: where.stakeKey }
          : null,
    })) as never;
    const module = await Test.createTestingModule({
      imports: [EntityReviewModule],
      providers: [JwtStrategy, ConfigService],
    })
      .overrideModule(EntityAwardsModule)
      .useModule(fakeEntityAwardsModule())
      .overrideModule(GatewayActionsModule)
      .useModule(fakeGatewayModule(gateway))
      .overrideProvider(ConfigService)
      .useValue(config)
      .overrideProvider(EntityReviewerPolicy)
      .useValue(
        new EntityReviewerPolicy(config, {
          mainnet: [reviewer, second],
          preview: [],
          preprod: [],
        }),
      )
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
    if (db?.isInitialized) await db.destroy();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.destroy();
  });
  beforeEach(async () => {
    down = false;
    // The table refuses a delete, so each test starts from the loaded file alone.
    await db.query(`
      ALTER TABLE treasury_kinds_of_work DISABLE TRIGGER USER;
      DELETE FROM treasury_kinds_of_work WHERE file IS NULL;
      ALTER TABLE treasury_kinds_of_work ENABLE TRIGGER USER`);
  });

  it('answers 404 to a visitor and to an account off the list, as on the other queues', async () => {
    for (const stakeKey of [null, visitor])
      for (const call of [
        http('get', '', stakeKey),
        http('get', path(dingo), stakeKey),
        http('post', `${path(dingo)}/decision`, stakeKey).send({}),
      ])
        await call.expect(404).expect('Cache-Control', 'no-store');
  });

  it('lists all 68 tracked projects and the open requests, those nobody confirmed first', async () => {
    const { data, totalItems } = await list();
    expect(totalItems).toBe(70);
    const projects = data.filter(({ subject }) => subject === 'project');
    expect(projects).toHaveLength(68);
    expect(
      projects.filter(({ current }) => !current).map(({ id }) => id),
    ).toEqual([workItemId(dingo)]);
    for (const test of ['EX-000-01', 'EX-000-02', '12345'])
      expect(projects.map(({ ref }) => ref)).not.toContain(test);
    const waiting = data.slice(0, 2).map(({ id }) => id);
    expect(waiting.sort()).toEqual(
      [workItemId(newAction), workItemId(dingo)].sort(),
    );
    expect(data.slice(2).every(({ current }) => current)).toBe(true);
    const order = data.slice(2).map(({ appearedAt }) => appearedAt);
    expect(order).toEqual([...order].sort());
    expect(data.find(({ id }) => id === workItemId(newAction))).toMatchObject({
      title: 'A new request',
      appearedAt: '2026-12-30T00:00:00Z',
      current: null,
      suggestion: null,
    });
    const paged = await list('?page=2&pageSize=60');
    expect(paged.data).toHaveLength(10);
    expect(paged.totalPages).toBe(2);
  });

  it('counts what waits, and keeps the other queues when the gateway is down', async () => {
    const all = await counts();
    expect(all.kinds).toBe(2);
    expect(all.total).toBe(2 + all.treasury);
    down = true;
    expect(await counts()).toMatchObject({ kinds: null, total: 0 });
    await http('get').expect(503);
    // A project needs no answer from the gateway.
    await http('get', path(dingo)).expect(200);
  });

  it('shows what a project or request is for, and the actions behind it', async () => {
    expect(await read(newAction)).toMatchObject({
      title: 'A new request',
      description: 'It asks for ada.',
      actions: [canonicalActionId(newAction.ref)],
      revision: null,
      history: [],
    });
    const project = await read(builders);
    expect(project).toMatchObject({
      ref: 'EC-0013(1,2,7)-25',
      current: { kind: 'developer-tools', reviewer: 'Darlington' },
      suggestion: null,
      history: [{ kind: 'developer-tools' }],
    });
    expect(project.revision).toBe(project.current.id);
    expect(project.actions).not.toEqual([]);
    expect((await read(dingo)).actions).not.toEqual([]);
  });

  it('publishes a confirmed suggestion, never a suggestion alone', async () => {
    expect((await read(dingo)).suggestion).toMatchObject({
      kind: 'core-protocol',
      reviewer: null,
    });
    expect(await published(dingo)).toBeNull();
    const { body } = await decide(dingo, { kind: 'core-protocol' }).expect(200);
    expect(body).toMatchObject({
      current: {
        kind: 'core-protocol',
        reviewer,
        reviewedOn: new Date().toISOString().slice(0, 10),
        note: 'Most of the money pays for this.',
      },
      suggestion: null,
    });
    expect(await published(dingo)).toBe('core-protocol');
    expect((await counts()).kinds).toBe(1);
  });

  it('keeps the earlier kind when one is changed, and refuses a change to a kind the reviewer has not seen', async () => {
    const { revision } = await read(builders);
    await decide(
      builders,
      { kind: 'grant-programmes', revision },
      second,
    ).expect(200);
    await decide(builders, { kind: 'other', revision }).expect(409);
    expect(await published(builders)).toBe('grant-programmes');
    expect((await read(builders)).history).toMatchObject([
      { kind: 'grant-programmes', reviewer: second },
      { kind: 'developer-tools', reviewer: 'Darlington' },
    ]);
  });

  it('saves only one of two decisions made at once', async () => {
    const answers = await Promise.all([
      decide(newAction, { kind: 'research' }),
      decide(newAction, { kind: 'markets' }, second),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  });

  it('refuses a kind off the list, a missing note, and anything that is not a project or open request', async () => {
    await decide(dingo, { kind: 'marketing' }).expect(400);
    await decide(dingo, { kind: 'other', note: ' ' }).expect(422);
    for (const item of [
      key('action', closed),
      key('proposal', 'unknown'),
      key('project', 'EX-000-01', builders.instanceId),
      key('project', builders.ref, '0'.repeat(56)),
    ])
      await decide(item, { kind: 'other' }).expect(404);
    await http('get', '/nonsense').expect(400);
    expect(await published(dingo)).toBeNull();
  });

  it('still lists a request after its vote, once it has a kind', async () => {
    await db.query(
      `INSERT INTO treasury_kinds_of_work(network,subject,ref,kind,note,reviewer,reviewed_on)
       VALUES('mainnet','action',$1,'markets','Read.','Someone','2027-01-02')`,
      [closed],
    );
    const { totalItems } = await list();
    expect(totalItems).toBe(71);
    const { revision } = await read(key('action', closed));
    await decide(key('action', closed), { kind: 'other', revision }).expect(
      200,
    );
  });

  it('has the proposals of a budget cycle only while the cycle is open', async () => {
    const [{ group, cycle }] = await db.query<
      { group: string; cycle: string }[]
    >(
      `SELECT c.group_slug AS "group",c.slug AS cycle FROM funding_cycles c JOIN funding_groups g ON g.slug=c.group_slug
       WHERE g.record->'mechanism'->>'kind'='drep-poll' ORDER BY c.start_date DESC LIMIT 1`,
    );
    await db.query(
      `INSERT INTO budget_upstream_source(group_slug,cycle_slug,module_vote_slug,last_success_at) VALUES($1,$2,'vote',now())`,
      [group, cycle],
    );
    for (const [id, withdrawn] of [
      [budget.ref, false],
      ['69a1b2c3d4e5f60718293a4c', true],
    ])
      await db.query(
        `INSERT INTO budget_upstream_proposal(group_slug,cycle_slug,module_proposal_id,payload,read_at,withdrawn)
         VALUES($1,$2,$3,$4,now(),$5)`,
        [
          group,
          cycle,
          id,
          JSON.stringify({
            module: { title: 'A budget proposal', summary: 'For a library.' },
          }),
          withdrawn,
        ],
      );
    const state = (value: string) =>
      db.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{state}',to_jsonb($3::text)) WHERE group_slug=$1 AND slug=$2`,
        [group, cycle, value],
      );
    await state('closed');
    expect((await list()).totalItems).toBe(70);
    await state('open');
    expect((await list()).totalItems).toBe(71);
    expect(await read(budget)).toMatchObject({
      title: 'A budget proposal',
      description: 'For a library.',
      appearedAt: null,
      actions: [],
    });
    await decide(budget, { kind: 'developer-tools' }).expect(200);
    expect(await published(budget)).toBe('developer-tools');
  });
});
