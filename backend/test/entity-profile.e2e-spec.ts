import 'reflect-metadata';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Module, type INestApplication } from '@nestjs/common';
@Module({})
class TestDatabaseModule {}
import { Test } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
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
import {
  GatewayActions,
  type GatewayAction,
} from '../src/governance/gateway-actions';
import { GatewayActionsModule } from '../src/governance/gateway-actions.module';
import { actionReads } from './gateway-actions.fake';
const chainActions: GatewayAction[] = [];
const chainRead = { updatedAt: new Date().toISOString(), epoch: 700 };
const infoAction = (
  ref: string,
  returnAddress: string | null = null,
): GatewayAction => ({
  id: ref,
  tx_hash: ref.split('#')[0],
  cert_index: 0,
  governance_type: 'info_action',
  status: 'voting_open',
  deposit: '100000000000',
  return_address: returnAddress,
  submitted_epoch: 690,
  submitted_at: '2026-11-01T00:00:00Z',
  expiration: 999,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: 'https://example.org/action.jsonld',
  anchor_hash: 'anchorhash',
});
const chainList = () =>
  Promise.resolve({
    actions: chainActions,
    ...chainRead,
  });
const gateway = {
  ...actionReads(chainList),
  anchor: () =>
    Promise.resolve({
      state: 'match',
      document: { body: { title: 'An action' } },
    }),
  withdrawals: () => Promise.resolve([]),
  epochBounds: () => Promise.resolve(new Map()),
} as unknown as GatewayActions;
@Module({
  providers: [{ provide: GatewayActions, useValue: gateway }],
  exports: [GatewayActions],
})
class TestGatewayModule {}
import { FundingGroupsModule } from '../src/funding-groups/funding-groups.module';
import { FundingGroupsService } from '../src/funding-groups/funding-groups.service';
@Module({
  providers: [FundingGroupsService],
  exports: [FundingGroupsService],
})
class TestFundingGroupsModule {}
import { EntityProfileService } from '../src/entity-registry/entity-profile.service';
import { EntitySuppliedFigures1796410000000 } from '../src/migrations/1796410000000-EntitySuppliedFigures';
import { EntityFundsService } from '../src/entity-registry/entity-funds.service';
import { EntityProfileModule } from '../src/entity-registry/entity-profile.module';
import { FundingGroups1796175000000 } from '../src/migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../src/migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../src/migrations/1796425500000-EntityMerges';
import { EntityProfileProvenance1796412000000 } from '../src/migrations/1796412000000-EntityProfileProvenance';
import { EntityRecordTemplates1796424200000 } from '../src/migrations/1796424200000-EntityRecordTemplates';
import { EntityReviewAudit1796421000000 } from '../src/migrations/1796421000000-EntityReviewAudit';
import { EntityWalletLinks1796424000000 } from '../src/migrations/1796424000000-EntityWalletLinks';
import { EntityTieRoles1797001008000 } from '../src/migrations/1797001008000-EntityTieRoles';
import { BudgetUpstreamStorage1797001009000 } from '../src/migrations/1797001009000-BudgetUpstreamStorage';
import { EntityWorkRecords1798452000000 } from '../src/migrations/1798452000000-EntityWorkRecords';
import { GithubRepositories1798509600000 } from '../src/migrations/1798509600000-GithubRepositories';
import { EntityRelationships1798711200000 } from '../src/migrations/1798711200000-EntityRelationships';
import { EntityPeople1798711300000 } from '../src/migrations/1798711300000-EntityPeople';
import { AppLeaderboard1798570800000 } from '../src/migrations/1798570800000-AppLeaderboard';
import type {
  EntityProfile,
  EntityPage,
  PublicEntityRecord,
} from '../src/entity-registry/entity-profile.contract';

import type { NetworkView } from '../src/entity-registry/network-view.contract';

const url = process.env.ENTITIES_TEST_DATABASE_URL;
let db: DataSource, admin: DataSource, app: INestApplication;
const schema = `profile_${randomUUID().replaceAll('-', '')}`;
const get = (path: string) =>
  request(app.getHttpServer() as Server).get(`/entities/${path}`);
