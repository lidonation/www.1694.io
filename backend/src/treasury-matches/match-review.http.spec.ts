import { EntityAwardsModule } from '../entity-registry/entity-awards.module';
import { fakeEntityAwardsModule } from '../../test/entity-awards.fake';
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
import {
  chainAction,
  fakeGateway,
  fakeGatewayModule,
} from '../../test/gateway-actions.fake';
import { EntityReviewerPolicy } from '../auth/entity-reviewer.policy';
import {
  configureSessionSecurity,
  SESSION_COOKIE,
} from '../auth/session-cookie';
import { JwtStrategy } from '../auth/strategies/jwt.strategy';
import type { ReviewQueueCounts } from '../entity-review/entity-review.contract';
import { EntityReviewModule } from '../entity-review/entity-review.module';
import catalogue from '../entity-registry/data/public-record-2026-11-19.json';
import { canonicalActionId } from '../governance/action-id';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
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
import { TreasuryActionMatches1798380000000 } from '../migrations/1798380000000-TreasuryActionMatches';
import { TreasuryMatchHistory1798400000000 } from '../migrations/1798400000000-TreasuryMatchHistory';
import { TreasuryVendorReview1798856400000 } from '../migrations/1798856400000-TreasuryVendorReview';
import { readActionTracking } from './action-tracking.reader';
import type {
  MatchReviewDetail,
  MatchReviewPage,
} from './match-review.contract';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const stake = (n: number) =>
  bech32.encode(
    'stake',
    bech32.toWords(Uint8Array.from([0xe1, ...new Array<number>(28).fill(n)])),
  );
const [reviewer, second, visitor] = [stake(1), stake(2), stake(3)];
const origin = 'https://www.1694.io';
const instance = '1'.repeat(56);
const otherInstance = '2'.repeat(56);
const matchedRef = `${'a'.repeat(64)}#0`;
const older = `${'c'.repeat(64)}#0`;
const newer = `${'b'.repeat(64)}#1`;
const open = `${'d'.repeat(64)}#0`;

const withdrawal = (ref: string, enacted_epoch: number | null) =>
  chainAction(ref, {
    governance_type: 'treasury_withdrawals',
    enacted_epoch,
  });

