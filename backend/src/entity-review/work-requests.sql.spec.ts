import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type {
  AwardSource,
  AwardSourceSummary,
  EntityAward,
} from '../entity-registry/entity-awards.contract';
import { EntityAwardsService } from '../entity-registry/entity-awards.service';
import type {
  EntityCatalogue,
  EntityWork,
} from '../entity-registry/entity-registry.schema';
import {
  assertWorkShared,
  insertWork,
} from '../entity-registry/entity-work.seed';
import type { GatewayActions } from '../governance/gateway-actions';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityReviewAudit1796421000000 } from '../migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../migrations/1796422000000-EntityClaims';
import { EntityDisputes1796422000000 } from '../migrations/1796422000000-EntityDisputes';
import { EntityDetails1796423000000 } from '../migrations/1796423000000-EntityDetails';
import { EntityWalletLinks1796424000000 } from '../migrations/1796424000000-EntityWalletLinks';
import { EntityRecordTemplates1796424200000 } from '../migrations/1796424200000-EntityRecordTemplates';
import { EntityMessages1796424300000 } from '../migrations/1796424300000-EntityMessages';
import { EntityActionTies1796424700000 } from '../migrations/1796424700000-EntityActionTies';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { EntityDRepLinks1798200838000 } from '../migrations/1798200838000-EntityDRepLinks';
import { EntityWorkRecords1798452000000 } from '../migrations/1798452000000-EntityWorkRecords';
import { GithubRepositories1798509600000 } from '../migrations/1798509600000-GithubRepositories';
import { AppLeaderboard1798570800000 } from '../migrations/1798570800000-AppLeaderboard';
import { EntityWorkNotFound1798583000000 } from '../migrations/1798583000000-EntityWorkNotFound';
import { EntityWorkRequests1798610400000 } from '../migrations/1798610400000-EntityWorkRequests';
import { GithubRepositoryWork1798848000000 } from '../migrations/1798848000000-GithubRepositoryWork';
import type {
  ReviewWorkRequest,
  SubmitTieRequest,
} from './action-ties.contract';
import { ActionTiesService } from './action-ties.service';
import type { Reviewer } from './entity-review.contract';
import { EntityReviewWriter } from './entity-review.writer';
import { MERGE_BLOCKERS_SQL } from './entity-merge.sql';
import { WorkRequestsService } from './work-requests.service';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const manager = 'stake1manager';
const reviewer: Reviewer = { stakeKey: 'stake1reviewer', network: 'mainnet' };
const WITHDRAWAL = `${'a'.repeat(64)}#0`;
const PROOF = 'https://example.test/report';

const award = (source: AwardSource, id: string, title: string | null) =>
  ({ source, id, title }) as EntityAward;
const treasury = award('cardano-treasury', WITHDRAWAL, 'Fund the tools');
const dao = award('cardano-builder-dao', 'dao-1', 'Build the indexer');
const keyOf = ({ source, id }: EntityAward) => ({ source, id });

/** Awards come from a list; their names in the work records come from the database. */
class ListedAwards extends EntityAwardsService {
  listed: EntityAward[] = [];
  sources: AwardSourceSummary[] = [];
  override async awardsOf({ id }: { id: string }) {
    return {
      awards: this.listed,
      sources: this.sources,
      ...(await this.namesOf(id)),
    };
  }
}