const migration = new EntityProfileProvenance1796412000000();
beforeAll(async () => {
  if (!url)
    throw new Error(
      'ENTITIES_TEST_DATABASE_URL must point to a disposable local database',
    );
  admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query(`CREATE SCHEMA "${schema}"`);
  db = await new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  }).initialize();
  const r = db.createQueryRunner();
  await r.connect();
  await r.startTransaction();
  try {
    await new FundingGroups1796175000000().up(r);
    await new EntityRegistry1796400000000().up(r);
    await new EntityMerges1796425500000().up(r);
    await new EntitySuppliedFigures1796410000000().up(r);
    await migration.up(r);
    await new EntityTieRoles1797001008000().up(r);
    await new BudgetUpstreamStorage1797001009000().up(r);
    await new EntityWorkRecords1798452000000().up(r);
    await new GithubRepositories1798509600000().up(r);
    await new AppLeaderboard1798570800000().up(r);
    await new EntityRelationships1798711200000().up(r);
    await new EntityPeople1798711300000().up(r);
    await r.commitTransaction();
  } catch (e) {
    await r.rollbackTransaction();
    throw e;
  } finally {
    await r.release();
  }
  await db.query(`INSERT INTO entities(id,slug,kind) VALUES('ent_solo','solo','organisation'),('ent_empty','empty','person');
    INSERT INTO entity_slugs VALUES('solo','ent_solo'),('empty','ent_empty'),('old-solo','ent_solo');
    INSERT INTO entity_details VALUES('ent_solo','name','"Solo"','public_record','2026-12-01','public source'),('ent_solo','description','"Published description"','entity','2026-12-02','private evidence must not leak'),('ent_solo','website','"https://solo.example"','entity','2026-12-02','public link'),('ent_empty','name','"Empty"','public_record','2026-12-01','public source');
    INSERT INTO entity_dreps VALUES('ent_solo','mainnet','drep1public');
    INSERT INTO entity_records(entity_id,change,author,recorded_at) VALUES
      ('ent_solo','Built from the public record','Public record','2026-12-01'),
      ('ent_solo','Description changed','The entity','2026-12-02'),
      ('ent_solo','Claim approved','Lido Nation','2026-12-02'),
      ('ent_solo','Declined claim: Secret Person, secret@example.org','Lido Nation','2026-12-03'),
      ('ent_solo','Open dispute: Secret Person','The entity','2026-12-04');`);
  {
    const runner = db.createQueryRunner();
    await runner.connect();
    try {
      await new EntityWalletLinks1796424000000().up(runner);
      await new EntityReviewAudit1796421000000().up(runner);
      await new EntityRecordTemplates1796424200000().up(runner);
    } finally {
      await runner.release();
    }
  }
  await db.query(`INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
    SELECT 'ent_solo','mainnet',lpad(i::text,64,'a')||'#0','public_record','2026-12-02','evidence' FROM generate_series(1,5)i;
    INSERT INTO entity_governance_actions VALUES('ent_solo','preview',repeat('b',64)||'#0','lido_nation','2026-12-02','preview only');`);
  for (let i = 1; i <= 5; i++)
    chainActions.push(infoAction(`${String(i).padStart(64, 'a')}#0`));
  const group = await db.query<Array<{ record: { name: string } }>>(
    `SELECT record FROM funding_groups WHERE slug='intersect'`,
  );
  expect(group).toHaveLength(1);
  await db.query(
    `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record) VALUES('intersect','test-cycle',99,'2026-01-01','2026-12-31',$1::jsonb)`,
    [
      JSON.stringify({
        label: 'Our own cycle label',
        steps: [
          { key: 'entered', label: 'Entered', position: 1 },
          { key: 'members-agreed', label: 'Members agreed', position: 2 },
        ],
        proposalList: {
          readAt: '2026-12-02',
          submittedNotImported: {
            availability: 'not imported',
            reason: 'fixture',
          },
          rows: Array.from({ length: 5 }, (_, i) => ({
            id: `offchain-${i}`,
            title: `Proposal ${i}`,
            kind: 'proposal',
            vendor: null,
            requested: { availability: 'not published', reason: 'No request' },
            awarded: {
              availability: 'measured',
              value: 1,
              unit: 'ADA',
              source: {
                name: 'On chain',
                url: 'https://example.org/read',
                readAt: '2026-12-02',
              },
              mark: 'verified',
              note: 'fixture',
            },
            paid: { availability: 'not published', reason: 'No distribution' },
            statusEvidence: { mark: 'verified', note: 'fixture' },
            action: null,
            recipientAddress: null,
            distributionTransaction: null,
            filters: {},
            poll: null,
            updatedAt: null,
            reachedSteps: ['entered', 'members-agreed'],
          })),
        },
      }),
    ],
  );
  await db.query(
    `INSERT INTO entity_proposals SELECT 'ent_solo','mainnet','intersect','offchain-'||i,'public_record','2026-12-02','evidence' FROM generate_series(0,4)i`,
  );
  const m = await Test.createTestingModule({
    imports: [
      {
        global: true,
        module: TestDatabaseModule,
        providers: [
          { provide: getDataSourceToken(), useValue: db },
          { provide: HttpService, useValue: {} },
        ],
        exports: [getDataSourceToken(), HttpService],
      },
      ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
      EntityProfileModule,
    ],
  })
    .overrideModule(GovernanceModule)
    .useModule(TestGovernanceModule)
    .overrideModule(GatewayActionsModule)
    .useModule(TestGatewayModule)
    .overrideModule(FundingGroupsModule)
    .useModule(TestFundingGroupsModule)
    .overrideProvider(getDataSourceToken())
    .useValue(db)
    .overrideProvider(ConfigService)
    .useValue(
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
      }),
    )
    .compile();
  app = m.createNestApplication();
  await app.init();
}, 60000);
afterAll(async () => {
  await app?.close();
  await db?.destroy();
  if (admin?.isInitialized) {
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.destroy();
  }
});

