import { EntityRelationships1798711200000 } from '../src/migrations/1798711200000-EntityRelationships';
import { EntityPeople1798711300000 } from '../src/migrations/1798711300000-EntityPeople';
import { EntityWorkRequests1798610400000 } from '../src/migrations/1798610400000-EntityWorkRequests';
import { EntityAwardsModule } from '../src/entity-registry/entity-awards.module';
import { fakeEntityAwardsModule } from './entity-awards.fake';
import { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { HttpModule } from '@nestjs/axios';
import { EntityDRepLinks1798200838000 } from '../src/migrations/1798200838000-EntityDRepLinks';
import { RuntimeConfigService } from '../src/runtime-config/runtime-config.service';
import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Module, type INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { bech32 } from 'bech32';
import { EntityClaimsModule } from '../src/entity-claims/entity-claims.module';
import { EntityDetailsModule } from '../src/entity-details/entity-details.module';
import { EntityReviewModule } from '../src/entity-review/entity-review.module';
import { EntityProfileModule } from '../src/entity-registry/entity-profile.module';
import { GovernanceModule } from '../src/governance/governance.module';
import { GovernanceService } from '../src/governance/governance.service';
import { GatewayActionsModule } from '../src/governance/gateway-actions.module';
import {
  chainAction,
  fakeGateway,
  fakeGatewayModule,
} from './gateway-actions.fake';
import { ClaimMailService } from '../src/entity-claims/claim-mail.service';
import { PrivateUploadStore } from '../src/attachment/private-upload.store';
import { EntityReviewerPolicy } from '../src/auth/entity-reviewer.policy';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import {
  configureSessionSecurity,
  SESSION_COOKIE,
} from '../src/auth/session-cookie';
import { entitiesSql } from '../src/entity-registry/entities.sql';
import type {
  ReviewEntitiesPage,
  ReviewEntityDetail,
} from '../src/entity-review/entity-lookup.contract';
import type {
  MergeComparison,
  MergedEntities,
} from '../src/entity-review/entity-merge.contract';
import { FundingGroups1796175000000 } from '../src/migrations/1796175000000-FundingGroups';
import { AddTreasuryHistory1796218000000 } from '../src/migrations/1796218000000-AddTreasuryHistory';
import { EntityRegistry1796400000000 } from '../src/migrations/1796400000000-EntityRegistry';
import { EntitySuppliedFigures1796410000000 } from '../src/migrations/1796410000000-EntitySuppliedFigures';
import { EntityProfileProvenance1796412000000 } from '../src/migrations/1796412000000-EntityProfileProvenance';
import { DonationDonorNames1796420000000 } from '../src/migrations/1796420000000-DonationDonorNames';
import { EntityReviewAudit1796421000000 } from '../src/migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../src/migrations/1796422000000-EntityClaims';
import { EntityDisputes1796422000000 } from '../src/migrations/1796422000000-EntityDisputes';
import { EntityDetails1796423000000 } from '../src/migrations/1796423000000-EntityDetails';
import { EntityWalletLinks1796424000000 } from '../src/migrations/1796424000000-EntityWalletLinks';
import { EntityRecordTemplates1796424200000 } from '../src/migrations/1796424200000-EntityRecordTemplates';
import { EntityMessages1796424300000 } from '../src/migrations/1796424300000-EntityMessages';
import { EntityReviewQueues1796424400000 } from '../src/migrations/1796424400000-EntityReviewQueues';
import { EntityWalletLinkTransactions1796424500000 } from '../src/migrations/1796424500000-EntityWalletLinkTransactions';
import { EntityClaimEnded1796424600000 } from '../src/migrations/1796424600000-EntityClaimEnded';
import { EntityActionTies1796424700000 } from '../src/migrations/1796424700000-EntityActionTies';
import { seedEntityCatalogue } from '../src/entity-registry/entity-registry.seed';
import { EntityMerges1796425500000 } from '../src/migrations/1796425500000-EntityMerges';
import { EntityMergeMoves1796425600000 } from '../src/migrations/1796425600000-EntityMergeMoves';
import { EntityTieRoles1797001008000 } from '../src/migrations/1797001008000-EntityTieRoles';
import { EntityWorkRecords1798452000000 } from '../src/migrations/1798452000000-EntityWorkRecords';
import { EntityWorkNotFound1798583000000 } from '../src/migrations/1798583000000-EntityWorkNotFound';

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

const databaseUrl =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const stake = (n: number) =>
  bech32.encode(
    'stake_test',
    bech32.toWords(Uint8Array.from([0xe0, ...new Array<number>(28).fill(n)])),
  );
const [reviewer, ama, ben, stranger, cleo, dina] = [1, 2, 3, 4, 5, 6].map(
  stake,
);
const accounts = [reviewer, ama, ben, stranger, cleo, dina];
const origin = 'https://preview.1694.io';
const ref = (n: number) => `${String(n).repeat(64).slice(0, 64)}#0`;
const day = 24 * 60 * 60 * 1000;
const gateway = fakeGateway([chainAction(ref(1))], {
  [ref(1)]: { body: { title: 'Fund the node' } },
});

/** Every table a merge reads or moves, as rows, so a refused or failed merge can be compared whole. */
const SNAPSHOT_TABLES = [
  'entities',
  'entity_slugs',
  'entity_records',
  'entity_merges',
  'entity_governance_actions',
  'entity_untied_actions',
  'entity_proposals',
  'entity_groups',
  'entity_dreps',
  'entity_work_items',
  'entity_work_left_out',
  'entity_work_links',
  'entity_work_not_found',
  'entity_claims',
  'entity_claim_codes',
  'entity_tie_requests',
  'entity_wallet_link_attempts',
  'entity_wallet_links',
  'entity_detail_changes',
  'entity_disputes',
  'entity_figures',
  'donation_donor_names',
  'entity_messages',
  'entity_review_audit',
];

describe.skipIf(!databaseUrl)('merging two entries (#621)', () => {
  let db: DataSource, admin: DataSource, app: INestApplication;
  const schema = `merge_${randomUUID().replaceAll('-', '')}`;
  const config = new ConfigService({
    CARDANO_NETWORK: 'preview',
    JWT_SECRET: 'merge-test-only',
  });
  const jwt = new JwtService({ secret: 'merge-test-only' });
  const cookie = (stakeKey: string) =>
    `${SESSION_COOKIE}=${jwt.sign({ sub: accounts.indexOf(stakeKey) + 1, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`;
  const http = () => request(app.getHttpServer() as Server);
  const get = (path: string, stakeKey?: string) =>
    stakeKey
      ? http().get(path).set('Cookie', cookie(stakeKey))
      : http().get(path);
  const post = (path: string, stakeKey?: string) => {
    const req = http().post(path).set('Origin', origin);
    return stakeKey ? req.set('Cookie', cookie(stakeKey)) : req;
  };
  const compare = (slug: string, other: string, by = reviewer) =>
    get(`/entity-review/entities/${slug}/merge?with=${other}`, by);
  const merge = (slug: string, into: string, by = reviewer) =>
    post(`/entity-review/entities/${slug}/merge`, by).send({ into });

  let serial = 0;
  /** An entry built from the public record `age` days ago, with a name and an earlier slug. */
  const entry = async (name: string, age: number) => {
    serial += 1;
    const base = `${name.toLowerCase().replaceAll(' ', '-')}-${serial}`;
    const id = `ent_${base.replaceAll('-', '_')}`;
    await db.transaction(async (m) => {
      await m.query('INSERT INTO entities(id,slug,kind) VALUES($1,$2,$3)', [
        id,
        base,
        'organisation',
      ]);
      await m.query(
        'INSERT INTO entity_slugs(slug,entity_id) VALUES($1,$2),($3,$2)',
        [base, id, `${base}-old`],
      );
      await m.query(
        `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence)
        VALUES($1,'name',$2::jsonb,'public_record',CURRENT_DATE,'Public site')`,
        [id, JSON.stringify(name)],
      );
      await m.query(
        `INSERT INTO entity_records(entity_id,change,author,recorded_at)
        VALUES($1,'Built from the public record','Public record',now()-make_interval(days=>$2))`,
        [id, age],
      );
    });
    return { id, slug: base, oldSlug: `${base}-old`, name };
  };
  type Entry = Awaited<ReturnType<typeof entry>>;

  /** An approved claim, approved `days` ago, as a reviewer's approval leaves it. */
  const manager = async (e: Entry, stakeKey: string, days: number) => {
    const id = randomUUID();
    await db.query(
      `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,submitted_at,email_confirmed_at,review_started_at,decided_at)
      VALUES($1,$2,$3,$4,$5,'Director',$6,'https://org.example/code',true,'approved',
        now()-make_interval(days=>$7+2),now()-make_interval(days=>$7+2),now()-make_interval(days=>$7+1),now()-make_interval(days=>$7))`,
      [
        id,
        e.id,
        stakeKey,
        randomUUID(),
        `Manager ${accounts.indexOf(stakeKey)}`,
        `m${accounts.indexOf(stakeKey)}-${serial}@org.example`,
        days,
      ],
    );
    await db.query(
      'UPDATE entities SET approved_claim_count=approved_claim_count+1 WHERE id=$1',
      [e.id],
    );
    return id;
  };
  const waitingClaim = async (e: Entry, stakeKey: string, days: number) => {
    const id: string = randomUUID();
    await db.query(
      `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,submitted_at,email_confirmed_at)
      VALUES($1,$2,$3,$4,'Waiting Person','Engineer','wait@org.example','https://org.example/code',true,'submitted',
        now()-make_interval(days=>$5),now()-make_interval(days=>$5))`,
      [id, e.id, stakeKey, randomUUID(), days],
    );
    return id;
  };
  const tie = (
    e: Entry,
    n: number,
    basis = 'public_record',
    network = 'preview',
  ) =>
    db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
      VALUES($1,$2,$3,$4,'2026-11-01','Public site')`,
      [e.id, network, ref(n), basis],
    );
  const untie = (e: Entry, n: number) =>
    db.query(
      `INSERT INTO entity_untied_actions(entity_id,network,action_ref,reason) VALUES($1,'preview',$2,'Not theirs')`,
      [e.id, ref(n)],
    );
  const link = async (e: Entry, n: number, state = 'linked') => {
    const attempt = randomUUID();
    await db.query(
      `INSERT INTO entity_wallet_link_attempts(id,entity_id,network,action_ref,stake_address,issued_to,issued_at,expires_at,state,decided_at)
      VALUES($1,$2,'preview',$3,$4,'session',now()-interval '2 days',now()-interval '1 day','proved',now()-interval '2 days')`,
      [attempt, e.id, ref(n), stake(40 + n)],
    );
    const id = randomUUID();
    await db.query(
      `INSERT INTO entity_wallet_links(id,entity_id,network,action_ref,stake_address,address_kind,state,method,proved_at,attempt_id)
      VALUES($1,$2,'preview',$3,$4,'key',$5,'signed_message',now()-interval '2 days',$6)`,
      [id, e.id, ref(n), stake(40 + n), state, attempt],
    );
    if (state === 'linked')
      await db.query(
        'UPDATE entities SET active_wallet_link_count=active_wallet_link_count+1 WHERE id=$1',
        [e.id],
      );
    return id;
  };
  const tieRequest = async (e: Entry, claimId: string, n: number) => {
    await db.query(
      `INSERT INTO entity_tie_requests(entity_id,claim_id,network,action_ref,statement) VALUES($1,$2,'preview',$3,'Ours')`,
      [e.id, claimId, ref(n)],
    );
  };
  const donorName = async (e: Entry) => {
    const reference = randomUUID();
    await db.query(
      `INSERT INTO treasury_movements VALUES('preview',1,'donation',$1,5,$2,now(),$3::jsonb)`,
      [
        reference,
        'a'.repeat(64),
        JSON.stringify([{ address: 'addr_test', stake_address: stake(60) }]),
      ],
    );
    await db.query(
      `INSERT INTO donation_donor_names(network,epoch,reference,stake_address,entity_id,method,proved_at,challenge_id)
      VALUES('preview',1,$1,$2,$3,'signed_message','2024-01-01','proof')`,
      [reference, stake(60), e.id],
    );
  };
  const snapshot = async () => {
    const rows: Record<string, unknown> = {};
    for (const table of SNAPSHOT_TABLES)
      rows[table] = await db.query(
        `SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY to_jsonb(t)::text`,
      );
    return rows;
  };
  const counts = async (e: Entry) =>
    (
      await db.query<{ managers: number; links: number; status: string }[]>(
        'SELECT approved_claim_count AS managers,active_wallet_link_count AS links,status FROM entities WHERE id=$1',
        [e.id],
      )
    )[0];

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
    const r = db.createQueryRunner();
    await r.connect();
    try {
      await r.query(`CREATE TABLE drep (id serial PRIMARY KEY,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
      CREATE TABLE signature (id serial PRIMARY KEY,"drepId" int REFERENCES drep(id),"voterId" text,drep_bech32 text,"stakeKey" text,signature text,"signatureKey" text,"lastSignedIn" timestamp,type text);`);
      await new FundingGroups1796175000000().up(r);
      await r.startTransaction();
      await new EntityRegistry1796400000000().up(r);
      await r.commitTransaction();
      for (const migration of [
        AddTreasuryHistory1796218000000,
        EntitySuppliedFigures1796410000000,
        EntityProfileProvenance1796412000000,
        DonationDonorNames1796420000000,
        EntityReviewAudit1796421000000,
        EntityClaims1796422000000,
        EntityDisputes1796422000000,
        EntityDetails1796423000000,
        EntityWalletLinks1796424000000,
        EntityRecordTemplates1796424200000,
        EntityMessages1796424300000,
        EntityReviewQueues1796424400000,
        EntityWalletLinkTransactions1796424500000,
        EntityClaimEnded1796424600000,
        EntityActionTies1796424700000,
        EntityMerges1796425500000,
        EntityMergeMoves1796425600000,
        EntityTieRoles1797001008000,
        EntityDRepLinks1798200838000,
        EntityWorkRecords1798452000000,
        EntityWorkNotFound1798583000000,
        EntityWorkRequests1798610400000,
        EntityRelationships1798711200000,
        EntityPeople1798711300000,
      ])
        await new migration().up(r);
      await r.query(`INSERT INTO treasury_epochs(network,epoch,treasury,reserves,fees,deposits_stake,deposits_drep,deposits_proposal,withdrawals_paid,withdrawals_unpaid,incomplete_reason,read_at)
        VALUES('preview',1,1,1,1,1,1,1,0,0,'missing_opening',now())`);
      await r.query(`INSERT INTO funding_groups(slug,position,record) VALUES
        ('first-group',1000,'{"name":"First Group"}'),('second-group',1001,'{"name":"Second Group"}')`);
      await r.query(
        `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record)
        VALUES('first-group','round-one',0,'2026-01-01','2026-12-31',$1::jsonb)`,
        [
          JSON.stringify({
            proposalList: {
              rows: [{ id: 'p-1', title: 'A public node' }],
            },
          }),
        ],
      );
    } finally {
      await r.release();
    }
    const source = Object.create(db) as DataSource;
    source.getRepository = (() => ({
      findOne: ({ where }: { where: { id: number; stakeKey: string } }) =>
        accounts[where.id - 1] === where.stakeKey
          ? { id: where.id, stakeKey: where.stakeKey }
          : null,
    })) as never;
    const module = await Test.createTestingModule({
      imports: [
        // The app registers both for every module.
        { module: HttpModule, global: true },
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        EntityClaimsModule,
        EntityDetailsModule,
        EntityReviewModule,
        EntityProfileModule,
      ],
      providers: [JwtStrategy, ConfigService],
    })
      .overrideModule(EntityAwardsModule)
      .useModule(fakeEntityAwardsModule())
      .overrideModule(GovernanceModule)
      .useModule(TestGovernanceModule)
      .overrideModule(GatewayActionsModule)
      .useModule(fakeGatewayModule(gateway))
      .overrideProvider(BlockfrostService)
      .useValue({})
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
  }, 60000);
  beforeEach(async () => {
    // Claims are per account and entity; each test builds its own entries.
    await db.query('DELETE FROM entity_messages');
  });
  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('answers 404 to anyone not on the list, signed out, a manager or a stranger', async () => {
    const a = await entry('Kijani Labs', 30);
    const b = await entry('Kijani', 10);
    await manager(a, ama, 5);
    for (const account of [undefined, ama, stranger]) {
      await get(
        `/entity-review/entities/${a.slug}/merge?with=${b.slug}`,
        account,
      )
        .expect(404)
        .expect('Cache-Control', 'no-store');
      await post(`/entity-review/entities/${b.slug}/merge`, account)
        .send({ into: a.slug })
        .expect(404);
    }
    expect(await counts(b)).toMatchObject({ managers: 0 });
    expect(
      await db.query('SELECT 1 FROM entity_merges WHERE entity_id=ANY($1)', [
        [a.id, b.id],
      ]),
    ).toEqual([]);
  });

  describe('the two entries side by side', () => {
    it('shows each address, how and when it was created, claimed or not, its actions, proposals, groups and links', async () => {
      const older = await entry('Open Ledger', 300);
      const claimed = await entry('Open Ledger Tools', 20);
      await manager(claimed, ama, 3);
      await tie(older, 1);
      await tie(claimed, 2, 'lido_nation');
      await tie(claimed, 3, 'public_record', 'mainnet');
      await db.query(
        `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
        VALUES($1,'preview','first-group','p-1','public_record','2026-10-01','Public site'),
          ($1,'preview','second-group','p-unknown','public_record','2026-09-01','Public site')`,
        [older.id],
      );
      await db.query(
        `INSERT INTO entity_groups(entity_id,group_slug) VALUES($1,'first-group')`,
        [claimed.id],
      );
      await link(claimed, 2);
      const body = (
        await compare(older.slug, claimed.slug)
          .expect(200)
          .expect('Cache-Control', 'no-store')
      ).body as MergeComparison;
      expect(body.proposedToStay).toBe(claimed.slug);
      expect(body.blockers).toEqual([]);
      const [left, right] = body.entries;
      expect(left).toMatchObject({
        entity: {
          id: older.id,
          slug: older.slug,
          name: 'Open Ledger',
          managers: 0,
        },
        status: 'unclaimed',
        created: {
          by: 'Public record',
          change: 'Built from the public record',
        },
        managers: [],
        actions: [
          { ref: ref(1), title: 'Fund the node', basis: 'public_record' },
        ],
        proposals: [
          {
            source: 'first-group',
            id: 'p-1',
            title: 'A public node',
            recordedOn: '2026-10-01',
          },
          {
            source: 'second-group',
            id: 'p-unknown',
            title: null,
            recordedOn: '2026-09-01',
          },
        ],
        groups: [],
        linksInForce: [],
      });
      expect(Date.now() - Date.parse(left.created.at)).toBeGreaterThan(
        299 * day,
      );
      expect(right).toMatchObject({
        entity: { id: claimed.id, managers: 1 },
        status: 'claimed_wallet_linked',
        managers: [{ name: 'Manager 1', role: 'Director' }],
        actions: [{ ref: ref(2), basis: 'lido_nation' }],
        groups: [{ slug: 'first-group', name: 'First Group' }],
        linksInForce: [{ action: { ref: ref(2) }, state: 'linked' }],
      });
      // The reviewer's network only: the mainnet tie is not listed.
      expect(right.actions).toHaveLength(1);
    });

    it('proposes the claimed entry, else the older, whichever is asked first', async () => {
      const older = await entry('Kijani Old', 200);
      const newer = await entry('Kijani New', 2);
      for (const [a, b] of [
        [older, newer],
        [newer, older],
      ])
        expect(
          ((await compare(a.slug, b.slug).expect(200)).body as MergeComparison)
            .proposedToStay,
        ).toBe(older.slug);
      await manager(newer, ama, 1);
      expect(
        (
          (await compare(older.slug, newer.slug).expect(200))
            .body as MergeComparison
        ).proposedToStay,
      ).toBe(newer.slug);
      await manager(older, ben, 1);
      expect(
        (
          (await compare(newer.slug, older.slug).expect(200))
            .body as MergeComparison
        ).proposedToStay,
      ).toBe(older.slug);
    });

    it('refuses an unknown address, an entry with itself and a missing other entry', async () => {
      const a = await entry('Solo Org', 10);
      await compare(a.slug, 'no-such-entry').expect(404);
      await compare('no-such-entry', a.slug).expect(404);
      await compare(a.slug, a.slug).expect(422);
      await compare(a.slug, a.oldSlug).expect(422);
      await get(`/entity-review/entities/${a.slug}/merge`, reviewer).expect(
        400,
      );
      // Like the look-up, the comparison ignores query parameters it does not read.
      const other = await entry('Solo Organisation', 20);
      await get(
        `/entity-review/entities/${a.slug}/merge?with=${other.slug}&_=1`,
        reviewer,
      ).expect(200);
    });
  });

  describe('merging', () => {
    /** Two entries with a little of everything, as a reviewer finds them. */
    const fixture = async () => {
      const claimed = await entry('Kijani Labs Ltd', 40);
      const unclaimed = await entry('Kijani Labs', 400);
      const amaClaim = await manager(claimed, ama, 30);
      await manager(unclaimed, ben, 3);
      await db.query('UPDATE entities SET approved_claim_count=0 WHERE id=$1', [
        unclaimed.id,
      ]);
      await db.query(
        `UPDATE entity_claims SET state='ended',ended_at=now(),ended_by='The entity' WHERE entity_id=$1`,
        [unclaimed.id],
      );
      await tie(claimed, 1, 'action_metadata');
      await tie(claimed, 2, 'lido_nation');
      await tie(unclaimed, 2, 'public_record');
      await tie(unclaimed, 3);
      await untie(claimed, 4);
      await untie(unclaimed, 5);
      await db.query(
        `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
        VALUES($1,'preview','first-group','p-1','public_record','2026-10-01','Public site')`,
        [unclaimed.id],
      );
      await db.query(
        `INSERT INTO entity_groups(entity_id,group_slug) VALUES($1,'first-group'),($2,'first-group'),($2,'second-group')`,
        [claimed.id, unclaimed.id],
      );
      await db.query(
        `INSERT INTO entity_dreps(entity_id,network,drep_id,basis,recorded_on,evidence)
        VALUES($1,'preview',$3,'public_record','2026-12-24','Own site'),($2,'preview',$4,'lido_nation','2026-12-23','Own repository')`,
        [claimed.id, unclaimed.id, claimed.slug, unclaimed.slug],
      );
      await db.query(
        `INSERT INTO entity_work_items(entity_id,kind,ref,shared,basis,recorded_on,evidence)
        SELECT e,'github_repository',r,r='both/repo','public_record','2026-12-29','Own site'
        FROM (VALUES($1,'both/repo'),($2,'both/repo'),($1,'one/'||$3),($2,'one/'||$4)) x(e,r)`,
        [claimed.id, unclaimed.id, claimed.slug, unclaimed.slug],
      );
      await db.query(
        `INSERT INTO entity_work_links(entity_id,kind,ref,network,award_source,award_id,status,basis,recorded_on,evidence)
        VALUES($1,'github_repository','one/'||$2,'preview','first-group','p-1','suggested','public_record','2026-12-29','Milestone report')`,
        [unclaimed.id, unclaimed.slug],
      );
      await db.query(
        `INSERT INTO entity_work_not_found(entity_id,work_type,recorded_on,looked_in)
        VALUES($1,'code','2026-12-30','Own site'),($2,'leaderboard_app','2026-12-30','cardano.org')`,
        [claimed.id, unclaimed.id],
      );
      await link(claimed, 1);
      await link(unclaimed, 3);
      await tieRequest(claimed, amaClaim, 7);
      await db.query(
        `INSERT INTO entity_figures(entity_id,figure,amount_lovelace,recorded_on,evidence) VALUES($1,'awarded',5000000,'2026-01-01','Report')`,
        [unclaimed.id],
      );
      await db.query(
        `INSERT INTO entity_disputes(reference,entity_id,network,subject,text,email) VALUES($1,$2,'preview','other','Two entries','d@x.example')`,
        [`dsp_${randomUUID()}`, unclaimed.id],
      );
      await db.query(
        `INSERT INTO entity_records(entity_id,change,author,recorded_at) VALUES($1,'Governance action tied','Lido Nation',now()-interval '100 days')`,
        [unclaimed.id],
      );
      return { claimed, unclaimed, amaClaim };
    };

    for (const direction of [
      'claimed into unclaimed',
      'unclaimed into claimed',
    ])
      it(`merges ${direction}: the old address redirects, ties and managers move, the Records join`, async () => {
        const { claimed, unclaimed } = await fixture();
        const [goes, stays] =
          direction === 'claimed into unclaimed'
            ? [claimed, unclaimed]
            : [unclaimed, claimed];
        const goesRecords = await db.query<unknown[]>(
          'SELECT * FROM entity_records WHERE entity_id=$1 ORDER BY id',
          [goes.id],
        );
        const merged = (
          await merge(goes.slug, stays.slug)
            .expect(200)
            .expect('Cache-Control', 'no-store')
        ).body as MergedEntities;
        expect(merged).toMatchObject({
          merged: { id: goes.id, slug: goes.slug, name: goes.name },
          into: { id: stays.id, slug: stays.slug, name: stays.name },
        });

        // The address that goes, and its earlier slug, answer with the redirect.
        for (const slug of [goes.slug, goes.oldSlug])
          expect((await get(`/entities/${slug}`).expect(200)).body).toEqual({
            slug: stays.slug,
            redirected: true,
          });
        expect(
          (await get(`/entities/${goes.slug}/record`).expect(200)).body,
        ).toEqual({
          slug: stays.slug,
          redirected: true,
        });

        // A DRep link moves with its evidence.
        expect(
          await db.query(
            `SELECT drep_id AS id,basis,evidence FROM entity_dreps WHERE entity_id=$1 ORDER BY drep_id COLLATE "C"`,
            [stays.id],
          ),
        ).toEqual(
          [
            { id: claimed.slug, basis: 'public_record', evidence: 'Own site' },
            {
              id: unclaimed.slug,
              basis: 'lido_nation',
              evidence: 'Own repository',
            },
          ].sort((a, b) => (a.id < b.id ? -1 : 1)),
        );

        // Ties of both, one of each.
        const detail = (
          await get(`/entity-review/entities/${stays.slug}`, reviewer).expect(
            200,
          )
        ).body as ReviewEntityDetail;
        expect(detail.actions.map((a) => [a.ref, a.basis]).sort()).toEqual(
          [
            [ref(1), 'action_metadata'],
            [ref(2), stays === claimed ? 'lido_nation' : 'public_record'],
            [ref(3), 'public_record'],
          ].sort(),
        );
        expect(detail.untiedActions.map((a) => a.ref).sort()).toEqual([
          ref(4),
          ref(5),
        ]);
        expect(detail.linksInForce.map((l) => l.action.ref).sort()).toEqual([
          ref(1),
          ref(3),
        ]);
        expect(detail.managers.map((m) => m.name)).toEqual(['Manager 1']);
        expect(detail.entity.managers).toBe(1);
        expect(detail.status).toBe('claimed_wallet_linked');
        expect(detail.waiting.ties).toBe(1);
        for (const [table, n] of [
          ['entity_proposals', 1],
          ['entity_groups', 2],
          ['entity_dreps', 2],
          ['entity_work_items', 3],
          ['entity_work_links', 1],
          // Both have code, so only the app that was not found is left.
          ['entity_work_not_found', 1],
          ['entity_figures', 1],
          ['entity_disputes', 1],
          ['entity_wallet_links', 2],
          ['entity_wallet_link_attempts', 2],
          ['entity_tie_requests', 1],
        ] as const) {
          const rows = await db.query<{ entity_id: string }[]>(
            `SELECT entity_id FROM ${table} WHERE entity_id=ANY($1)`,
            [[goes.id, stays.id]],
          );
          expect(rows.length, table).toBe(n);
          expect(
            rows.every((row) => row.entity_id === stays.id),
            table,
          ).toBe(true);
        }
        expect(await counts(goes)).toEqual({
          managers: 0,
          links: 0,
          status: 'unclaimed',
        });
        expect(await counts(stays)).toEqual({
          managers: 1,
          links: 2,
          status: 'claimed_wallet_linked',
        });

        // The manager can open Edit details at the new and the old address; the one who stopped cannot.
        for (const slug of [stays.slug, goes.slug]) {
          await get(`/entities/${slug}/details`, ama).expect(200);
          await get(`/entities/${slug}/details`, ben).expect(404);
        }

        // The directory, its search (and so the sitemap) and the reviewer's look-up list one entry.
        const [directory] = await db.query<{ data: { slug: string }[] }[]>(
          entitiesSql,
          ['%Kijani Labs%', null, null, 0, 100, 'name', 'asc'],
        );
        const pair = [goes.slug, stays.slug];
        expect(
          directory.data
            .map((row) => row.slug)
            .filter((slug) => pair.includes(slug)),
        ).toEqual([stays.slug]);
        const lookUp = (
          await get('/entity-review/entities?q=Kijani%20Labs', reviewer).expect(
            200,
          )
        ).body as ReviewEntitiesPage;
        expect(
          lookUp.data
            .map((row) => row.entity.slug)
            .filter((slug) => pair.includes(slug)),
        ).toEqual([stays.slug]);

        // Both Records, joined by date, with the merge entry newest; the entries that went are unchanged.
        const record = (
          await get(`/entities/${stays.slug}/record?pageSize=100`).expect(200)
        ).body as {
          data: {
            recordedAt: string;
            key?: string;
            change?: string;
            params?: object;
            author: string;
          }[];
        };
        expect(record.data[0]).toMatchObject({
          key: 'merged',
          params: { entry: goes.name },
          author: 'Lido Nation',
        });
        const dates = record.data.map((row) => Date.parse(row.recordedAt));
        expect(dates).toEqual([...dates].sort((a, b) => b - a));
        expect(
          record.data.filter(
            (row) => row.change === 'Built from the public record',
          ),
        ).toHaveLength(2);
        expect(
          record.data.some((row) => row.change === 'Governance action tied'),
        ).toBe(true);
        expect(
          await db.query(
            'SELECT * FROM entity_records WHERE entity_id=$1 ORDER BY id',
            [goes.id],
          ),
        ).toEqual(goesRecords);

        // Each manager of either entry is told, once; the audit names the reviewer.
        const [{ today }] = await db.query<{ today: string }[]>(
          `SELECT to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD') AS today`,
        );
        const messages = await db.query<
          {
            template_key: string;
            recipient_email: string;
            template_values: object;
          }[]
        >(
          'SELECT template_key,recipient_email,template_values FROM entity_messages ORDER BY recipient_email',
        );
        expect(messages.map((m) => m.template_key)).toEqual(['merged']);
        expect(messages[0].template_values).toEqual({
          source: goes.name,
          target: stays.name,
          date: today,
        });
        const [audit] = await db.query<
          {
            reviewer: string;
            decision: string;
            reason: string;
            details: object;
            record: string;
          }[]
        >(
          `SELECT reviewer_stake_address AS reviewer,decision,reason,details,record_id::text AS record
          FROM entity_review_audit WHERE entity_id=$1 AND decision='merged'`,
          [stays.id],
        );
        expect(audit).toEqual({
          reviewer,
          decision: 'merged',
          reason: 'The same organisation was listed twice',
          details: {
            mergedEntityId: goes.id,
            mergedSlug: goes.slug,
            endedClaimIds: [],
            supersededChangeIds: [],
          },
          record: merged.recordId,
        });
      });

    it('keeps the managers of both entries as managers, and tells each', async () => {
      const goes = await entry('Both Org', 50);
      const stays = await entry('Both Organisation', 60);
      await manager(goes, ama, 10);
      await manager(stays, cleo, 20);
      await merge(goes.slug, stays.slug).expect(200);
      for (const account of [ama, cleo])
        for (const slug of [stays.slug, goes.slug])
          await get(`/entities/${slug}/details`, account).expect(200);
      expect(await counts(stays)).toMatchObject({
        managers: 2,
        status: 'claimed',
      });
      const messages = await db.query<{ template_key: string }[]>(
        'SELECT template_key FROM entity_messages',
      );
      expect(messages.map((m) => m.template_key)).toEqual(['merged', 'merged']);
    });

    it('keeps a waiting claim on the entry that goes in its place in the queue', async () => {
      const goes = await entry('Queue Org', 50);
      const stays = await entry('Queue Organisation', 60);
      const first = await waitingClaim(goes, dina, 9);
      const second = await waitingClaim(stays, stranger, 4);
      const before = await db.query<{ submitted_at: Date }[]>(
        'SELECT submitted_at FROM entity_claims WHERE id=$1',
        [first],
      );
      await merge(goes.slug, stays.slug).expect(200);
      const queue = (
        await get('/entity-review/claims?pageSize=100', reviewer).expect(200)
      ).body as { data: { id: string; entity: { id: string } }[] };
      const mine = queue.data.filter((c) => [first, second].includes(c.id));
      expect(mine.map((c) => [c.id, c.entity.id])).toEqual([
        [first, stays.id],
        [second, stays.id],
      ]);
      expect(
        await db.query('SELECT submitted_at FROM entity_claims WHERE id=$1', [
          first,
        ]),
      ).toEqual(before);
    });

    it('keeps one approved claim when one account manages both, the earlier approval', async () => {
      const goes = await entry('Twin Org', 50);
      const stays = await entry('Twin Organisation', 60);
      const earlier = await manager(goes, ama, 40);
      const later = await manager(stays, ama, 5);
      const merged = (await merge(goes.slug, stays.slug).expect(200))
        .body as MergedEntities;
      expect(
        await db.query(
          `SELECT id::text,entity_id,state,ended_by,end_reason FROM entity_claims WHERE id=ANY($1) ORDER BY state`,
          [[earlier, later]],
        ),
      ).toEqual([
        {
          id: earlier,
          entity_id: stays.id,
          state: 'approved',
          ended_by: null,
          end_reason: null,
        },
        {
          id: later,
          entity_id: stays.id,
          state: 'ended',
          ended_by: 'Lido Nation',
          end_reason: `Merged: this account already manages ${stays.name}`,
        },
      ]);
      expect(await counts(stays)).toMatchObject({
        managers: 1,
        status: 'claimed',
      });
      const messages = await db.query<{ template_key: string }[]>(
        'SELECT template_key FROM entity_messages',
      );
      expect(messages.map((m) => m.template_key)).toEqual(['merged']);
      const [audit] = await db.query<
        { details: { endedClaimIds: string[] } }[]
      >(`SELECT details FROM entity_review_audit WHERE record_id=$1`, [
        merged.recordId,
      ]);
      expect(audit.details.endedClaimIds).toEqual([later]);
    });

    it('moves changes waiting and supersedes the older of two on one field', async () => {
      const goes = await entry('Change Org', 50);
      const stays = await entry('Change Organisation', 60);
      await manager(goes, ama, 10);
      await manager(stays, ben, 10);
      const [older, newer, website] = [
        randomUUID(),
        randomUUID(),
        randomUUID(),
      ];
      await db.query(
        `INSERT INTO entity_detail_changes(id,entity_id,field,old_value,new_value,submitted_by,submitted_at) VALUES
        ($1,$4,'name','"Change Org"','"Change Co"',$5,now()-interval '3 days'),
        ($2,$6,'name','"Change Organisation"','"Change Company"',$7,now()-interval '1 day'),
        ($3,$4,'website',NULL,'"https://change.example"',$5,now()-interval '2 days')`,
        [older, newer, website, goes.id, ama, stays.id, ben],
      );
      await merge(goes.slug, stays.slug).expect(200);
      expect(
        await db.query(
          `SELECT id::text,entity_id,state FROM entity_detail_changes WHERE id=ANY($1) ORDER BY submitted_at`,
          [[older, newer, website]],
        ),
      ).toEqual([
        { id: older, entity_id: stays.id, state: 'superseded' },
        { id: website, entity_id: stays.id, state: 'pending' },
        { id: newer, entity_id: stays.id, state: 'pending' },
      ]);
    });

    it('moves donor names and figures, and still refuses any other edit of them', async () => {
      const goes = await entry('Donor Org', 50);
      const stays = await entry('Donor Organisation', 60);
      await manager(goes, ama, 10);
      await donorName(goes);
      await db.query(
        `INSERT INTO entity_figures(entity_id,figure,amount_lovelace,recorded_on,evidence) VALUES($1,'returned',7,'2026-01-01','Report')`,
        [goes.id],
      );
      await merge(goes.slug, stays.slug).expect(200);
      expect(
        await db.query(
          'SELECT entity_id,removed_at FROM donation_donor_names WHERE entity_id=ANY($1)',
          [[goes.id, stays.id]],
        ),
      ).toEqual([{ entity_id: stays.id, removed_at: null }]);
      await expect(
        db.query(
          'UPDATE entity_figures SET amount_lovelace=8 WHERE entity_id=$1',
          [stays.id],
        ),
      ).rejects.toThrow(/append-only/);
      await expect(
        db.query('UPDATE entity_figures SET entity_id=$2 WHERE entity_id=$1', [
          stays.id,
          goes.id,
        ]),
      ).rejects.toThrow(/append-only/);
      await expect(
        db.query(
          'UPDATE donation_donor_names SET entity_id=$2 WHERE entity_id=$1',
          [stays.id, goes.id],
        ),
      ).rejects.toThrow(/immutable/);
      // Nothing more is written against the entry that went.
      await expect(
        db.query(
          `INSERT INTO entity_records(entity_id,change,author) VALUES($1,'Claim approved','Lido Nation')`,
          [goes.id],
        ),
      ).rejects.toThrow(/merged/);
      await expect(
        db.query('UPDATE entities SET approved_claim_count=1 WHERE id=$1', [
          goes.id,
        ]),
      ).rejects.toThrow(/merged/);
    });
  });

  it('moves the relationships and the roles of the entry that goes', async () => {
    const goes = await entry('Backed Org', 50);
    const stays = await entry('Backed Organisation', 60);
    const fund = await entry('Backing Fund', 70);
    await db.query(
      `INSERT INTO entity_relationships(entity_id,kind,of_entity_id,basis,recorded_on,evidence)
      VALUES($1,'investor',$2,'public_record','2026-12-31','https://example.test/')`,
      [fund.id, goes.id],
    );
    await db.query(
      "INSERT INTO people(id,slug,name) VALUES('per_00000000000000a1','invented','Invented Person')",
    );
    await db.query(
      `INSERT INTO person_roles(person_id,entity_id,kind,basis,recorded_on,evidence)
      VALUES('per_00000000000000a1',$1,'founder','public_record','2026-12-31','https://example.test/')`,
      [goes.id],
    );
    await merge(goes.slug, stays.slug).expect(200);
    expect(await db.query('SELECT entity_id,kind FROM person_roles')).toEqual([
      { entity_id: stays.id, kind: 'founder' },
    ]);
    expect(
      await db.query(
        'SELECT entity_id,kind,of_entity_id FROM entity_relationships',
      ),
    ).toEqual([
      { entity_id: fund.id, kind: 'investor', of_entity_id: stays.id },
    ]);
  });

  describe('refusals', () => {
    it('refuses an entry into itself, into one already merged, and one already merged, changing nothing', async () => {
      const a = await entry('Refuse A', 10);
      const b = await entry('Refuse B', 20);
      const c = await entry('Refuse C', 30);
      await merge(a.slug, a.slug).expect(422);
      await merge(a.slug, a.oldSlug).expect(422);
      await merge(a.slug, 'no-such-entry').expect(404);
      await merge(a.slug, b.slug).expect(200);
      const before = await snapshot();
      await merge(c.slug, a.slug).expect(409);
      await merge(a.slug, c.slug).expect(409);
      await merge(a.oldSlug, c.slug).expect(409);
      await compare(c.slug, a.slug).expect(409);
      expect(await snapshot()).toEqual(before);
      // The entry that stays may itself be merged later; both Records follow it.
      await merge(b.slug, c.slug).expect(200);
      expect((await get(`/entities/${a.slug}`).expect(200)).body).toEqual({
        slug: c.slug,
        redirected: true,
      });
      const record = (
        await get(`/entities/${c.slug}/record?pageSize=100`).expect(200)
      ).body as {
        data: { key?: string; params?: { entry: string } }[];
      };
      expect(
        record.data
          .filter((row) => row.key === 'merged')
          .map((row) => row.params?.entry),
      ).toEqual(['Refuse B', 'Refuse A']);
    });

    it('answers 409 with what to settle first, and changes nothing', async () => {
      const a = await entry('Conflict A', 10);
      const b = await entry('Conflict B', 20);
      const open = await waitingClaim(a, cleo, 3);
      const held = await manager(b, cleo, 3);
      const aManager = await manager(a, ama, 4);
      const bManager = await manager(b, ben, 4);
      await link(a, 1);
      await link(b, 1);
      await tie(a, 2);
      await untie(b, 2);
      await tieRequest(a, aManager, 3);
      await tieRequest(b, bManager, 3);
      const expected = [
        { kind: 'claims', claimIds: [open, held] },
        { kind: 'tie_requests', network: 'preview', actionRef: ref(3) },
        { kind: 'untied_action', network: 'preview', actionRef: ref(2) },
        { kind: 'wallet_links', network: 'preview', actionRef: ref(1) },
      ];
      expect(
        ((await compare(a.slug, b.slug).expect(200)).body as MergeComparison)
          .blockers,
      ).toEqual(expected);
      const before = await snapshot();
      const refused = await merge(a.slug, b.slug).expect(409);
      expect(refused.body).toEqual({
        statusCode: 409,
        error: 'Conflict',
        message: 'Settle these before the entries can be merged.',
        blockers: expected,
      });
      expect(await snapshot()).toEqual(before);
    });

    it('refuses a row written against the entry that goes while the merge holds it', async () => {
      const goes = await entry('Racing Org', 10);
      const stays = await entry('Racing Organisation', 20);
      const merging = db.createQueryRunner();
      await merging.connect();
      try {
        await merging.startTransaction();
        await merging.manager.query(
          'SELECT id FROM entities WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',
          [[goes.id, stays.id]],
        );
        const [record] = await merging.manager.query<{ id: string }[]>(
          `INSERT INTO entity_records(entity_id,change,author) VALUES($1,'Merged','Lido Nation') RETURNING id`,
          [stays.id],
        );
        await merging.manager.query(
          'INSERT INTO entity_merges(entity_id,into_entity_id,record_id) VALUES($1,$2,$3)',
          [goes.id, stays.id, record.id],
        );
        // A claim sent by someone who opened the entry before the merge: it waits for the merge.
        const late = waitingClaim(goes, dina, 0).then(
          () => 'written',
          (error: Error) => error.message,
        );
        await expect
          .poll(
            async () =>
              (
                await admin.query<{ waiting: number }[]>(
                  `SELECT count(*)::int AS waiting FROM pg_stat_activity
                  WHERE wait_event_type='Lock' AND query LIKE 'INSERT INTO entity_claims%'`,
                )
              )[0].waiting,
          )
          .toBeGreaterThan(0);
        await merging.commitTransaction();
        expect(await late).toMatch(/merged into another/);
        expect(
          await db.query('SELECT id FROM entity_claims WHERE entity_id=$1', [
            goes.id,
          ]),
        ).toEqual([]);
      } finally {
        if (merging.isTransactionActive) await merging.rollbackTransaction();
        await merging.release();
      }
    });

    it('takes a later import of work for the entry that went, and stops one of its ties', async () => {
      const goes = await entry('Import Org', 10);
      const stays = await entry('Import Organisation', 20);
      await merge(goes.slug, stays.slug).expect(200);
      const sourced = {
        basis: 'public_record',
        recordedOn: '2026-12-30',
        evidence: 'Own site',
      };
      const [identity] = await db.query<{ kind: string }[]>(
        'SELECT id,slug,kind FROM entities WHERE id=$1',
        [goes.id],
      );
      const load = (lists: object) =>
        seedEntityCatalogue(db, {
          version: randomUUID(),
          entities: [
            {
              ...identity,
              details: [
                {
                  field: 'name',
                  value: 'Import Org',
                  source: 'public_record',
                  recordedOn: '2026-12-30',
                  evidence: 'Own site',
                },
              ],
              actions: [],
              proposals: [],
              groups: [],
              dreps: [],
              ...lists,
            },
          ],
        });
      await load({
        work: [{ kind: 'github_organisation', ref: 'import-org', ...sourced }],
        nothingFound: [
          {
            type: 'leaderboard_app',
            recordedOn: '2026-12-30',
            lookedIn: 'cardano.org',
          },
        ],
      });
      for (const table of ['entity_work_items', 'entity_work_not_found'])
        expect(
          await db.query(
            `SELECT entity_id FROM ${table} WHERE entity_id IN ($1,$2)`,
            [goes.id, stays.id],
          ),
          table,
        ).toEqual([{ entity_id: stays.id }]);
      await expect(load({ groups: ['first-group'] })).rejects.toThrow(
        'This entry was merged into another',
      );
    });

    it('leaves both entries as they were when the merge fails halfway', async () => {
      const goes = await entry('Halfway Org', 10);
      const stays = await entry('Halfway Organisation', 20);
      await manager(goes, ama, 5);
      await tie(goes, 1);
      await link(goes, 1);
      await db.query(
        `INSERT INTO entity_disputes(reference,entity_id,network,subject,text,email) VALUES($1,$2,'preview','other','Two entries','d@x.example')`,
        [`dsp_${randomUUID()}`, goes.id],
      );
      await db.query(`CREATE FUNCTION fail_merge() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'forced failure'; END $$;
        CREATE TRIGGER fail_merge BEFORE UPDATE ON entity_disputes FOR EACH ROW EXECUTE FUNCTION fail_merge();`);
      const before = await snapshot();
      try {
        await merge(goes.slug, stays.slug).expect(500);
      } finally {
        await db.query(
          'DROP TRIGGER fail_merge ON entity_disputes; DROP FUNCTION fail_merge();',
        );
      }
      expect(await snapshot()).toEqual(before);
      expect(
        (await get(`/entities/${goes.slug}/record`).expect(200)).body,
      ).toMatchObject({
        data: [{ change: 'Built from the public record' }],
      });
      await merge(goes.slug, stays.slug).expect(200);
    });
  });

  it('reverses both migrations cleanly', async () => {
    const r = db.createQueryRunner();
    await r.connect();
    try {
      await r.startTransaction();
      await new EntityPeople1798711300000().down(r);
      await new EntityRelationships1798711200000().down(r);
      await new EntityWorkNotFound1798583000000().down(r);
      await new EntityWorkRecords1798452000000().down(r);
      await new EntityMergeMoves1796425600000().down(r);
      await new EntityMerges1796425500000().down(r);
      await new EntityMerges1796425500000().up(r);
      await new EntityMergeMoves1796425600000().up(r);
      await new EntityWorkRecords1798452000000().up(r);
      await new EntityWorkNotFound1798583000000().up(r);
      await new EntityRelationships1798711200000().up(r);
      await new EntityPeople1798711300000().up(r);
      await r.rollbackTransaction();
    } finally {
      await r.release();
    }
  });
});
