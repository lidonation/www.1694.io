import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import catalystRows from '../../test/fixtures/catalyst-explorer-2026-12-28.json';
import { actionReads, chainAction } from '../../test/gateway-actions.fake';
import { createTreasuryTables } from '../../test/treasury-ledger';
import type { GatewayActions } from '../governance/gateway-actions';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { EntityWorkRecords1798452000000 } from '../migrations/1798452000000-EntityWorkRecords';
import { EntityWorkNotFound1798583000000 } from '../migrations/1798583000000-EntityWorkNotFound';
import { GithubRepositories1798509600000 } from '../migrations/1798509600000-GithubRepositories';
import { RepositoryReach1798800000000 } from '../migrations/1798800000000-RepositoryReach';
import { AppLeaderboard1798570800000 } from '../migrations/1798570800000-AppLeaderboard';
import { upstreamProposalSchema } from '../catalyst/shared/upstream';
import type { CatalystProposalsService } from './catalyst-proposals.service';
import { EntityAwardsService } from './entity-awards.service';
import type { EntityBodyOfWork } from './entity-body-of-work.contract';
import { EntityBodyOfWorkService } from './entity-body-of-work.service';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

const NOW = new Date('2026-12-30T12:00:00Z');
const TODAY = '2026-12-30T04:20:00.000Z';
const WEEK = '2026-01-05';
const WITHDRAWAL = `${'a'.repeat(64)}#0`;
const OPEN_REQUEST = `${'b'.repeat(64)}#1`;
const catalystRow = upstreamProposalSchema.parse(
  catalystRows.txpipe.find((row) => row.funding_status === 'funded'),
);
const weeks = (counts: Record<number, number> = {}) =>
  Array.from({ length: 52 }, (_, i) => counts[i] ?? 0);

const roundRow = (id: string, more: object) => ({
  id,
  title: `Title of ${id}`,
  kind: 'award',
  vendor: null,
  requested: { availability: 'not published', reason: 'Fixture' },
  awarded: { availability: 'not published', reason: 'Fixture' },
  paid: { availability: 'not published', reason: 'Fixture' },
  statusEvidence: { mark: 'verified', note: 'Fixture' },
  action: null,
  recipientAddress: null,
  distributionTransaction: null,
  filters: {},
  poll: null,
  updatedAt: null,
  reachedSteps: ['paid'],
  ...more,
});