it('R1 R2 R3 R5 R6 R7 serves sourced identity, three previews, own labels and DRep links', async () => {
  const res = await get('solo').expect(200);
  const body = res.body as EntityProfile;
  expect(body.identity).toMatchObject({
    name: {
      value: 'Solo',
      source: 'public_record',
      recordedOn: expect.any(String),
    },
    kind: {
      value: 'organisation',
      source: 'public_record',
      recordedOn: expect.any(String),
    },
    status: {
      value: 'unclaimed',
      source: 'public_record',
      recordedOn: expect.any(String),
    },
    description: {
      value: 'Published description',
      source: 'entity',
      recordedOn: '2026-12-02',
    },
  });
  expect(body.identity.links).toEqual([
    {
      kind: 'website',
      value: 'https://solo.example',
      source: 'entity',
      recordedOn: '2026-12-02',
    },
  ]);
  expect(body.governanceActions.totalItems).toBe(5);
  expect(body.governanceActions.data).toHaveLength(3);
  expect(body.governanceActions.data[0]).toMatchObject({
    id: expect.any(String),
    title: 'An action',
    type: 'info',
    status: 'voting',
    basis: 'public_record',
    recordedOn: '2026-12-02',
  });
  expect(body.proposals?.totalItems).toBe(5);
  expect(body.proposals?.data).toHaveLength(3);
  expect(body.proposals?.data[0]).toMatchObject({
    group: { slug: 'intersect' },
    cycle: { label: 'Our own cycle label' },
    status: { key: 'members-agreed', label: 'Members agreed' },
  });
  expect(body.linkedWallets).toEqual([]);
  expect(body.alsoOn1694.dreps).toEqual([
    { id: 'drep1public', network: 'mainnet' },
  ]);
  expect(body.readAt).toBe('2026-12-01T00:00:00.000Z');
  expect(body.stale).toBe(false);
  expect(JSON.stringify(body)).not.toMatch(
    /evidence|claim_count|Secret Person|secret@example/,
  );
});
it('R6 group-entities omit proposals and funds, including on the paged proposal route', async () => {
  const res = await get('intersect').expect(200);
  expect(res.body).not.toHaveProperty('proposals');
  expect(res.body).not.toHaveProperty('funds');
  expect((res.body as EntityProfile).alsoOn1694.groups[0]).toMatchObject({
    slug: 'intersect',
  });
  await get('intersect/proposals').expect(404);
});
it('R2 R3 pages without overlap, counts empty pages, rejects invalid paging', async () => {
  for (const path of ['governance-actions', 'proposals']) {
    const first = await get(`solo/${path}?pageSize=3`).expect(200);
    const second = await get(`solo/${path}?pageSize=3&page=2`).expect(200);
    expect((second.body as EntityPage<{ id: string }>).data).toHaveLength(2);
    const ids = (first.body as EntityPage<{ id: string }>).data.map(
      (r) => r.id,
    );
    expect(
      (second.body as EntityPage<{ id: string }>).data.every(
        (r) => !ids.includes(r.id),
      ),
    ).toBe(true);
    const last = await get(`solo/${path}?page=99`).expect(200);
    expect(last.body).toMatchObject({ totalItems: 5, data: [] });
    for (const query of [
      'page=0',
      'pageSize=101',
      'page=1.2',
      'page=999999999999999999',
    ])
      await get(`solo/${path}?${query}`).expect(400);
  }
});
it('R8 R10 publishes only safe public entries, newest first with an id tie-breaker, regardless of authentication', async () => {
  const a = await get('solo/record?pageSize=2').expect(200);
  const b = await get('solo/record?pageSize=2')
    .set('Authorization', 'Bearer arbitrary-session')
    .expect(200);
  expect(b.body).toEqual(a.body);
  expect(a.headers['cache-control']).toBe('no-store');
  const body = a.body as EntityPage<PublicEntityRecord>;
  expect(body.totalItems).toBe(3);
  expect(body.data.map((r) => ('change' in r ? r.change : r.key))).toEqual([
    'Claim approved',
    'Description changed',
  ]);
  expect(JSON.stringify(body)).not.toMatch(
    /Secret|declin|dispute|claimant|email/i,
  );
  const next = await get('solo/record?pageSize=2&page=2').expect(200);
  expect((next.body as EntityPage<PublicEntityRecord>).data[0]).toMatchObject({
    change: 'Built from the public record',
  });
});
it('R9 unknown slugs remain 404 after a successful read; retired slugs point to canonical on every route', async () => {
  await get('solo').expect(200);
  for (const suffix of [
    '',
    '/record',
    '/governance-actions',
    '/proposals',
    '/awards',
    '/body-of-work',
  ]) {
    await get(`missing${suffix}`).expect(404);
    const res = await get(`old-solo${suffix}`).expect(200);
    expect(res.body).toEqual({ slug: 'solo', redirected: true });
  }
});
it('#887 lists no award for an ordinary proposal, and points a group to its page', async () => {
  const solo = await get('solo/awards').expect(200);
  expect(solo.headers['cache-control']).toBe('no-store');
  expect(solo.body).toEqual({ kind: 'awards', awards: [], sources: [] });
  const group = await get('intersect/awards').expect(200);
  expect(group.body).toEqual({ kind: 'on group page', groups: ['intersect'] });
});
it('#890 answers with empty groups, and points a funding group to its page', async () => {
  const solo = await get('solo/body-of-work').expect(200);
  expect(solo.headers['cache-control']).toBe('no-store');
  expect(solo.body).toEqual({
    groups: [],
    repositories: [],
    awardsWithoutWork: [],
    apps: [],
    commits: null,
    sources: { funding: [], github: null, leaderboard: null },
  });
  const group = await get('intersect/body-of-work').expect(200);
  expect(group.body).toMatchObject({
    groups: [{ slug: 'intersect', name: 'Intersect' }],
    awardsWithoutWork: [],
  });
});
it('R2 empty actions are an observed empty list, not another entity', async () => {
  const r = await get('empty').expect(200);
  expect((r.body as EntityProfile).governanceActions).toMatchObject({
    data: [],
    totalItems: 0,
  });
});
it('R7 old source data is stale, and a fresh request timestamp cannot make it fresh', async () => {
  await db.query(
    `UPDATE entity_details SET recorded_on='2020-01-01' WHERE entity_id='ent_empty'`,
  );
  const r = await get('empty').expect(200);
  expect((r.body as EntityProfile).stale).toBe(true);
});
it('R1 status dates track changes but not unrelated writes; migration reverses cleanly', async () => {
  const before = await get('solo').expect(200);
  await db.query(
    `UPDATE entities SET approved_claim_count=1 WHERE id='ent_solo'`,
  );
  const claimed = await get('solo').expect(200);
  expect((claimed.body as EntityProfile).identity.status.value).toBe('claimed');
  expect((claimed.body as EntityProfile).identity.status.recordedOn).not.toBe(
    (before.body as EntityProfile).identity.status.recordedOn,
  );
  await db.query(
    `UPDATE entities SET approved_claim_count=2 WHERE id='ent_solo'`,
  );
  const sameStatus = await get('solo').expect(200);
  expect((sameStatus.body as EntityProfile).identity.status.recordedOn).toBe(
    (claimed.body as EntityProfile).identity.status.recordedOn,
  );
  await db.query(
    `UPDATE entities SET active_wallet_link_count=1 WHERE id='ent_solo'`,
  );
  const linked = await get('solo').expect(200);
  expect((linked.body as EntityProfile).identity.status.value).toBe(
    'claimed_wallet_linked',
  );
  expect((linked.body as EntityProfile).identity.status.recordedOn).not.toBe(
    (claimed.body as EntityProfile).identity.status.recordedOn,
  );
  const runner = db.createQueryRunner();
  await runner.connect();
  try {
    await migration.down(runner);
    await migration.up(runner);
  } finally {
    await runner.release();
  }
  await get('solo').expect(200);
});