describe.skipIf(!url)('requests about work (PostgreSQL)', () => {
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 60_000 });
  const schema = `work_requests_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;
  let awards: ListedAwards, ties: ActionTiesService;
  /** What github.com has: the current name of each repository, by the name asked for. */
  let github: Record<string, string>;
  /** The Record and the audit are append-only, so each test reads its own entries. */
  let since: string;

  const suggest = (more: object = {}, address = 'github.com/TxPipe/Pallas') =>
    ({
      kind: 'suggest_work',
      work: { kind: 'github_repository', address },
      evidenceUrl: PROOF,
      ...more,
    }) as SubmitTieRequest;
  const report = (ref = 'txpipe/pallas', of = treasury) =>
    ({
      kind: 'report_link',
      work: { kind: 'github_repository', ref },
      award: keyOf(of),
      evidenceUrl: PROOF,
    }) as SubmitTieRequest;
  const submit = async (input: SubmitTieRequest) => {
    // The limit has its own test; here only the requests matter.
    await db.query('DELETE FROM entity_claim_rate_event');
    return ties.submit('txpipe', manager, input);
  };
  const approve = (id: string) =>
    ties.decide(id, { decision: 'tie' }, reviewer);
  const items = () =>
    db.query<object[]>(
      `SELECT entity_id AS entity,kind,ref,shared,basis,evidence FROM entity_work_items ORDER BY entity_id,kind,ref`,
    );
  const links = () =>
    db.query<object[]>(
      `SELECT kind,ref,award_source AS source,award_id AS id,status,reviewer,reviewed_on=(now() AT TIME ZONE 'UTC')::date AS today
       FROM entity_work_links ORDER BY ref,award_source`,
    );
  const records = () =>
    db.query<object[]>(
      `SELECT change AS key,params,author FROM entity_records WHERE params IS NOT NULL AND recorded_at>=$1 ORDER BY recorded_at`,
      [since],
    );
  const messages = () =>
    db.query<object[]>(
      'SELECT template_key AS key,template_values AS values FROM entity_messages',
    );
  const addItem = (
    ref: string,
    entity = 'ent_txpipe',
    kind = 'github_repository',
  ) =>
    db.query(
      `INSERT INTO entity_work_items VALUES($1,$2,$3,false,'public_record','2026-12-29','Site')`,
      [entity, kind, ref],
    );
  const addLink = (
    [source, id]: [string, string],
    ref = 'txpipe/pallas',
    kind = 'github_repository',
  ) =>
    db.query(
      `INSERT INTO entity_work_links VALUES('ent_txpipe',$1,$2,'mainnet',$3,$4,'suggested',NULL,NULL,'public_record','2026-12-29','Site')`,
      [kind, ref, source, id],
    );

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}`, max: 6 },
    }).initialize();
    for (const migration of [
      new FundingGroups1796175000000(),
      new EntityRegistry1796400000000(),
      new EntityMerges1796425500000(),
      new EntityReviewAudit1796421000000(),
      new EntityClaims1796422000000(),
      new EntityWalletLinks1796424000000(),
      new EntityRecordTemplates1796424200000(),
      new EntityDisputes1796422000000(),
      new EntityDetails1796423000000(),
      new EntityMessages1796424300000(),
      new EntityActionTies1796424700000(),
      new EntityTieRoles1797001008000(),
      new BudgetUpstreamStorage1797001009000(),
      new EntityDRepLinks1798200838000(),
      new EntityWorkRecords1798452000000(),
      new GithubRepositories1798509600000(),
      new AppLeaderboard1798570800000(),
      new EntityWorkNotFound1798583000000(),
      new EntityWorkRequests1798610400000(),
      new GithubRepositoryWork1798848000000(),
    ])
      await db.transaction((tx) => migration.up(tx.queryRunner));
    await db.query(`
      WITH added AS (INSERT INTO entities(id,slug,kind)
        VALUES('ent_txpipe','txpipe','company'),('ent_other','other','company') ON CONFLICT DO NOTHING RETURNING id,slug)
      INSERT INTO entity_slugs(slug,entity_id) SELECT slug,id FROM added;
      INSERT INTO entity_details VALUES('ent_txpipe','name','"TxPipe"','public_record','2026-12-01','fixture'),
        ('ent_other','name','"Other"','public_record','2026-12-01','fixture') ON CONFLICT DO NOTHING`);
    await db.query(
      `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record)
       VALUES('intersect','fixture',99,'2026-01-01','2026-12-31',$1)`,
      [
        JSON.stringify({
          label: 'A round',
          proposalList: {
            readAt: '2026-12-28',
            rows: [{ id: 'budget-1', action: { id: WITHDRAWAL } }],
          },
        }),
      ],
    );
  });

  beforeEach(async () => {
    [{ since }] = await db.query<[{ since: string }]>(
      'SELECT clock_timestamp()::text AS since',
    );
    github = { 'txpipe/pallas': 'txpipe/pallas' };
    vi.stubGlobal(
      'fetch',
      vi.fn((address: string) => {
        const [, ref] = /github\.com\/(.+?)(?:\.git\/.*)?$/.exec(address);
        const name = github[ref];
        if (address.includes('/info/refs'))
          return Promise.resolve(
            new Response('', { status: name ? 200 : 401 }),
          );
        return Promise.resolve(
          name === ref
            ? new Response(null, { status: 200 })
            : new Response(null, {
                status: 301,
                headers: { location: `https://github.com/${name}` },
              }),
        );
      }),
    );
    const config = new ConfigService({ CARDANO_NETWORK: 'mainnet' });
    awards = new ListedAwards(db, config, null, null as never, null);
    awards.listed = [treasury, dao];
    const writer = new EntityReviewWriter(db);
    ties = new ActionTiesService(
      db,
      config,
      writer,
      {
        byIds: () => Promise.resolve(new Map()),
      } as unknown as GatewayActions,
      new WorkRequestsService(db, awards, writer),
    );
    await db.query(`
      TRUNCATE entity_tie_requests,entity_claims,entity_messages,entity_claim_rate_event,entity_work_items,entity_work_not_found,
        entity_work_repositories,github_repositories CASCADE;
      DELETE FROM entity_untied_actions;
      DELETE FROM entity_governance_actions WHERE entity_id='ent_txpipe';
      DELETE FROM entity_proposals WHERE entity_id='ent_txpipe'`);
    await db.query(
      `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,decided_at)
       VALUES($1,'ent_txpipe',$2,'code','Ada','Manager','ada@example.test','https://example.test',true,'approved',now(),now())`,
      [randomUUID(), manager],
    );
    await db.query(
      `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
       VALUES('ent_txpipe','mainnet',$1,'public_record','2026-12-28','Fixture')`,
      [WITHDRAWAL],
    );
    await db.query(
      `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
       VALUES('ent_txpipe','mainnet','intersect','budget-1','public_record','2026-12-28','Fixture'),
         ('ent_txpipe','mainnet','cardano-builder-dao','dao-1','public_record','2026-12-28','Fixture')`,
    );
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.destroy();
    }
  });

  it('keeps a suggestion private until it is approved, then adds a confirmed link, a Record entry and a message', async () => {
    const sent = await submit(suggest({ award: keyOf(treasury) }));
    expect(sent).toEqual({
      id: expect.any(String),
      kind: 'suggest_work',
      submittedAt: expect.any(String),
    });
    expect([await items(), await links(), await records()]).toEqual([
      [],
      [],
      [],
    ]);
    // A manager's list of requests about actions stays as it was.
    expect(await ties.openForManager('txpipe', manager)).toEqual([]);
    expect(await ties.detail(sent.id, reviewer)).toMatchObject({
      kind: 'suggest_work',
      entity: { slug: 'txpipe' },
      work: {
        kind: 'github_repository',
        ref: 'txpipe/pallas',
        listed: false,
        otherEntities: [],
      },
      award: { ...keyOf(treasury), title: 'Fund the tools', link: null },
      evidenceUrl: PROOF,
    });

    await approve(sent.id);
    expect(await items()).toEqual([
      {
        entity: 'ent_txpipe',
        kind: 'github_repository',
        ref: 'txpipe/pallas',
        shared: false,
        basis: 'lido_nation',
        evidence: `${PROOF} (reviewed request ${sent.id})`,
      },
    ]);
    expect(await links()).toEqual([
      {
        kind: 'github_repository',
        ref: 'txpipe/pallas',
        source: 'cardano_treasury',
        id: WITHDRAWAL,
        status: 'confirmed',
        reviewer: reviewer.stakeKey,
        today: true,
      },
    ]);
    const values = { work: 'txpipe/pallas', award: 'Fund the tools' };
    expect(await records()).toEqual([
      { key: 'work_linked', params: values, author: 'Lido Nation' },
    ]);
    expect(await messages()).toEqual([
      { key: 'work_listed', values: { work: 'txpipe/pallas' } },
    ]);
    await expect(approve(sent.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      submit(suggest({ award: keyOf(treasury) })),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('adds nothing public when a request is declined, and tells the manager why', async () => {
    const { id } = await submit(suggest({ award: keyOf(dao) }));
    await ties.decide(id, { decision: 'refuse', reason: 'A fork' }, reviewer);
    expect([await items(), await links(), await records()]).toEqual([
      [],
      [],
      [],
    ]);
    expect(await messages()).toEqual([
      {
        key: 'work_refused',
        values: { work: 'txpipe/pallas', reason: 'A fork' },
      },
    ]);
    expect(
      await db.query(
        'SELECT decision,record_id FROM entity_review_audit WHERE decided_at>=$1',
        [since],
      ),
    ).toEqual([{ decision: 'work_refused', record_id: null }]);
  });

  it('takes a repository without an award once, unless it is listed already', async () => {
    await db.query(`INSERT INTO entity_work_not_found(entity_id,work_type,recorded_on,looked_in)
      VALUES('ent_txpipe','code','2026-12-30','GitHub'),('ent_txpipe','leaderboard_app','2026-12-30','cardano.org')`);
    const { id } = await submit(suggest());
    await approve(id);
    expect(await links()).toEqual([]);
    // Code was found after all; that there is no app still holds.
    expect(
      await db.query('SELECT work_type FROM entity_work_not_found'),
    ).toEqual([{ work_type: 'leaderboard_app' }]);
    expect(await records()).toMatchObject([
      { key: 'work_added', params: { work: 'txpipe/pallas' } },
    ]);
    await expect(submit(suggest())).rejects.toBeInstanceOf(ConflictException);

    // One that the daily job found through the organisation is on the page too.
    github['txpipe/oura'] = 'txpipe/oura';
    await addItem('txpipe', 'ent_txpipe', 'github_organisation');
    await db.query(`INSERT INTO github_repositories(id,name,url,checked_at) VALUES('r1','txpipe/Oura','https://github.com/txpipe/Oura',now());
      INSERT INTO entity_work_repositories VALUES('ent_txpipe','github_organisation','txpipe','r1')`);
    await expect(
      submit(suggest({}, 'https://github.com/txpipe/oura')),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('confirms a link that was only suggested', async () => {
    await addItem('txpipe/pallas');
    await addLink(['cardano-builder-dao', 'dao-1']);
    const { id } = await submit(suggest({ award: keyOf(dao) }));
    expect(await ties.detail(id, reviewer)).toMatchObject({
      work: { listed: true },
      award: { link: 'suggested' },
    });
    await approve(id);
    expect(await links()).toMatchObject([
      { id: 'dao-1', status: 'confirmed', reviewer: reviewer.stakeKey },
    ]);
  });

  it('makes one request of the same suggestion sent twice', async () => {
    const same = suggest({ award: keyOf(dao) });
    const sent = await Promise.allSettled([
      ties.submit('txpipe', manager, same),
      ties.submit('txpipe', manager, same),
    ]);
    expect(sent.map(({ status }) => status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    await expect(
      submit(
        suggest({ award: keyOf(dao) }, 'https://github.com/txpipe/pallas.git'),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(await ties.list(reviewer)).toHaveLength(1);
  });

  it('refuses what is not on GitHub or not on the leaderboard, and stores nothing', async () => {
    for (const address of [
      'https://gitlab.com/txpipe/pallas',
      'https://github.com/txpipe/not-there',
    ])
      await expect(submit(suggest({}, address))).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
    await expect(
      submit(
        suggest({ work: { kind: 'leaderboard_app', name: 'No such app' } }),
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(await ties.list(reviewer)).toEqual([]);
  });

  it('follows a renamed repository and finds an app by its name', async () => {
    github['txpipe/old'] = 'TxPipe/Pallas';
    const renamed = await submit(suggest({}, 'https://github.com/txpipe/old'));
    expect(await ties.detail(renamed.id, reviewer)).toMatchObject({
      work: { ref: 'txpipe/pallas' },
    });
    const [app] = await db.query<{ label: string; name: string }[]>(
      `SELECT label,name FROM app_leaderboard_figures f WHERE generated_on=(SELECT max(generated_on) FROM app_leaderboard_snapshots)
        AND lower(label)<>lower(name) AND (SELECT count(DISTINCT label) FROM app_leaderboard_figures o WHERE lower(o.name)=lower(f.name))=1 LIMIT 1`,
    );
    const { id } = await submit(
      suggest({
        work: { kind: 'leaderboard_app', name: app.name.toUpperCase() },
      }),
    );
    expect(await ties.detail(id, reviewer)).toMatchObject({
      work: { kind: 'leaderboard_app', ref: app.label, title: app.name },
    });
    await approve(id);
    expect(await records()).toMatchObject([{ params: { work: app.name } }]);
  });

  it('takes only an award the entity holds, and waits when its source cannot be read', async () => {
    const other = { source: 'amaru' as const, id: 'not-theirs' };
    await expect(submit(suggest({ award: other }))).rejects.toBeInstanceOf(
      ConflictException,
    );
    awards.sources = [{ source: 'amaru', availability: 'unavailable' }];
    await expect(submit(suggest({ award: other }))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    // The award went away while the request waited: approving it changes nothing.
    const { id } = await submit(suggest({ award: keyOf(dao) }));
    await db.query(
      `DELETE FROM entity_proposals WHERE entity_id='ent_txpipe' AND proposal_id='dao-1'`,
    );
    await expect(approve(id)).rejects.toBeInstanceOf(ConflictException);
    expect([await items(), await links(), await records()]).toEqual([
      [],
      [],
      [],
    ]);
    expect(await ties.list(reviewer)).toHaveLength(1);
  });

  it('marks work shared on both entities when another one holds it', async () => {
    await addItem('txpipe/pallas', 'ent_other');
    const { id } = await submit(suggest({ award: keyOf(dao) }));
    expect(await ties.detail(id, reviewer)).toMatchObject({
      work: {
        otherEntities: [{ id: 'ent_other', slug: 'other', name: 'Other' }],
      },
    });
    await approve(id);
    expect(await items()).toMatchObject([
      { entity: 'ent_other', shared: true },
      { entity: 'ent_txpipe', shared: true },
    ]);
    await db.transaction((m) => assertWorkShared(m));
  });

  it('removes a reported link under both names of its award, and an import does not bring it back', async () => {
    const both: [string, string][] = [
      ['cardano_treasury', WITHDRAWAL],
      ['intersect', 'budget-1'],
    ];
    await addItem('txpipe/pallas');
    for (const name of [...both, ['cardano-builder-dao', 'dao-1'] as const])
      await addLink([...name] as [string, string]);
    const { id } = await submit(report());
    expect(await links()).toHaveLength(3);
    expect(await ties.detail(id, reviewer)).toMatchObject({
      kind: 'report_link',
      award: { ...keyOf(treasury), link: 'suggested' },
    });
    await approve(id);
    expect(await links()).toMatchObject([{ id: 'dao-1' }]);
    expect(await items()).toHaveLength(1);
    const values = { work: 'txpipe/pallas', award: 'Fund the tools' };
    expect(await records()).toMatchObject([
      { key: 'work_unlinked', params: values },
    ]);
    expect(await messages()).toEqual([{ key: 'work_unlinked', values }]);

    const sourced = {
      basis: 'public_record',
      recordedOn: '2026-12-29',
      evidence: 'Site',
    } as const;
    const work: EntityWork[] = [
      {
        kind: 'github_repository',
        ref: 'txpipe/pallas',
        ...sourced,
        awards: both.map(([awardSource, awardId]) => ({
          ...sourced,
          network: 'mainnet',
          awardSource,
          awardId,
          status: 'confirmed',
          reviewer: 'Someone',
          reviewedOn: '2026-12-29',
        })),
      },
    ];
    await db.transaction((m) =>
      insertWork(m, {
        id: 'ent_txpipe',
        slug: 'txpipe',
        work,
      } as EntityCatalogue['entities'][number]),
    );
    expect(await links()).toMatchObject([{ id: 'dao-1' }]);

    // A reviewer can still bring it back.
    const again = await submit(suggest({ award: keyOf(treasury) }));
    await approve(again.id);
    expect(await links()).toMatchObject([
      { id: 'dao-1' },
      { id: WITHDRAWAL, status: 'confirmed' },
    ]);
  });

  it('finds work under the name it is on record with after GitHub renamed it', async () => {
    await addItem('txpipe/pallas-old');
    await addLink(['cardano-builder-dao', 'dao-1'], 'txpipe/pallas-old');
    await db.query(`INSERT INTO github_repositories(id,name,url,checked_at) VALUES('r2','txpipe/Pallas','https://github.com/txpipe/Pallas',now());
      INSERT INTO entity_work_repositories VALUES('ent_txpipe','github_repository','txpipe/pallas-old','r2')`);
    const confirm = await submit(suggest({ award: keyOf(dao) }));
    await approve(confirm.id);
    expect(await items()).toHaveLength(1);
    expect(await links()).toMatchObject([
      { ref: 'txpipe/pallas-old', status: 'confirmed' },
    ]);
    const wrong = await submit(report('txpipe/pallas', dao));
    await approve(wrong.id);
    expect(await links()).toEqual([]);
    expect(await records()).toMatchObject([
      { key: 'work_linked', params: { work: 'txpipe/pallas' } },
      { key: 'work_unlinked', params: { work: 'txpipe/pallas' } },
    ]);
  });

  it('takes a report only about a link that is on record', async () => {
    await addItem('txpipe/pallas');
    await expect(submit(report())).rejects.toBeInstanceOf(ConflictException);
  });

  it('answers nobody but a manager, and limits how often one asks', async () => {
    await expect(
      ties.submit('txpipe', 'stake1stranger', suggest()),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(fetch).not.toHaveBeenCalled();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++)
      await ties
        .submit('txpipe', manager, suggest({}, `github.com/txpipe/none-${i}`))
        .catch((error: HttpException) => statuses.push(error.getStatus()));
    expect(statuses).toEqual([422, 422, 422, 422, 422, 429]);
  });

  it('lists requests of both sorts, oldest first, and keeps two entries with the same one from merging', async () => {
    const { id } = await submit(suggest());
    await db.query(
      `INSERT INTO entity_tie_requests(entity_id,claim_id,network,kind,work_kind,work_ref,work_title,evidence_url)
       SELECT 'ent_other',claim_id,network,kind,work_kind,work_ref,work_title,evidence_url FROM entity_tie_requests WHERE id=$1`,
      [id],
    );
    const list = (await ties.list(reviewer)) as ReviewWorkRequest[];
    expect(list.map(({ entity }) => entity.slug)).toEqual(['txpipe', 'other']);
    expect(
      await db.query(MERGE_BLOCKERS_SQL, ['ent_txpipe', 'ent_other']),
    ).toEqual([
      {
        kind: 'work_requests',
        network: 'mainnet',
        actionRef: null,
        claimIds: null,
        work: 'txpipe/pallas',
      },
    ]);
  });
});