describe.skipIf(!url)('the treasury match queue (#878, Postgres)', () => {
  const schema = `match_review_${randomUUID().replaceAll('-', '')}`;
  const accounts = [reviewer, second, visitor];
  const config = new ConfigService({
    CARDANO_NETWORK: 'mainnet',
    JWT_SECRET: 'matches-test-only',
  });
  const jwt = new JwtService({ secret: 'matches-test-only' });
  let admin: DataSource, db: DataSource, app: INestApplication;
  let down = false;
  let factsDown = false;

  const http = (
    method: 'get' | 'post',
    path = '',
    stakeKey: string | null = reviewer,
  ) => {
    const call = request(app.getHttpServer() as Server)
      [method](`/entity-review/treasury-matches${path}`)
      .set('Origin', origin);
    return stakeKey
      ? call.set(
          'Cookie',
          `${SESSION_COOKIE}=${jwt.sign({ sub: accounts.indexOf(stakeKey) + 1, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`,
        )
      : call;
  };
  const item = (ref: string) => `/${canonicalActionId(ref)}`;
  const read = async (ref: string) =>
    (await http('get', item(ref)).expect(200)).body as MatchReviewDetail;
  const list = async (query = '') =>
    (await http('get', query).expect(200)).body as MatchReviewPage;
  const decide = async (
    ref: string,
    input: Record<string, unknown>,
    stakeKey = reviewer,
  ) =>
    http('post', `${item(ref)}/decision`, stakeKey).send({
      evidence: 'The payout transaction names this withdrawal.',
      revision: (await read(ref)).revision,
      ...input,
    });
  const project = (projectId: string, instanceId = instance) => ({
    instanceId,
    projectId,
  });
  const suggest = (ref: string, projectId: string) =>
    db.query(
      `INSERT INTO treasury_action_matches(network,action_ref,tracking,instance_id,project_id,vendor_entity_id,evidence)
       VALUES('mainnet',$1,'project',$2,$3,'ent_intersect','The titles match.')`,
      [ref, instance, projectId],
    );
  const publicState = async (ref: string) =>
    (await readActionTracking(db, 'mainnet', ref)).state;

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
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
        EntityMerges1796425500000,
      ])
        await new migration().up(m as never);
      // The imported matches have their own spec and name actions this gateway does not have.
      await new TreasuryActionMatches1798380000000().up({
        query: (sql: string, values?: unknown[]) =>
          values ? Promise.resolve() : m.query(sql),
      } as never);
      await new TreasuryMatchHistory1798400000000().up(m as never);
      await new TreasuryVendorReview1798856400000().up(m as never);
    });
    const actions = [
      withdrawal(newer, 610),
      withdrawal(matchedRef, 580),
      withdrawal(older, 600),
      withdrawal(open, null),
      chainAction(`${'e'.repeat(64)}#0`, { enacted_epoch: 590 }),
    ];
    const gateway = Object.assign(
      fakeGateway(actions, {
        [older]: { body: { title: 'Older withdrawal' } },
        [matchedRef]: { body: { title: 'Matched withdrawal' } },
      }),
      {
        withdrawals: () =>
          factsDown
            ? Promise.reject(new ServiceUnavailableException('test'))
            : Promise.resolve([
                {
                  address: 'stake1a',
                  amountLovelace: '1500000',
                  isScript: true,
                },
                {
                  address: 'stake1b',
                  amountLovelace: '500000',
                  isScript: false,
                },
              ]),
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
    factsDown = false;
    await db.query(`DELETE FROM treasury_action_matches`);
    await db.query(
      `INSERT INTO treasury_action_matches(network,action_ref,tracking,instance_id,project_id,vendor_entity_id,evidence,reviewer,reviewed_on)
       VALUES('mainnet',$1,'project',$2,'EC-0001-25','ent_intersect','Checked by hand.','1694.io research','2026-11-19')`,
      [matchedRef, instance],
    );
  });

  it('answers 404 to a visitor and to an account off the list, as on the other queues', async () => {
    for (const stakeKey of [null, visitor])
      for (const call of [
        http('get', '', stakeKey),
        http('get', item(older), stakeKey),
        http('post', `${item(older)}/decision`, stakeKey).send({}),
      ])
        await call.expect(404).expect('Cache-Control', 'no-store');
  });

  it('lists enacted withdrawals with no reviewed match first, oldest first, and leaves the rest out', async () => {
    await suggest(newer, 'CTW-26-0001');
    const { data, totalItems } = await list();
    expect(data.map((d) => d.ref)).toEqual([older, newer, matchedRef]);
    expect(totalItems).toBe(3);
    expect(data[0]).toMatchObject({
      title: 'Older withdrawal',
      amountLovelace: '2000000',
      matches: [],
      suggestions: [],
    });
    expect(data[1].suggestions).toMatchObject([
      { projectId: 'CTW-26-0001', reviewer: null },
    ]);
    const paged = await list('?page=2&pageSize=2');
    expect(paged.data.map((d) => d.ref)).toEqual([matchedRef]);
    expect(paged.totalPages).toBe(2);
  });

  it('counts only what waits, and keeps the other queues when the gateway is down', async () => {
    const counts = async () =>
      (
        await request(app.getHttpServer() as Server)
          .get('/entity-review/queues')
          .set('Cookie', http('get').get('Cookie'))
          .expect(200)
      ).body as ReviewQueueCounts;
    expect(await counts()).toMatchObject({ treasury: 2, total: 2 });
    down = true;
    expect(await counts()).toMatchObject({ treasury: null, total: 0 });
  });

  it('publishes a confirmed suggestion, never a suggestion alone', async () => {
    await suggest(older, 'CTW-26-0001');
    await suggest(older, 'CTW-26-0002');
    expect(await publicState(older)).toBe('unmatched');
    const response = await decide(older, {
      tracking: 'project',
      projects: [project('CTW-26-0001')],
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      matches: [
        {
          projectId: 'CTW-26-0001',
          vendorName: 'Intersect',
          reviewer,
          reviewedOn: new Date().toISOString().slice(0, 10),
          evidence: 'The payout transaction names this withdrawal.',
        },
      ],
      suggestions: [{ projectId: 'CTW-26-0002' }],
      history: [
        { reviewer, before: [], after: [{ projectId: 'CTW-26-0001' }] },
      ],
    });
    expect(
      (await readActionTracking(db, 'mainnet', older)).matches,
    ).toMatchObject([{ projectId: 'CTW-26-0001' }]);
  });

  it('replaces every reviewed row when the kind changes, and keeps what was replaced', async () => {
    await decide(older, {
      tracking: 'contract',
      instanceIds: [instance, otherInstance],
      evidence: 'Paid to the contracts, no project yet.',
    });
    expect(await publicState(older)).toBe('contract');
    await decide(older, {
      tracking: 'project',
      projects: [project('CTW-26-0001'), project('CTW-26-0002')],
    });
    const now = await read(older);
    expect(now.matches.map((m) => [m.tracking, m.projectId])).toEqual([
      ['project', 'CTW-26-0001'],
      ['project', 'CTW-26-0002'],
    ]);
    expect(now.history[0].before).toMatchObject([
      { tracking: 'contract', instanceId: instance },
      {
        tracking: 'contract',
        instanceId: otherInstance,
        evidence: 'Paid to the contracts, no project yet.',
        reviewer,
      },
    ]);
    await decide(older, { tracking: 'wallet' });
    expect(await publicState(older)).toBe('wallet');
    await expect(
      db.query('DELETE FROM treasury_action_match_changes'),
    ).rejects.toThrow('append-only');
  });

  it('answers with what was saved even when the gateway fails straight after', async () => {
    const { revision } = await read(older);
    factsDown = true;
    const response = await http('post', `${item(older)}/decision`).send({
      tracking: 'wallet',
      evidence: 'A key address.',
      revision,
    });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ matches: [{ tracking: 'wallet' }] });
    expect((response.body as MatchReviewDetail).revision).not.toBe(revision);
  });

  it('removes a match, so the withdrawal waits again', async () => {
    const response = await decide(matchedRef, {
      tracking: 'none',
      evidence: 'The project belongs to another withdrawal.',
    });
    expect(response.body).toMatchObject({
      matches: [],
      history: [
        {
          evidence: 'The project belongs to another withdrawal.',
          before: [{ projectId: 'EC-0001-25', reviewer: '1694.io research' }],
          after: [],
        },
      ],
    });
    expect(await publicState(matchedRef)).toBe('unmatched');
    expect((await list()).data[0].ref).toBe(matchedRef);
    const again = await decide(matchedRef, { tracking: 'none' });
    expect(again.status).toBe(422);
  });

  it('keeps the vendor of a project that stays', async () => {
    await decide(matchedRef, {
      tracking: 'project',
      projects: [project('EC-0001-25'), project('EC-0002-25')],
    });
    expect((await read(matchedRef)).matches.map((m) => m.vendorName)).toEqual([
      'Intersect',
      null,
    ]);
  });

  it('keeps the vendor of a removed match in the history', async () => {
    await decide(matchedRef, { tracking: 'none' });
    expect((await read(matchedRef)).history[0].before).toMatchObject([
      { projectId: 'EC-0001-25', vendorEntityId: 'ent_intersect' },
    ]);
  });

  it('does not call a renamed vendor a changed match', async () => {
    const { revision } = await read(matchedRef);
    const rename = (name: string) =>
      db.query(
        `UPDATE entity_details SET value=to_jsonb($1::text) WHERE entity_id='ent_intersect' AND field='name'`,
        [name],
      );
    await rename('Intersect MBO');
    try {
      const now = await read(matchedRef);
      expect(now.matches[0].vendorName).toBe('Intersect MBO');
      expect(now.revision).toBe(revision);
    } finally {
      await rename('Intersect');
    }
  });

  it('lets one of two reviewers deciding at once through, whole', async () => {
    const { revision } = await read(older);
    const answers = await Promise.all([
      decide(
        older,
        {
          tracking: 'project',
          projects: [project('CTW-26-0001'), project('CTW-26-0002')],
          revision,
        },
        reviewer,
      ),
      decide(older, { tracking: 'wallet', revision }, second),
    ]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    const { matches, history } = await read(older);
    expect([['CTW-26-0001', 'CTW-26-0002'], [null]]).toContainEqual(
      matches.map((m) => m.projectId),
    );
    expect(new Set(matches.map((m) => m.reviewer))).toEqual(
      new Set([history[0].reviewer]),
    );
  });

  it.each(['EX-000-01', 'EX-000-02', '12345'])(
    'refuses the test project %s in words, and changes nothing',
    async (projectId) => {
      const response = await decide(matchedRef, {
        tracking: 'project',
        projects: [project('EC-0002-25'), project(projectId)],
      });
      expect(response.status).toBe(422);
      expect((response.body as { message: string }).message).toMatch(
        /test projects on the Mainnet contracts/,
      );
      expect((await read(matchedRef)).matches.map((m) => m.projectId)).toEqual([
        'EC-0001-25',
      ]);
    },
  );

  it('refuses a project listed twice, and a decision without evidence', async () => {
    const twice = await decide(older, {
      tracking: 'project',
      projects: [project('CTW-26-0001'), project(' CTW-26-0001 ')],
    });
    expect(twice.status).toBe(422);
    expect((twice.body as { message: string }).message).toMatch(/twice/);
    const blank = await decide(older, { tracking: 'wallet', evidence: '  ' });
    expect(blank.status).toBe(422);
    expect(await publicState(older)).toBe('unmatched');
  });

  it('has no page for an action that is not an enacted withdrawal', async () => {
    for (const path of [item(open), item(`${'e'.repeat(64)}#0`), '/nonsense'])
      await http('get', path).expect(404);
  });

  describe('the vendor of a project (#940)', () => {
    const name = async (
      ref: string,
      input: Record<string, unknown>,
      stakeKey = reviewer,
    ) =>
      http('post', `${item(ref)}/vendor`, stakeKey).send({
        ...project('EC-0001-25'),
        vendor: 'amaru',
        evidence: 'The signed form names it.',
        revision: (await read(ref)).revision,
        ...input,
      });
    const publicVendors = async (ref: string) =>
      (await readActionTracking(db, 'mainnet', ref)).matches.map(
        (m) => m.vendor?.slug ?? null,
      );
    const today = new Date().toISOString().slice(0, 10);

    it('publishes a suggested vendor only once a reviewer accepts it', async () => {
      expect((await read(matchedRef)).matches).toMatchObject([
        {
          vendorName: 'Intersect',
          vendorSlug: 'intersect',
          vendorReviewer: null,
        },
      ]);
      expect(await publicVendors(matchedRef)).toEqual([null]);
      const { status, body } = await name(matchedRef, { vendor: 'intersect' });
      expect(status, JSON.stringify(body)).toBe(200);
      expect(body).toMatchObject({
        matches: [
          {
            projectId: 'EC-0001-25',
            evidence: 'Checked by hand.',
            reviewer: '1694.io research',
            vendorSlug: 'intersect',
            vendorEvidence: 'The signed form names it.',
            vendorReviewer: reviewer,
            vendorReviewedOn: today,
          },
        ],
      });
      expect((await read(matchedRef)).history[0]).toMatchObject({
        reviewer,
        evidence: 'The signed form names it.',
        before: [{ vendorEntityId: 'ent_intersect', vendorReviewer: null }],
        after: [{ vendorEntityId: 'ent_intersect', vendorReviewer: reviewer }],
      });
      expect(await publicVendors(matchedRef)).toEqual(['intersect']);
    });

    it('names another entity, then records that none was found', async () => {
      expect((await name(matchedRef, {})).status).toBe(200);
      expect(await publicVendors(matchedRef)).toEqual(['amaru']);
      const { body } = await name(matchedRef, {
        vendor: null,
        evidence: 'Looked in the form and on Sundae.',
      });
      expect(body).toMatchObject({
        matches: [
          {
            vendorName: null,
            vendorSlug: null,
            vendorEvidence: 'Looked in the form and on Sundae.',
            vendorReviewer: reviewer,
          },
        ],
      });
      expect(await publicVendors(matchedRef)).toEqual([null]);
    });

    it('gives a project one vendor under every withdrawal that paid it', async () => {
      await decide(older, {
        tracking: 'project',
        projects: [project('EC-0001-25'), project('EC-0002-25')],
      });
      await name(older, {});
      expect(await publicVendors(older)).toEqual(['amaru', null]);
      expect(await publicVendors(matchedRef)).toEqual(['amaru']);
      const [change] = (await read(matchedRef)).history;
      expect(change).toMatchObject({
        before: [{ vendorEntityId: 'ent_intersect' }],
        after: [{ vendorEntityId: 'ent_amaru' }],
      });
      await decide(newer, {
        tracking: 'project',
        projects: [project('EC-0001-25')],
      });
      expect(await publicVendors(newer)).toEqual(['amaru']);
    });

    it('keeps the review of the vendor when the match changes', async () => {
      await name(matchedRef, {});
      await decide(
        matchedRef,
        { tracking: 'project', projects: [project('EC-0001-25')] },
        second,
      );
      expect((await read(matchedRef)).matches).toMatchObject([
        { reviewer: second, vendorReviewer: reviewer },
      ]);
      expect(await publicVendors(matchedRef)).toEqual(['amaru']);
    });

    it('names the vendor of a contract without a project for one withdrawal only', async () => {
      for (const ref of [older, newer])
        await decide(ref, { tracking: 'contract', instanceIds: [instance] });
      await name(older, { projectId: null });
      expect(await publicVendors(older)).toEqual(['amaru']);
      expect(await publicVendors(newer)).toEqual([null]);
    });

    it('lists a match whose vendor nobody reviewed before the finished ones', async () => {
      await decide(newer, {
        tracking: 'project',
        projects: [project('CTW-26-0001')],
      });
      await name(matchedRef, {});
      expect((await list()).data.map((d) => d.ref)).toEqual([
        older,
        newer,
        matchedRef,
      ]);
    });

    it('refuses an old revision, and a project or an entity it does not know', async () => {
      const { revision } = await read(matchedRef);
      await name(matchedRef, {});
      const { history } = await read(matchedRef);
      expect((await name(matchedRef, { revision })).status).toBe(409);
      for (const [input, message] of [
        [project('EC-0009-25'), /not matched to this project/],
        [{ vendor: 'nobody' }, /No entity/],
      ] as const) {
        const response = await name(matchedRef, input);
        expect(response.status).toBe(422);
        expect((response.body as { message: string }).message).toMatch(message);
      }
      expect((await name(matchedRef, { evidence: ' ' })).status).toBe(422);
      expect((await read(matchedRef)).history).toEqual(history);
      expect(await publicVendors(matchedRef)).toEqual(['amaru']);
    });

    it('lets one of two reviewers through, and hides the route from others', async () => {
      const { revision } = await read(matchedRef);
      const answers = await Promise.all([
        name(matchedRef, { revision }),
        name(matchedRef, { vendor: null, revision }, second),
      ]);
      expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
      await http('post', `${item(matchedRef)}/vendor`, visitor)
        .send({})
        .expect(404);
    });
  });

  it('offers the contracts and projects of earlier matches', async () => {
    expect((await read(older)).known).toEqual({
      contracts: [{ instanceId: instance, usedBy: 'Matched withdrawal' }],
      projects: [{ instanceId: instance, projectId: 'EC-0001-25' }],
    });
  });
});