it('R1 R10 strips non-public properties from a published logo', async () => {
  await db.query(
    `UPDATE entity_details SET value=value||'{"claimant":{"name":"Private claimant","email":"private@example.org"}}'::jsonb WHERE entity_id='ent_intersect' AND field='logo'`,
  );
  const r = await get('intersect').expect(200);
  const body = r.body as EntityProfile;
  expect(body.identity.logo?.value.permission).toBeTruthy();
  expect(body.identity.kind.recordedOn).toBe('2026-12-02T00:00:00.000Z');
  expect(JSON.stringify(body)).not.toMatch(
    /Private claimant|private@example|claimant/,
  );
});
it('R2 R6 isolates network-specific ties and does not invent an unindexed action title or status', async () => {
  const svc = new EntityProfileService(
    db,
    new ConfigService({ CARDANO_NETWORK: 'preview' }),
    { getChainEpoch: () => Promise.resolve(701) } as GovernanceService,
    new EntityFundsService(
      db,
      { getChainEpoch: () => Promise.resolve(701) } as GovernanceService,
      gateway,
    ),
    gateway,
  );
  const p = (await svc.read('solo')) as EntityProfile;
  expect(p.governanceActions.totalItems).toBe(1);
  expect(p.governanceActions.data[0]).toMatchObject({
    title: null,
    status: null,
    type: null,
    basis: 'lido_nation',
  });
  expect(p.alsoOn1694.dreps).toEqual([]);
  expect(p.proposals?.data).toEqual([]);
});
it('R2 R7 unavailable chain freshness is stale, and invalid network configuration fails closed', async () => {
  const noTip = new EntityProfileService(
    db,
    new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
    {
      getChainEpoch: () => Promise.resolve(null),
    } as unknown as GovernanceService,
    new EntityFundsService(
      db,
      {
        getChainEpoch: () => Promise.resolve(null),
      } as unknown as GovernanceService,
      gateway,
    ),
    gateway,
  );
  expect(((await noTip.read('solo')) as EntityProfile).stale).toBe(true);
  const unknown = new EntityProfileService(
    db,
    new ConfigService({ CARDANO_NETWORK: 'wrong' }),
    {} as GovernanceService,
    new EntityFundsService(
      db,
      { getChainEpoch: () => Promise.resolve(701) } as GovernanceService,
      gateway,
    ),
    gateway,
  );
  await expect(unknown.read('solo')).rejects.toThrow(
    'network cannot be established',
  );
});
it('R3 refuses missing or ambiguous proposal membership instead of guessing', async () => {
  await db.query(
    `INSERT INTO entity_proposals VALUES('ent_solo','mainnet','intersect','missing-proposal','public_record','2026-12-04','test')`,
  );
  await get('solo/proposals').expect(503);
  await db.query(
    `DELETE FROM entity_proposals WHERE proposal_id='missing-proposal'`,
  );
});