/** One company with an award from three sources, over a fake chain and Catalyst Explorer. */
describe.skipIf(!url)("an entity's body of work (PostgreSQL)", () => {
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
  const schema = `body_of_work_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;

  const chain = actionReads(() =>
    Promise.resolve({
      actions: [
        chainAction(WITHDRAWAL, {
          governance_type: 'treasury_withdrawals',
          ratified_epoch: 579,
          enacted_epoch: 580,
        }),
      ],
      updatedAt: TODAY,
      epoch: 700,
    }),
  );
  const gateway = {
    ...chain,
    byIds: vi.fn(chain.byIds),
    point: () => Promise.resolve({ updatedAt: TODAY, epoch: 700 }),
    anchor: () =>
      Promise.resolve({
        state: 'match',
        document: { body: { title: 'Fund the tools' } },
      }),
    withdrawals: () =>
      Promise.resolve([{ address: 'stake1u', amountLovelace: '5000000' }]),
    epochBounds: () => Promise.resolve(new Map()),
  };
  const catalyst = { known: vi.fn() };
  const saveCatalyst = (readAt: string) =>
    catalyst.known.mockImplementation((slugs: string[]) =>
      Promise.resolve(
        new Map(slugs.map((slug) => [slug, { rows: [catalystRow], readAt }])),
      ),
    );
  const service = () => {
    const config = new ConfigService({ CARDANO_NETWORK: 'mainnet' });
    return new EntityBodyOfWorkService(
      db,
      config,
      new EntityAwardsService(
        db,
        config,
        { getChainEpoch: () => Promise.resolve(701) } as never,
        gateway as unknown as GatewayActions,
        catalyst as unknown as CatalystProposalsService,
      ),
    );
  };
  const read = async (slug = 'txpipe') =>
    (await service().read(slug)) as EntityBodyOfWork;

  const item = (kind: string, ref: string, shared = false, by = 'ent_txpipe') =>
    db.query(
      `INSERT INTO entity_work_items VALUES($1,$2,$3,$4,'public_record','2026-12-29','Private evidence')`,
      [by, kind, ref, shared],
    );
  const link = (
    [kind, ref]: [string, string],
    [source, id]: [string, string],
    reviewer: string | null = null,
    network = 'mainnet',
  ) =>
    db.query(
      `INSERT INTO entity_work_links VALUES('ent_txpipe',$1,$2,$3,$4,$5,CASE WHEN $6::text IS NULL THEN 'suggested' ELSE 'confirmed' END,
        $6,CASE WHEN $6::text IS NULL THEN NULL ELSE '2026-12-30'::date END,'public_record','2026-12-29','Private evidence')`,
      [kind, ref, network, source, id, reviewer],
    );
  /** What the daily job saves for a repository that these items bring. */
  const saved = async (
    name: string,
    items: [kind: string, ref: string, by?: string][],
    {
      commits = weeks(),
      readAt = TODAY,
      firstWeek = WEEK,
      missingSince = null,
    } = {},
  ) => {
    await db.query(
      `INSERT INTO github_repositories(id,name,url,checked_at,missing_since,read_at,description,language,default_branch,last_commit_at,first_week,weekly_commits,weekly_versions)
       VALUES($1,$1,'https://github.com/'||$1,$2,$3,$4,'What it does','Rust','main','2024-02-01T10:00:00Z',$5,$6,$7)`,
      [
        name,
        TODAY,
        missingSince,
        readAt,
        readAt && firstWeek,
        readAt && commits,
        readAt && weeks(),
      ],
    );
    for (const [kind, ref, by = 'ent_txpipe'] of items)
      await db.query(
        'INSERT INTO entity_work_repositories VALUES($1,$2,$3,$4)',
        [by, kind, ref, name],
      );
  };

  /** What the hourly job saves for a repository: who uses it, by name and stars. */
  const usedBy = async (
    repository: string,
    users: Record<string, number>,
    { packages = 1, complete = true, readAt = TODAY } = {},
  ) => {
    await db.query(`INSERT INTO repository_usage VALUES($1,$2,$2,$3,$4,$5)`, [
      repository,
      readAt,
      packages,
      packages ? '2026-12-01T00:00:00Z' : null,
      complete,
    ]);
    for (const [name, stars] of Object.entries(users))
      await db.query('INSERT INTO repository_dependents VALUES($1,$2,$3,$4)', [
        repository,
        name.startsWith('https:') ? name : `https://github.com/${name}`,
        name.replace('https://gitlab.com/', ''),
        stars,
      ]);
  };

  const organisation: [string, string] = ['github_organisation', 'txpipe'];
  const pallas: [string, string] = ['github_repository', 'txpipe/pallas'];
  const app: [string, string] = ['leaderboard_app', 'swap'];
  const treasury: [string, string] = ['cardano_treasury', WITHDRAWAL];
  const dao: [string, string] = ['cardano-builder-dao', 'dao-1'];
  const fund: [string, string] = ['project_catalyst', catalystRow.id];

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    for (const migration of [
      new FundingGroups1796175000000(),
      new EntityRegistry1796400000000(),
      new EntityMerges1796425500000(),
      new EntityTieRoles1797001008000(),
      new BudgetUpstreamStorage1797001009000(),
      new EntityWorkRecords1798452000000(),
      new EntityWorkNotFound1798583000000(),
      new GithubRepositories1798509600000(),
      new AppLeaderboard1798570800000(),
      new RepositoryReach1798800000000(),
    ])
      await db.transaction((tx) => migration.up(tx.queryRunner));
    await createTreasuryTables(db);
    await db.query(`
      WITH added AS (INSERT INTO entities(id,slug,kind)
        VALUES('ent_txpipe','txpipe','company'),('ent_co_builder','co-builder','company'),('ent_nothing','nothing','company')
        ON CONFLICT DO NOTHING RETURNING id,slug)
      INSERT INTO entity_slugs(slug,entity_id) SELECT slug,id FROM added;
      INSERT INTO entity_slugs(slug,entity_id) VALUES('old-txpipe','ent_txpipe')`);
    const round = (group: string, rows: object[]) =>
      db.query(
        `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record) VALUES($1,'fixture',99,'2026-01-01','2026-12-31',$2)`,
        [
          group,
          JSON.stringify({
            label: 'A round',
            proposalList: { readAt: '2026-12-28', rows },
          }),
        ],
      );
    await round('intersect', [
      roundRow('budget-1', {
        kind: 'proposal',
        action: { id: WITHDRAWAL },
        detail: { legacyIds: ['old-budget-1'] },
      }),
    ]);
    await round('cardano-builder-dao', [
      roundRow('dao-1', { distributionDate: '2026-03-18' }),
      roundRow('dao-2', { distributionDate: '2026-02-18' }),
      roundRow('dao-refused', { kind: 'proposal' }),
    ]);
  });
  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    saveCatalyst(TODAY);
    await db.query(`
      TRUNCATE entity_work_items,github_repositories,app_leaderboard_snapshots CASCADE;
      DELETE FROM entity_governance_actions WHERE entity_id='ent_txpipe';
      DELETE FROM entity_proposals WHERE entity_id='ent_txpipe'`);
    await db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
       VALUES('ent_txpipe','mainnet',$1,'public_record','2026-12-28','Fixture')`,
      [WITHDRAWAL],
    );
    await db.query(
      `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
       SELECT 'ent_txpipe','mainnet',source,id,'public_record','2026-12-28','Fixture' FROM (VALUES('intersect','old-budget-1'),
         ('cardano-builder-dao','dao-1'),('cardano-builder-dao','dao-2'),('cardano-builder-dao','dao-refused')) t(source,id)`,
    );
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('puts each award with its work, and keeps the rest apart', async () => {
    await item(...organisation);
    await item(...pallas);
    await item(...app);
    await saved('txpipe/unfunded', [organisation], {
      commits: weeks({ 51: 9 }),
    });
    await saved('txpipe/Pallas', [organisation, pallas]);
    await link(pallas, treasury, 'Secret Reviewer');
    await link(app, dao);
    const work = await read();
    // No commits this year, and still first: it is the funded one.
    expect(work.repositories).toMatchObject([
      {
        name: 'txpipe/Pallas',
        url: 'https://github.com/txpipe/Pallas',
        description: 'What it does',
        language: 'Rust',
        shared: false,
        missingSince: null,
        activity: {
          readAt: TODAY,
          defaultBranch: 'main',
          lastCommitAt: '2024-02-01T10:00:00.000Z',
          firstWeek: WEEK,
          weeklyCommits: weeks(),
          commits: 0,
        },
        awards: [
          {
            link: 'confirmed',
            organisation: null,
            source: 'cardano-treasury',
            award: { id: WITHDRAWAL, title: 'Fund the tools' },
          },
        ],
      },
      { name: 'txpipe/unfunded', activity: { commits: 9 }, awards: [] },
    ]);
    expect(work.apps).toMatchObject([
      {
        label: 'swap',
        status: 'not_read',
        awards: [{ link: 'suggested', award: { id: 'dao-1' } }],
      },
    ]);
    expect(work.awardsWithoutWork.map(({ id }) => id)).toEqual([
      'dao-2',
      catalystRow.id,
    ]);
    expect(work.sources.funding).toMatchObject([
      {
        source: 'cardano-treasury',
        awards: 1,
        totals: [{ meaning: 'withdrawn', currency: 'ADA', value: '5' }],
        outOfDate: false,
      },
      {
        source: 'cardano-builder-dao',
        awards: 2,
        notPublished: 2,
        outOfDate: false,
      },
      { source: 'project-catalyst', awards: 1, outOfDate: false },
    ]);
    expect(JSON.stringify(work)).not.toMatch(
      /Secret Reviewer|Private evidence/,
    );
  });

  it('lists a repository with five awards once, each award once, newest first', async () => {
    await item(...organisation);
    await item(...pallas);
    await saved('txpipe/pallas', [organisation, pallas]);
    await db.query(
      `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList,rows}',record->'proposalList'->'rows'||$1::jsonb)
       WHERE group_slug='cardano-builder-dao' AND slug='fixture'`,
      [JSON.stringify([roundRow('dao-3', { distributionDate: '2026-01-18' })])],
    );
    await db.query(
      `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
       VALUES('ent_txpipe','mainnet','cardano-builder-dao','dao-3','public_record','2026-12-28','Fixture')`,
    );
    await link(pallas, treasury);
    // The same withdrawal, by the budget proposal that asked for it, and checked.
    await link(pallas, ['intersect', 'old-budget-1'], 'A');
    await link(pallas, dao);
    await link(pallas, ['cardano-builder-dao', 'dao-3']);
    await link(pallas, fund);
    // For the whole organisation. The direct link to dao-1 says more; a checked one wins.
    await link(organisation, dao);
    await link(organisation, ['cardano-builder-dao', 'dao-2']);
    await link(organisation, fund, 'A');
    const { repositories, awardsWithoutWork } = await read();
    expect(repositories).toHaveLength(1);
    expect(
      repositories[0].awards.map((a) => [a.award.id, a.link, a.organisation]),
    ).toEqual([
      ['dao-1', 'suggested', null],
      ['dao-2', 'suggested', 'txpipe'],
      ['dao-3', 'suggested', null],
      [WITHDRAWAL, 'confirmed', null],
      [catalystRow.id, 'confirmed', 'txpipe'],
    ]);
    expect(awardsWithoutWork).toEqual([]);
  });

  it('leaves out a link to a request nobody funded, and one of another network', async () => {
    await item(...pallas);
    await saved('txpipe/pallas', [pallas]);
    await link(pallas, ['cardano-builder-dao', 'dao-refused']);
    await link(pallas, dao, null, 'preview');
    const { repositories, awardsWithoutWork } = await read();
    expect(repositories[0].awards).toEqual([]);
    expect(awardsWithoutWork.map(({ id }) => id)).toContain('dao-1');
  });

  it('keeps a link to a treasury action that is not an award apart from the awards', async () => {
    await item(...organisation);
    await item(...pallas);
    await item(...app);
    await saved('txpipe/pallas', [organisation, pallas]);
    const open: [string, string] = ['cardano_treasury', OPEN_REQUEST];
    await link(pallas, treasury);
    await link(organisation, open);
    await link(pallas, open);
    await link(pallas, ['cardano-builder-dao', 'dao-refused']);
    await link(app, open, 'Secret Reviewer');
    const { repositories, apps, awardsWithoutWork } = await read();
    expect(repositories).toMatchObject([
      {
        awards: [{ award: { id: WITHDRAWAL } }],
        requests: [
          { link: 'suggested', organisation: null, action: OPEN_REQUEST },
        ],
      },
    ]);
    expect(apps).toMatchObject([
      {
        awards: [],
        requests: [
          { link: 'confirmed', organisation: null, action: OPEN_REQUEST },
        ],
      },
    ]);
    expect(awardsWithoutWork.map(({ id }) => id)).not.toContain(OPEN_REQUEST);
  });

  it("returns a shared repository without counting its commits as the entity's", async () => {
    await item(...organisation);
    await saved('txpipe/own', [organisation], {
      commits: weeks({ 0: 100, 1: 3, 51: 4 }),
    });
    // Read a week later than the other, so the first week of that one is over a year ago.
    await saved('txpipe/newer', [organisation], {
      commits: weeks({ 0: 1 }),
      firstWeek: '2026-01-12',
    });
    // Shared by the record of the other entity, which the daily job has not followed yet.
    await item('github_repository', 'txpipe/amaru', true, 'ent_co_builder');
    await saved('txpipe/Amaru', [organisation], { commits: weeks({ 3: 50 }) });
    // Reached through the other's organisation, although nobody marked it.
    await item('github_organisation', 'other', false, 'ent_co_builder');
    await saved(
      'other/moved',
      [organisation, ['github_organisation', 'other', 'ent_co_builder']],
      { commits: weeks({ 3: 60 }) },
    );
    const { repositories, commits } = await read();
    expect(
      repositories.map((r) => [r.name, r.shared, r.activity.commits]),
    ).toEqual([
      ['txpipe/own', false, 107],
      ['other/moved', true, 60],
      ['txpipe/Amaru', true, 50],
      ['txpipe/newer', false, 1],
    ]);
    expect(commits).toEqual({
      firstWeek: '2026-01-12',
      total: 8,
      repositories: 2,
    });
  });

  it('keeps a repository that has no reading or is gone, and says so', async () => {
    await item(...organisation);
    await item(...pallas);
    await item('github_repository', 'pragma-org/amaru', true);
    await saved('txpipe/unread', [organisation], { readAt: null });
    await saved('txpipe/gone', [organisation], {
      readAt: '2026-06-01T00:00:00Z',
      missingSince: '2026-06-02T00:00:00Z',
    });
    await link(pallas, dao);
    const { repositories, sources } = await read();
    expect(repositories).toMatchObject([
      {
        name: 'txpipe/pallas',
        url: 'https://github.com/txpipe/pallas',
        shared: false,
        activity: null,
        awards: [{ award: { id: 'dao-1' } }],
      },
      {
        name: 'txpipe/gone',
        missingSince: '2026-06-02T00:00:00.000Z',
        activity: { readAt: '2026-06-01T00:00:00.000Z' },
      },
      { name: 'pragma-org/amaru', shared: true, activity: null },
      { name: 'txpipe/unread', activity: null },
    ]);
    // The one that is gone was looked for today, so GitHub is not behind.
    expect(sources.github).toEqual({
      availability: 'read',
      readAt: TODAY,
      outOfDate: false,
      repositoriesNotRead: 3,
    });
  });

  it('lists a repository once before the daily job has followed its own record', async () => {
    await item(...organisation);
    await item(...pallas);
    // The last run came to it through the organisation only.
    await saved('txpipe/Pallas', [organisation], { commits: weeks({ 3: 5 }) });
    await link(pallas, dao);
    const { repositories, sources } = await read();
    expect(repositories).toMatchObject([
      {
        name: 'txpipe/Pallas',
        activity: { commits: 5 },
        awards: [{ link: 'suggested', award: { id: 'dao-1' } }],
      },
    ]);
    expect(sources.github.repositoriesNotRead).toBe(0);
  });

  it('shares a repository that another entity has on record, before the daily job follows it', async () => {
    await item(...organisation);
    await saved('txpipe/Pallas', [organisation], { commits: weeks({ 3: 5 }) });
    await item(...pallas, false, 'ent_co_builder');
    const { repositories, commits } = await read();
    expect(repositories).toMatchObject([{ shared: true }]);
    expect(commits).toBeNull();
  });

  it('does not call GitHub read when the only repository went before its first reading', async () => {
    await item(...pallas);
    await saved('txpipe/pallas', [pallas], {
      readAt: null,
      missingSince: '2026-06-02T00:00:00Z',
    });
    const { repositories, sources } = await read();
    expect(repositories).toMatchObject([{ activity: null }]);
    expect(sources.github).toEqual({
      availability: 'not read',
      repositoriesNotRead: 1,
    });
  });

  it('returns contributors and forks, and null when the last reading had neither', async () => {
    await item(...organisation);
    await saved('txpipe/old', [organisation]);
    await saved('txpipe/new', [organisation]);
    await db.query(
      `UPDATE github_repositories SET contributors=0,forks=108 WHERE id='txpipe/new'`,
    );
    expect((await read()).repositories).toMatchObject([
      { name: 'txpipe/new', activity: { contributors: 0, forks: 108 } },
      { name: 'txpipe/old', activity: { contributors: null, forks: null } },
    ]);
  });

  it("returns who uses a repository without the entity's own, most stars first", async () => {
    await item(...organisation);
    await item('github_organisation', 'txpipe-labs');
    await item('github_repository', 'pragma-org/amaru', true);
    await saved('txpipe/Pallas', [organisation]);
    await saved('pragma-org/amaru', [
      ['github_repository', 'pragma-org/amaru'],
    ]);
    await usedBy('txpipe/Pallas', {
      'TxPipe/oura': 300,
      'txpipe-labs/tool': 50,
      'Pragma-org/Amaru': 40,
      'small/app': 1,
      'big/app': 200,
      // The same owner name elsewhere is somebody else.
      'https://gitlab.com/txpipe/other': 2,
    });
    await usedBy('pragma-org/amaru', { 'pragma-org/docs': 1, 'txpipe/x': 1 });
    const { repositories, sources } = await read();
    const [amaru, pallas] = repositories;
    expect(pallas.usedBy).toEqual({
      readAt: TODAY,
      figuresFrom: '2026-12-01T00:00:00.000Z',
      packages: 1,
      projects: 3,
      complete: true,
      top: [
        { name: 'big/app', url: 'https://github.com/big/app' },
        { name: 'txpipe/other', url: 'https://gitlab.com/txpipe/other' },
        { name: 'small/app', url: 'https://github.com/small/app' },
      ],
    });
    // Nobody but the entity and the repository's own team uses it: a real zero.
    expect(amaru.usedBy).toMatchObject({ projects: 0, top: [] });
    expect(sources.usedBy).toEqual({
      availability: 'read',
      readAt: TODAY,
      outOfDate: false,
      figuresFrom: '2026-12-01T00:00:00.000Z',
      repositoriesNotRead: 0,
    });
  });

  it('lists the 20 users with the most stars and counts them all', async () => {
    await item(...organisation);
    await saved('txpipe/pallas', [organisation]);
    await usedBy(
      'txpipe/pallas',
      Object.fromEntries(
        Array.from({ length: 25 }, (_, i) => [`user${i}/app`, i]),
      ),
      { complete: false },
    );
    const [{ usedBy: use }] = (await read()).repositories;
    expect(use).toMatchObject({ projects: 25, complete: false });
    expect(use.top).toHaveLength(20);
    expect(use.top[0].name).toBe('user24/app');
  });

  it('tells no package, not read yet and out of date apart', async () => {
    await item(...organisation);
    for (const name of ['txpipe/a-site', 'txpipe/b-failed', 'txpipe/c-unread'])
      await saved(name, [organisation]);
    await saved('txpipe/d-gone', [organisation], { missingSince: TODAY });
    expect((await read()).sources.usedBy).toEqual({
      availability: 'not read',
      repositoriesNotRead: 3,
    });
    await usedBy(
      'txpipe/a-site',
      {},
      { packages: 0, readAt: '2026-12-10T00:00:00.000Z' },
    );
    await db.query(
      `INSERT INTO repository_usage(repository_id,tried_at) VALUES('txpipe/b-failed',$1)`,
      [TODAY],
    );
    const { repositories, sources } = await read();
    expect(repositories.map((one) => one.usedBy)).toMatchObject([
      { packages: 0, projects: 0, figuresFrom: null },
      null,
      null,
      null,
    ]);
    expect(sources.usedBy).toMatchObject({
      availability: 'read',
      outOfDate: true,
      figuresFrom: null,
      repositoriesNotRead: 2,
    });
  });

  it('dates who uses the code when every repository is gone', async () => {
    await item(...organisation);
    await saved('txpipe/gone', [organisation], { missingSince: TODAY });
    const readAt = '2026-11-01T00:00:00.000Z';
    await usedBy('txpipe/gone', { 'big/app': 1 }, { readAt });
    expect((await read()).sources.usedBy).toEqual({
      availability: 'read',
      readAt,
      outOfDate: false,
      figuresFrom: '2026-12-01T00:00:00.000Z',
      repositoriesNotRead: 0,
    });
  });

  it('names a source that cannot be read, and still returns the rest', async () => {
    await item(...pallas);
    await item(...app);
    await saved('txpipe/pallas', [pallas]);
    await link(pallas, ['intersect', 'old-budget-1'], 'A');
    await link(pallas, dao);
    vi.spyOn(Logger.prototype, 'warn').mockReturnValueOnce();
    gateway.byIds.mockRejectedValueOnce(new Error('down'));
    const { repositories, awardsWithoutWork, sources } = await read();
    expect(repositories[0].awards).toMatchObject([
      { award: { id: 'dao-1' } },
      // Known to be funded, so it must not look like work without an award.
      { link: 'confirmed', source: 'cardano-treasury', award: null },
    ]);
    // Nor like a request, while nobody can say what was enacted.
    expect(repositories[0].requests).toEqual([]);
    expect(awardsWithoutWork).toHaveLength(2);
    expect(sources).toMatchObject({
      funding: [
        { source: 'cardano-treasury', availability: 'unavailable' },
        { source: 'cardano-builder-dao', availability: 'read' },
        { source: 'project-catalyst', availability: 'read' },
      ],
      github: { availability: 'read' },
      leaderboard: {
        last30Days: { availability: 'not read' },
        last365Days: { availability: 'not read' },
      },
    });
  });

  it('marks each source whose last reading is too old', async () => {
    const old = '2026-12-26T00:00:00.000Z';
    await item(...pallas);
    await item(...app);
    await saved('txpipe/pallas', [pallas], { readAt: old });
    for (const [days, readAt] of [
      [30, old],
      [365, TODAY],
    ])
      await db.query(
        `INSERT INTO app_leaderboard_snapshots VALUES($1,'2026-12-20','cardano.org',$2)`,
        [days, readAt],
      );
    saveCatalyst(old);
    const { sources, apps } = await read();
    expect(sources.github).toMatchObject({ readAt: old, outOfDate: true });
    expect(sources.leaderboard).toEqual({
      last30Days: {
        availability: 'read',
        source: 'cardano.org',
        generatedOn: '2026-12-20',
        readAt: old,
        outOfDate: true,
      },
      last365Days: expect.objectContaining({ outOfDate: false }),
    });
    expect(apps).toMatchObject([{ status: 'not_tracked', awards: [] }]);
    expect(
      sources.funding.map((s) => [s.source, 'outOfDate' in s && s.outOfDate]),
    ).toEqual([
      ['cardano-treasury', false],
      // A saved round is good for a month.
      ['cardano-builder-dao', false],
      ['project-catalyst', true],
    ]);
  });

  it('gives a funding group its work and the link to its page, without awards', async () => {
    await item('github_organisation', 'intersectmbo', false, 'ent_intersect');
    await saved('IntersectMBO/a', [
      ['github_organisation', 'intersectmbo', 'ent_intersect'],
    ]);
    await expect(read('intersect')).resolves.toMatchObject({
      groups: [{ slug: 'intersect', name: 'Intersect' }],
      repositories: [{ name: 'IntersectMBO/a', awards: [] }],
      awardsWithoutWork: [],
      sources: { funding: [] },
    });
  });

  it('answers with empty groups when nothing is on record', async () => {
    await expect(read('nothing')).resolves.toEqual({
      groups: [],
      repositories: [],
      awardsWithoutWork: [],
      apps: [],
      commits: null,
      sources: { funding: [], github: null, usedBy: null, leaderboard: null },
    });
  });

  it('sends an old address on, and refuses an unknown one', async () => {
    await expect(service().read('old-txpipe')).resolves.toEqual({
      slug: 'txpipe',
      redirected: true,
    });
    await expect(service().read('nobody')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
