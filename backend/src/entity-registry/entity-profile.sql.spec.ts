import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { SyncedProposalsReader } from '../actions-proposals/synced-proposals.reader';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntitySuppliedFigures1796410000000 } from '../migrations/1796410000000-EntitySuppliedFigures';
import { EntityProfileProvenance1796412000000 } from '../migrations/1796412000000-EntityProfileProvenance';
import { EntityWalletLinks1796424000000 } from '../migrations/1796424000000-EntityWalletLinks';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { EntityDRepLinks1798200838000 } from '../migrations/1798200838000-EntityDRepLinks';
import { entityFunds, type FundsPart } from './entity-funds';
import { EntityFundsService } from './entity-funds.service';
import { EntityProfileService } from './entity-profile.service';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!url)('entity profile reads and the connection pool', () => {
  // Longer than the wait for a connection, so a lock-up reports that wait.
  vi.setConfig({ testTimeout: 30_000 });

  const schema = `entity_profile_${randomUUID().replaceAll('-', '')}`;
  const proposal = 'a'.repeat(24);
  let admin: DataSource;
  let db: DataSource | undefined;

  const connect = (max: number) =>
    new DataSource({
      type: 'postgres',
      url,
      extra: {
        options: `-c search_path=${schema}`,
        max,
        // A read that waits for a second connection fails here instead of hanging.
        connectionTimeoutMillis: 10_000,
      },
    }).initialize();
  const serviceOn = (
    pool: DataSource,
    gateway = {} as never,
    funds?: Pick<EntityFundsService, 'read'>,
  ) => {
    const governance = { getChainEpoch: () => Promise.resolve(601) } as never;
    return new EntityProfileService(
      pool,
      new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
      governance,
      (funds as EntityFundsService) ??
        new EntityFundsService(pool, governance, gateway),
      gateway,
      new FundingGroupsService(pool),
      new SyncedProposalsReader(pool),
    );
  };

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const pool = await connect(1);
    const r = pool.createQueryRunner();
    await r.startTransaction();
    for (const migration of [
      new FundingGroups1796175000000(),
      new EntityRegistry1796400000000(),
      new EntitySuppliedFigures1796410000000(),
      new EntityProfileProvenance1796412000000(),
      new EntityWalletLinks1796424000000(),
      new EntityMerges1796425500000(),
      new EntityTieRoles1797001008000(),
      new BudgetUpstreamStorage1797001009000(),
      new EntityDRepLinks1798200838000(),
    ])
      await migration.up(r);
    await r.query(`
      INSERT INTO entities(id,slug,kind) VALUES('ent_pool','pool','company'),('ent_group','pool-group','company');
      INSERT INTO entity_slugs(slug,entity_id) VALUES('pool','ent_pool'),('old-pool','ent_pool'),('pool-group','ent_group');
      INSERT INTO entity_details VALUES
        ('ent_pool','name','"Pool"','public_record','2026-12-01','Fixture record'),
        ('ent_group','name','"Pool group"','public_record','2026-12-01','Fixture record');
      INSERT INTO entity_groups(entity_id,group_slug) VALUES('ent_group','intersect');
      INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
        VALUES('ent_pool','mainnet','intersect','${proposal}','public_record','2026-12-01','Fixture record');
      INSERT INTO budget_upstream_source(group_slug,cycle_slug,module_vote_slug,last_success_at)
        SELECT group_slug,slug,'fixture',now() FROM funding_cycles WHERE group_slug='intersect' ORDER BY position LIMIT 1;
      INSERT INTO budget_upstream_proposal(group_slug,cycle_slug,ballot_proposal_id,payload,read_at)
        SELECT group_slug,cycle_slug,'${proposal}','{"ballot":{"title":"Pool proposal"}}',now() FROM budget_upstream_source;`);
    await r.commitTransaction();
    await r.release();
    await pool.destroy();
  });
  afterEach(async () => {
    await db?.destroy();
    db = undefined;
  });
  afterAll(async () => {
    if (!admin?.isInitialized) return;
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.destroy();
  });

  const page = {
    totalItems: 1,
    data: [{ id: proposal, title: 'Pool proposal' }],
  };

  it('a read needs one connection, also for a proposal known only upstream', async () => {
    db = await connect(1);
    const service = serviceOn(db);
    const profile = await service.read('pool');
    expect(profile).toMatchObject({ slug: 'pool', proposals: page });
    expect(profile).not.toHaveProperty('ties');
    await expect(
      service.proposals('pool', { page: 1, pageSize: 3 }),
    ).resolves.toMatchObject(page);
  });

  it('names the actions behind the awards, and keeps an award whose title is unknown (#908)', async () => {
    db = await connect(1);
    const known = `${'1'.repeat(64)}#0`;
    const unknown = `${'2'.repeat(64)}#0`;
    const award = (id: string, lovelace: bigint): FundsPart => {
      const awarded = {
        availability: 'measured' as const,
        lovelace,
        readAt: '2026-12-01',
        source: null,
        verified: true,
      };
      return {
        awarded,
        distributed: awarded,
        returned: awarded,
        from: { kind: 'action', id, title: null },
      };
    };
    const [tx_hash] = known.split('#');
    const gateway = {
      byIds: vi.fn(() =>
        Promise.resolve(
          new Map([
            [
              known,
              {
                tx_hash,
                cert_index: 0,
                governance_type: 'treasury_withdrawals',
                status: 'enacted',
                submitted_at: null,
                expiration: 606,
                anchor_url: 'https://example.org/1.jsonld',
                anchor_hash: 'hash1',
              },
            ],
          ]),
        ),
      ),
      anchor: vi.fn(() =>
        Promise.resolve({
          state: 'match',
          document: { body: { title: 'Fund the node' } },
        }),
      ),
    };
    const funds = entityFunds([
      award(known, 1_000_000n),
      award(unknown, 2_000_000n),
    ]);
    const profile = await serviceOn(db, gateway as never, {
      read: () => Promise.resolve(new Map([['ent_pool', funds]])),
    }).read('pool');
    const ada = (amount: string) => ({ ticker: 'ADA', amount });
    expect(profile).toMatchObject({
      awardedTotals: { totals: [ada('3')] },
      awardItems: [
        { kind: 'action', id: unknown, title: null, amount: ada('2') },
        {
          kind: 'action',
          id: known,
          title: 'Fund the node',
          amount: ada('1'),
        },
      ],
    });
    expect(profile).not.toHaveProperty('chainEpoch');
    expect(profile).not.toHaveProperty('funds.awards');
  });

  it('more reads than connections all finish', async () => {
    db = await connect(10);
    const service = serviceOn(db);
    const reads = await Promise.allSettled(
      Array.from({ length: 40 }, () => service.read('pool')),
    );
    expect(reads.filter(({ status }) => status === 'rejected')).toEqual([]);
  });

  it('an earlier address redirects both reads, without proposals', async () => {
    db = await connect(1);
    const service = serviceOn(db);
    const redirect = { slug: 'pool', redirected: true };
    await expect(service.read('old-pool')).resolves.toEqual(redirect);
    await expect(
      service.proposals('old-pool', { page: 1, pageSize: 3 }),
    ).resolves.toEqual(redirect);
  });

  it('an entity that is a funding group leaves its proposals to the group page', async () => {
    db = await connect(1);
    const service = serviceOn(db);
    const profile = await service.read('pool-group');
    expect(profile).toMatchObject({
      slug: 'pool-group',
      alsoOn1694: { groups: [{ slug: 'intersect' }] },
    });
    expect(profile).not.toHaveProperty('proposals');
    expect(profile).not.toHaveProperty('ties');
    await expect(
      service.proposals('pool-group', { page: 1, pageSize: 3 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