it('R4 embeds the real funds service totals and preserves unpublished amounts', async () => {
  const r = await get('solo').expect(200);
  const funds = (r.body as EntityProfile).funds;
  expect(funds).toEqual({
    kind: 'figures',
    awarded: {
      kind: 'amount',
      amount: '5000000',
      source: { kind: 'on chain', readAt: '2026-12-02' },
    },
    distributed: { kind: 'not published' },
    returned: { kind: 'not published' },
  });
  expect(funds?.returned).not.toHaveProperty('amount');
  const empty = await get('empty').expect(200);
  expect((empty.body as EntityProfile).funds).toEqual({
    kind: 'figures',
    awarded: { kind: 'not published' },
    distributed: { kind: 'not published' },
    returned: { kind: 'not published' },
  });
});

it('R3 R4 resolves the same legacy proposal aliases as the funds and proposal record services', async () => {
  const [{ record }] = await db.query<
    Array<{
      record: { proposalList: { rows: Array<Record<string, unknown>> } };
    }>
  >(
    `SELECT record FROM funding_cycles WHERE group_slug='intersect' AND slug='test-cycle'`,
  );
  const row = record.proposalList.rows[0];
  row.id = 'canonical-offchain';
  row.detail = {
    legacyIds: ['offchain-0'],
    completed: false,
    administrator: null,
    contracts: [],
    noMatchedContract: { availability: 'not imported', reason: 'fixture' },
    returned: { availability: 'not published', reason: 'fixture' },
    sources: [
      {
        name: 'Report',
        url: 'https://example.org/report',
        readAt: '2026-12-02',
      },
    ],
  };
  await db.query(
    `UPDATE funding_cycles SET record=$1 WHERE group_slug='intersect' AND slug='test-cycle'`,
    [record],
  );
  const r = await get('solo').expect(200);
  const body = r.body as EntityProfile;
  expect(body.proposals?.data[0].id).toBe('canonical-offchain');
  expect(body.funds?.awarded.kind).toBe('amount');
});

it('R4 reads funds on the profile connection even with a one-connection pool', async () => {
  const single = await new DataSource({
    type: 'postgres',
    url,
    extra: {
      options: `-c search_path=${schema}`,
      max: 1,
      connectionTimeoutMillis: 250,
    },
  }).initialize();
  const governance = {
    getChainEpoch: () => Promise.resolve(701),
  } as GovernanceService;
  try {
    const service = new EntityProfileService(
      single,
      new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
      governance,
      new EntityFundsService(single, governance, gateway),
      gateway,
    );
    const body = (await service.read('solo')) as EntityProfile;
    expect(body.funds?.awarded.kind).toBe('amount');
  } finally {
    await single.destroy();
  }
});

it('R7 includes kind and status provenance in the oldest source date and staleness', async () => {
  const [before] = await db.query<
    Array<{
      kind_recorded_on: Date;
      status_recorded_on: Date;
    }>
  >('SELECT kind_recorded_on,status_recorded_on FROM entities WHERE id=$1', [
    'ent_solo',
  ]);
  try {
    for (const field of ['kind_recorded_on', 'status_recorded_on']) {
      await db.query(
        `UPDATE entities SET ${field}='2020-01-01' WHERE id='ent_solo'`,
      );
      const response = await get('solo').expect(200);
      expect((response.body as EntityProfile).readAt).toBe(
        '2020-01-01T00:00:00.000Z',
      );
      expect((response.body as EntityProfile).stale).toBe(true);
      await db.query(
        'UPDATE entities SET kind_recorded_on=$1,status_recorded_on=$2 WHERE id=$3',
        [before.kind_recorded_on, before.status_recorded_on, 'ent_solo'],
      );
    }
  } finally {
    await db.query(
      'UPDATE entities SET kind_recorded_on=$1,status_recorded_on=$2 WHERE id=$3',
      [before.kind_recorded_on, before.status_recorded_on, 'ent_solo'],
    );
  }
});

it('R7 dates indexed action fields by the gateway read, not only the editorial tie', async () => {
  const before = chainRead.updatedAt;
  try {
    chainRead.updatedAt = '2020-01-02T00:00:00.000Z';
    const response = await get('solo').expect(200);
    expect((response.body as EntityProfile).readAt).toBe(
      '2020-01-02T00:00:00.000Z',
    );
    expect((response.body as EntityProfile).stale).toBe(true);
  } finally {
    chainRead.updatedAt = before;
  }
});

it('#516 publishes links in force with the shared count and Last confirmed; endings leave with their reason in the Record', async () => {
  const shared = 'stake1u_shared_fixture';
  const once = 'stake1u_once_fixture';
  const ref = (i: number) => `${i.toString(16).padStart(64, 'e')}#0`;
  await db.query(
    `INSERT INTO entities(id,slug,kind) VALUES('ent_linked','linked','organisation');
    INSERT INTO entity_slugs VALUES('linked','ent_linked');
    INSERT INTO entity_details VALUES('ent_linked','name','"Linked"','public_record','2026-12-01','public source');`,
  );
  // 67 actions return to one address: each link to it names 66 others.
  for (let i = 1; i <= 68; i++)
    chainActions.push(infoAction(ref(i), i <= 67 ? shared : once));
  for (const [i, state, provedAgo] of [
    [1, 'linked', '1 day'],
    [68, 'linked', '12 months 1 day'],
    [2, 'withdrawn', '2 days'],
  ] as const) {
    const attempt = randomUUID();
    const stake = i === 68 ? once : shared;
    await db.query(
      `INSERT INTO entity_governance_actions VALUES('ent_linked','mainnet',$1,'public_record','2026-12-02','fixture')`,
      [ref(i)],
    );
    await db.query(
      `INSERT INTO entity_wallet_link_attempts(id,entity_id,network,action_ref,stake_address,issued_to,issued_at,expires_at,state,decided_at)
      VALUES($1,'ent_linked','mainnet',$2,$3,'stake1manager',now()-$4::interval,now()-$4::interval+interval '10 minutes','proved',now())`,
      [attempt, ref(i), stake, provedAgo],
    );
    const ended = state === 'withdrawn';
    await db.query(
      `INSERT INTO entity_wallet_links(id,entity_id,network,action_ref,stake_address,address_kind,state,method,proved_at,attempt_id,ended_at,ended_by,reason)
      VALUES($1,'ent_linked','mainnet',$2,$3,'key',$4,'signed_message',now()-$5::interval,$6,$7,$8,$9)`,
      [
        randomUUID(),
        ref(i),
        stake,
        state,
        provedAgo,
        attempt,
        ended ? new Date() : null,
        ended ? 'The entity' : null,
        ended ? 'Moved' : null,
      ],
    );
  }
  await db.query(
    `INSERT INTO entity_records(entity_id,change,author,reason) VALUES('ent_linked','Wallet linked by signed message','The entity',NULL),('ent_linked','Wallet link withdrawn','The entity','Moved')`,
  );
  const body = (await get('linked').expect(200)).body as EntityProfile;
  expect(
    body.linkedWallets.map((w) => [w.action.ref, w.state, w.sharedWithActions]),
  ).toEqual([
    [ref(1), 'linked', 66],
    [ref(68), 'last_confirmed', 0],
  ]);
  expect(body.linkedWallets[0]).toMatchObject({
    stakeAddress: shared,
    method: 'signed_message',
  });
  expect(body.linkedWallets[0].action.id).toMatch(/^gov_action1/);
  const record = (await get('linked/record').expect(200))
    .body as EntityPage<PublicEntityRecord>;
  expect(
    record.data.map((r) =>
      'change' in r ? [r.change, r.reason] : [r.key, r.params],
    ),
  ).toEqual([
    ['Wallet link withdrawn', 'Moved'],
    ['Wallet linked by signed message', undefined],
  ]);
});

it('gives the network at its own address, not the profile of an entity called "network"', async () => {
  const response = await get('network').expect(200);
  expect(response.headers['cache-control']).toBe('no-store');
  const { nodes, sources } = response.body as NetworkView;
  expect(sources).toHaveLength(6);
  expect(nodes.map(({ id }) => id)).toEqual(
    expect.arrayContaining(['funder:cardano-treasury', 'entity:solo']),
  );
});
