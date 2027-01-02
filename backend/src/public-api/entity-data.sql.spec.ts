import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import type { AddressInfo, Server } from 'node:net';
import { join } from 'node:path';
import { type INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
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
import { actionReads, chainAction } from '../../test/gateway-actions.fake';
import { loadTreasuryLedger } from '../../test/treasury-ledger';
import { hiddenWallet, mirBatches } from '../../test/mir-batches.fake';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { HttpClientModule } from '../common/http/shared/http-client.module';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { canonicalActionId } from '../governance/action-id';
import { GatewayActions } from '../governance/gateway-actions';
import { GatewayVotes } from '../governance/gateway-votes';
import { GovernanceService } from '../governance/governance.service';
import enactedWithdrawals from '../treasury-matches/data/enacted-withdrawals-2026-12-27.fixture.json';
import {
  getBudgetProposal,
  listBudgetProposals,
} from './budget-proposals.routes';
import type { RouteAnswer, RouteDefinition } from './contract';
import { REMOVED_EMAIL, REMOVED_PAYMENT_ADDRESS } from './contacts';
import { grantReadAccess } from './database-access';
import { getEntity, listEntities } from './entities.routes';
import { PublicEntityDataModule } from './entity-data.module';
import { getFundingGroup, listFundingGroups } from './funding-groups.routes';
import { AnswersModule, forgetAnswers, openGuards } from './public-api.fixture';
import { configurePublicApi } from './public-api.http';
import { publicApiHttpOptions } from './public-api.module';
import { hasStakeAddress } from './stake-address';
import { getSurvey, listSurveys } from './surveys.routes';
import {
  getTreasuryBeforeGovernance,
  listTreasuryTotals,
} from './treasury.routes';
import {
  compareTreasuryProjects,
  listTreasuryProjects,
} from './treasury-projects.routes';

vi.hoisted(() => {
  process.env.CARDANO_API_URL ??= 'https://gateway.test';
  process.env.CARDANO_API_PROJECT_ID ??= 'test';
  process.env.CARDANO_NETWORK ??= 'preview';
  process.env.PUBLIC_API_CLIENT_KEY ??= 'k'.repeat(32);
});

const url = process.env.FUNDING_TEST_DATABASE_URL;
const suffix = randomUUID().replaceAll('-', '');
const database = `public_entity_data_${suffix}`;
const role = `public_data_${suffix.slice(0, 12)}`;

const READ_AT = '2026-12-28T10:00:00.000Z';
const EPOCH = 700;
const EMAIL = 'someone@example.org';
const WALLET = `addr1${'q'.repeat(98)}`;
/** GOV.EXE, in the certified poll on the 2026 budget. */
const SYNCED = '69fd1b97e1ab5d003a0cab6f';

const survey = (index: number, more: Record<string, unknown> = {}) => ({
  tx_hash: 'c'.repeat(64),
  survey_index: index,
  slot: 1,
  spec_version: 5,
  owner: { kind: 0, hash: 'd'.repeat(56) },
  title: `Survey ${index}`,
  description: '',
  status: 'closed',
  epoch: 690,
  end_epoch: 695,
  answers_received: 5,
  answers_counted: 4,
  eligible_roles: [0, 1, 9],
  submission_mode: 0,
  content_anchor: null as unknown,
  linked_actions: [
    { tx_hash: 'e'.repeat(64), index: 1, valid: true },
    { tx_hash: 'f'.repeat(64), index: 0, valid: false },
  ],
  valid: true,
  cancellation: null as unknown,
  ...more,
});
const question = (index: number, type: number) => ({
  question_index: index,
  type_tag: type,
  required: false,
  options: type === 0 || type === 4 ? null : ['Yes', 'No'],
  option_count: 2,
  prompt: `Question ${index}`,
  ...(type === 4 && { spec: { min: 0, max: '9007199254740993' } }),
  ...(type === 6 && { spec: { scale: { labels: ['Low', 'High'] } } }),
});
const FIGURES = [
  {},
  { option_counts: { 0: 3, 1: 1 } },
  { option_counts: { 1: 2 }, none_selected: 1 },
  { first_preferences: { 1: 4 }, ranked_by: { 0: 2, 1: 4 }, pairwise: {} },
  {
    count: 1,
    lowest: 0,
    q1: '1',
    median: '2',
    q3: '3',
    highest: '9007199254740993',
    histogram: [{ lowest: 0, highest: 0, count: 1 }],
  },
  { points_total: { 0: '9007199254740993' }, givers: { 0: 2 } },
  {
    options: {
      0: { count: 2, distribution: {}, summary: { mean: 2.5 } },
      1: { count: 1, distribution: {}, summary: { median_level: 3 } },
    },
  },
];
const tally = (phase: string, figures: unknown[] = FIGURES) => ({
  phase,
  answers_received: 5,
  answers_counted: 4,
  replaced: 1,
  exclusion_counts: {},
  roles: [
    {
      role: 0,
      answered: 4,
      sealed_answers_received: 0,
      questions: figures.map((sent, type) => ({
        question_index: type,
        type_tag: type,
        answered: 4,
        abstain: 1,
        figures: sent,
      })),
    },
  ],
});

const committeeTally = {
  committeeDidNotVote: 1,
  tallies: [
    {
      body: 'committee',
      yes: 6,
      no: 0,
      abstain: 0,
      seatedYes: 6,
      seatedNo: 1,
      seatedAbstain: 0,
      yesPercentage: 85.7,
      threshold: 66.7,
      availability: [] as string[],
    },
  ],
};

/** The real registry and funding rounds, read by the role of the public pods. */
describe.skipIf(!url)('entities, funding, treasury and surveys on /v1', () => {
  vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
  const broken = new Set<string>();
  const treasuryReads: [number, number][] = [];
  let surveys: ReturnType<typeof survey>[];
  let tallies: Record<number, ReturnType<typeof tally>>;
  let admin: DataSource;
  let owner: DataSource;
  let reader: DataSource;
  /** Actions the record names that no withdrawal was enacted for. */
  let notEnacted: string[] = [];
  let app: INestApplication;
  let origin: string;

  const at = (username?: string) => {
    const target = new URL(url);
    target.pathname = `/${database}`;
    if (username) {
      target.username = username;
      target.password = 'reader';
    }
    return target.href;
  };
  const get = async (path: string) => {
    // These tests are about the data: each request must read its source.
    forgetAnswers(app);
    const response = await fetch(origin + path, { redirect: 'manual' });
    const text = await response.text();
    expect(hasStakeAddress(text)).toBe(false);
    expect(text).not.toMatch(/addr(_test)?1[a-z0-9]{20}|[\w.]+@[\w-]+\.\w+/);
    return {
      status: response.status,
      headers: response.headers,
      body: JSON.parse(text) as unknown,
    };
  };
  /** The answer of a route, which must hold exactly what its definition names. */
  const read = async <R extends RouteDefinition>(
    route: R,
    path: string,
  ): Promise<RouteAnswer<R>> => {
    const { status, headers, body } = await get(path);
    expect([path, status, body]).toEqual([path, 200, body]);
    expect(route.output.parse(body)).toEqual(body);
    expect(headers.get('cache-control')).toBe(
      `public, max-age=${route.cacheSeconds}`,
    );
    return body as RouteAnswer<R>;
  };
  const entity = async (slug: string) =>
    (await read(getEntity, `/v1/entities/${slug}`)).data;

  const paid = new Map(
    enactedWithdrawals.map(({ actionId, withdrawals }) => [
      actionId,
      withdrawals,
    ]),
  );
  const check = (source: string) => {
    if (broken.has(source)) throw new GatewayGovernanceUnavailable(source, 500);
  };
  const actions = {
    ...actionReads(() => {
      check('actions');
      return Promise.resolve({
        actions: [
          ...[...paid.keys()].map((ref) =>
            chainAction(ref, {
              governance_type: 'treasury_withdrawals',
              ratified_epoch: 579,
              enacted_epoch: 580,
            }),
          ),
          ...notEnacted.map((ref) =>
            chainAction(ref, { governance_type: 'treasury_withdrawals' }),
          ),
        ],
        updatedAt: READ_AT,
        epoch: EPOCH,
      });
    }),
    point: () => Promise.resolve({ updatedAt: READ_AT, epoch: EPOCH }),
    anchor: (action: { cert_index: number }) =>
      Promise.resolve({
        state: 'match',
        document: { body: { title: `Action ${action.cert_index}` } },
      }),
    withdrawals: (action: { tx_hash: string; cert_index: number }) =>
      Promise.resolve(paid.get(`${action.tx_hash}#${action.cert_index}`) ?? []),
    epochBounds: (epochs: number[]) =>
      Promise.resolve(
        new Map(
          epochs.map((epoch) => [
            epoch,
            {
              start: new Date(epoch * 432_000_000).toISOString(),
              end: new Date((epoch + 1) * 432_000_000).toISOString(),
            },
          ]),
        ),
      ),
  };
  const votes = {
    tallies: (refs: string[]) =>
      Promise.resolve(
        new Map(
          refs.map((ref) => [ref, broken.has('votes') ? null : committeeTally]),
        ),
      ),
  };
  const chain = {
    readGatewayGovernance: async (
      route: string,
      query: Record<string, string | number> = {},
    ) => {
      await Promise.resolve();
      check(route.split('/')[0]);
      const envelope = (data: unknown) => ({
        source: 'dbsync',
        slot: 1,
        epoch: EPOCH,
        updated_at: READ_AT,
        freshness: 'current',
        next_cursor: null as string | null,
        data,
      });
      if (route === 'treasury') {
        const [from, to] = [Number(query.from), Number(query.to)];
        treasuryReads.push([from, to]);
        return envelope(
          Array.from({ length: to - from + 1 }, (_, i) => ({
            epoch: from + i,
            treasury: '9007199254740993',
            reserves: '2',
            fees: '3',
            deposits_stake: '9007199254740993',
            deposits_drep: '1',
            deposits_proposal: '1',
          })).filter(({ epoch }) => !broken.has(`epoch ${epoch}`)),
        );
      }
      if (route === 'treasury/mir-batches') return envelope(mirBatches);
      if (route === 'surveys')
        return envelope(
          surveys.filter(
            ({ status }) => !query.status || status === query.status,
          ),
        );
      const [, tx, index, part] = route.split('/');
      const found = surveys.find(
        (row) => row.tx_hash === tx && row.survey_index === Number(index),
      );
      if (!found) throw new GatewayGovernanceUnavailable(route, 404);
      if (part === 'tally') {
        if (!tallies[found.survey_index])
          throw new Error(`Survey ${index} must not be counted`);
        return envelope(tallies[found.survey_index]);
      }
      return envelope({
        ...found,
        payload_cbor: 'a0',
        questions: FIGURES.map((_, type) => question(type, type)),
      });
    },
  };

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE DATABASE ${database}`);
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'reader'`);
    const folder = join(__dirname, '../migrations');
    const modules = await Promise.all(
      readdirSync(folder)
        .filter((file) => /^\d+-\w+\.ts$/.test(file))
        .map(
          (file) =>
            import(join(folder, file)) as Promise<Record<string, unknown>>,
        ),
    );
    owner = await new DataSource({
      type: 'postgres',
      url: at(),
      migrations: modules
        .flatMap((module) => Object.values(module))
        .filter((value) => typeof value === 'function'),
      migrationsTransactionMode: 'each',
    }).initialize();
    await owner.runMigrations({ transaction: 'each' });

    // One entity replaced by another, and private words next to public ones.
    await owner.query(`
      BEGIN;
      SET CONSTRAINTS ALL DEFERRED;
      INSERT INTO entities(id,slug,kind) VALUES ('ent_old_entry','old-entry','company');
      INSERT INTO entity_slugs(slug,entity_id) VALUES ('old-entry','ent_old_entry');
      INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence)
        VALUES ('ent_old_entry','name','"Old entry"','public_record','2026-01-01','private evidence');
      INSERT INTO entity_records(entity_id,change,author) VALUES ('ent_old_entry','Built from the public record','Public record');
      INSERT INTO entity_merges(entity_id,into_entity_id,record_id)
        SELECT 'ent_old_entry',(SELECT id FROM entities WHERE slug='txpipe'),max(id) FROM entity_records WHERE entity_id='ent_old_entry';
      COMMIT;`);
    await owner.query(
      `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence)
       SELECT id,'description',to_jsonb($1::text),'entity','2026-12-01','private evidence' FROM entities WHERE slug='txpipe'
       ON CONFLICT (entity_id,field) DO UPDATE SET value=EXCLUDED.value`,
      [`Write to ${EMAIL} or pay ${WALLET}.`],
    );
    // Contacts where a proposer could write them; the stored cycle is frozen.
    await owner.query(
      'ALTER TABLE budget_upstream_proposal DISABLE TRIGGER USER',
    );
    await owner.query(
      `UPDATE budget_upstream_proposal SET payload=jsonb_set(jsonb_set(payload,'{module,summary}',to_jsonb($2::text)),
         '{module,email}',to_jsonb($3::text)) WHERE module_proposal_id=$1`,
      [SYNCED, `Ask ${EMAIL} or pay ${WALLET}`, EMAIL],
    );
    await owner.query(
      'ALTER TABLE budget_upstream_proposal ENABLE TRIGGER USER',
    );
    notEnacted = (
      await owner.query<{ ref: string }[]>(
        `SELECT action_ref AS ref FROM entity_governance_actions
         UNION SELECT action_id FROM funding_cycle_actions`,
      )
    ).flatMap(({ ref }) => (paid.has(ref) ? [] : [ref]));
    await loadTreasuryLedger(owner);
    expect(await grantReadAccess(owner, role)).toBe(true);
    reader = await new DataSource({
      type: 'postgres',
      url: at(role),
    }).initialize();

    const testing = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => ({ CARDANO_NETWORK: 'mainnet' })],
        }),
        HttpClientModule.forRoot(publicApiHttpOptions),
        TypeOrmModule.forRoot({ type: 'postgres', url: at(role) }),
        AnswersModule,
        PublicEntityDataModule,
      ],
    })
      .overrideProvider(BlockfrostService)
      .useValue(chain)
      .overrideProvider(GatewayActions)
      .useValue(actions)
      .overrideProvider(GatewayVotes)
      .useValue(votes)
      .overrideProvider(GovernanceService)
      .useValue({ getChainEpoch: () => Promise.resolve(EPOCH) })
      .compile();
    app = testing.createNestApplication({ bodyParser: false });
    configurePublicApi(app, {
      maxRequests: 50,
      requestTimeoutMs: 30_000,
      ...openGuards,
    });
    await app.listen(0, '127.0.0.1');
    origin = `http://127.0.0.1:${((app.getHttpServer() as Server).address() as AddressInfo).port}`;
  });

  beforeEach(() => {
    broken.clear();
    treasuryReads.length = 0;
    surveys = [survey(0)];
    tallies = { 0: tally('final') };
  });

  afterAll(async () => {
    await app?.close();
    if (reader?.isInitialized) await reader.destroy();
    if (owner?.isInitialized) await owner.destroy();
    await admin?.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await admin?.query(`DROP ROLE IF EXISTS ${role}`);
    await admin?.destroy();
    vi.restoreAllMocks();
  });

  describe('entities', () => {
    it('lists each entity once, by name, with full links to its logo and page', async () => {
      const seen: string[] = [];
      let pages = 1;
      for (let page = 1; page <= pages; page++) {
        const answer = await read(
          listEntities,
          `/v1/entities?pageSize=50&page=${page}`,
        );
        pages = answer.page.totalPages;
        seen.push(...answer.data.map(({ slug }) => slug));
        for (const { logo, url } of answer.data) {
          expect(url).toMatch(/^https:\/\/www\.1694\.io\/\S+$/);
          if (logo)
            expect(logo.lightUrl).toMatch(/^https:\/\/www\.1694\.io\/\S+$/);
        }
      }
      expect(seen.length).toBeGreaterThan(100);
      expect(new Set(seen).size).toBe(seen.length);
      expect(seen).not.toContain('old-entry');

      const { data } = await read(listEntities, '/v1/entities?q=%20TXPIPE%20');
      expect(data).toMatchObject([
        {
          slug: 'txpipe',
          kind: 'company',
          logo: { lightUrl: expect.stringMatching(/\.(svg|png|webp)$/) },
        },
      ]);
      const people = await read(listEntities, '/v1/entities?kind=person');
      expect(people.data.every(({ kind }) => kind === 'person')).toBe(true);
    });

    it('links an uploaded logo to the API, and gives null without one', async () => {
      const path = '/entity-logos/89a9e3b2-e031-4d18-bcb8-c530008f6ae4';
      await owner.query(
        `UPDATE entity_details SET value=value||jsonb_build_object('light',$1::text,'dark',$1::text,'icon',$1::text)
         WHERE field='logo' AND entity_id=(SELECT id FROM entities WHERE slug='andamio')`,
        [path],
      );
      const { data } = await read(listEntities, '/v1/entities?q=andamio');
      const full = `https://api.1694.io${path}`;
      expect(data[0].logo).toEqual({
        lightUrl: full,
        darkUrl: full,
        iconUrl: full,
      });
      const all = await read(listEntities, '/v1/entities?pageSize=50');
      expect(all.data.some(({ logo }) => logo === null)).toBe(true);
    });

    it('gives the awards by program, with their source and day', async () => {
      const data = await entity('txpipe');
      expect(data.totals).toEqual([
        {
          program: 'cardano-treasury',
          readAt: '2026-12-28',
          awards: 8,
          totals: [{ meaning: 'withdrawn', amount: '4509792', unit: 'ADA' }],
          notPublished: 0,
          shared: 0,
        },
        expect.objectContaining({
          program: 'alphagrowth',
          totals: [],
          notPublished: 1,
        }),
      ]);
      expect(data.awards).toHaveLength(9);
      expect(data.awards[0]).toMatchObject({
        meaning: 'withdrawn',
        amount: {
          unit: 'ADA',
          source: { name: 'Cardano blockchain', readAt: '2026-12-28' },
        },
        governanceActionId: expect.stringMatching(/^gov_action1/),
        round: { group: 'intersect' },
      });
      expect(data.notIncluded).toEqual([
        {
          program: 'project-catalyst',
          url: expect.stringContaining('catalystexplorer.com'),
        },
      ]);
      expect(data.proposals.length).toBeGreaterThan(0);
      expect(data.description).toBe(
        `Write to ${REMOVED_EMAIL} or pay ${REMOVED_PAYMENT_ADDRESS}.`,
      );
    });

    it('keeps awards in several units apart', async () => {
      // The totals the site shows for it.
      const { awards, totals } = await entity('sundaeswap-labs');
      expect(
        totals.flatMap(({ program, totals: sums }) =>
          sums.map(({ meaning, amount, unit }) =>
            [program, meaning, amount, unit].join(' '),
          ),
        ),
      ).toEqual([
        'intersect-grants awarded 70000 ADA',
        'amaru paid 791390.75 USDM',
      ]);
      const units = new Set(awards.flatMap(({ amount }) => amount?.unit ?? []));
      expect([...units].sort()).toEqual(['ADA', 'USDM']);
    });

    it('leads from a merged entity to the one that replaced it', async () => {
      const { status, headers, body } = await get('/v1/entities/old-entry');
      expect(status).toBe(307);
      expect(headers.get('location')).toBe('/v1/entities/txpipe');
      expect(body).toMatchObject({ statusCode: 307 });
      const followed = await fetch(`${origin}/v1/entities/old-entry`);
      expect(await followed.json()).toMatchObject({ data: { slug: 'txpipe' } });
    });

    it('sends the money of a funding group to its groups', async () => {
      const data = await entity('intersect');
      expect(data.fundingGroups).toEqual([
        { slug: 'intersect', name: 'Intersect' },
      ]);
      expect(data).toMatchObject({
        awards: null,
        totals: null,
        proposals: null,
      });
    });

    it('answers 503 when a source of awards cannot be read, and 404 for no entity', async () => {
      broken.add('actions');
      expect((await get('/v1/entities/txpipe')).status).toBe(503);
      expect((await get('/v1/entities/nobody-here')).status).toBe(404);
      expect((await get('/v1/entities/No_Slug')).status).toBe(400);
    });
  });

  describe('funding groups and budget proposals', () => {
    it('says the same about a proposal under its entity as on its own', async () => {
      const slugs = await owner.query<{ slug: string }[]>(
        `SELECT DISTINCT e.slug FROM entities e JOIN entity_proposals p ON p.entity_id=e.id
         WHERE p.network='mainnet' AND NOT EXISTS (SELECT 1 FROM entity_groups g WHERE g.entity_id=e.id)`,
      );
      const listed = new Map<string, unknown>();
      const groups = await read(listFundingGroups, '/v1/funding-groups');
      for (const { slug: group, cycles } of groups.data)
        for (const { slug: cycle } of cycles)
          for (let page = 1, pages = 1; page <= pages; page++) {
            const answer = await read(
              listBudgetProposals,
              `/v1/budget-proposals?group=${group}&cycle=${cycle}&pageSize=50&page=${page}`,
            );
            pages = answer.page.totalPages;
            for (const row of answer.data)
              listed.set(`${group}/${cycle}/${row.id}`, row);
          }
      const polls = new Set<string>();
      for (const { slug } of slugs)
        for (const proposal of (await entity(slug)).proposals) {
          const { group, cycle, id, poll } = proposal;
          const own = listed.get(`${group.slug}/${cycle.slug}/${id}`);
          // A proposal two entities share names neither in the list.
          expect({ ...proposal, entity: null }).toEqual({
            ...(own as object),
            entity: null,
          });
          expect(proposal.entity.slug).toBe(slug);
          if (poll && proposal.governanceActionId) polls.add(poll.state);
        }
      // Funded proposals keep the poll they won, which their stored row lacks.
      expect(polls.size).toBeGreaterThan(0);
    }, 180_000);

    it('refuses a null character instead of failing', async () => {
      for (const path of [
        '/v1/entities?q=%00',
        '/v1/budget-proposals/%00',
        '/v1/budget-proposals?group=intersect&cycle=cardano-budget-2026&q=%00',
      ])
        expect([path, (await get(path)).status]).toEqual([path, 400]);
    });

    it('lists every group, cycle and proposal as defined', async () => {
      const groups = await read(listFundingGroups, '/v1/funding-groups');
      expect(groups.data.map(({ slug }) => slug)).toContain('intersect');
      const ids: string[] = [];
      for (const { slug: group, cycles } of groups.data) {
        const { data } = await read(
          getFundingGroup,
          `/v1/funding-groups/${group}`,
        );
        expect(data.cycles).toHaveLength(cycles.length);
        for (const { slug: cycle } of cycles) {
          const answer = await read(
            listBudgetProposals,
            `/v1/budget-proposals?group=${group}&cycle=${cycle}&pageSize=50`,
          );
          expect(answer.page.totalItems).toBeGreaterThan(0);
          ids.push(...answer.data.slice(0, 2).map(({ id }) => id));
        }
      }
      expect(ids.length).toBeGreaterThan(8);
      for (const id of ids) {
        const { data } = await read(
          getBudgetProposal,
          `/v1/budget-proposals/${encodeURIComponent(id)}`,
        );
        expect(data.id).toBe(id);
      }
    });

    it('gives a proposal with the result of its poll, by either of its IDs', async () => {
      const { data } = await read(
        getBudgetProposal,
        `/v1/budget-proposals/${SYNCED}`,
      );
      // The figures the site shows for it.
      expect(data).toMatchObject({
        title: expect.stringContaining('GOV.EXE by TxPipe'),
        cycle: { slug: 'cardano-budget-2026' },
        summary: `Ask ${REMOVED_EMAIL} or pay ${REMOVED_PAYMENT_ADDRESS}`,
        requested: { amount: '3006828', unit: 'ADA' },
        awarded: null,
        poll: {
          voters: 'dreps',
          state: 'certified',
          responses: 97,
          yesPercent: 22.5,
          certifiedAt: '2026-06-19T15:47:55.674Z',
          options: [
            {
              option: 'yes',
              responses: 34,
              votingPowerLovelace: '844525852293306',
            },
            {
              option: 'no',
              responses: 40,
              votingPowerLovelace: '2908361638335810',
            },
            {
              option: 'abstain',
              responses: 23,
              votingPowerLovelace: '1110650035033554',
            },
          ],
          threshold: { percent: 67, comparison: 'gte', met: false },
        },
      });
      const [{ ballot }] = await owner.query<{ ballot: string }[]>(
        'SELECT ballot_proposal_id AS ballot FROM budget_upstream_proposal WHERE module_proposal_id=$1',
        [SYNCED],
      );
      const other = await read(
        getBudgetProposal,
        `/v1/budget-proposals/${ballot}`,
      );
      expect(other.data).toEqual(data);
    });

    it('keeps the unit of an agreement and the votes of members', async () => {
      const agreements = await read(
        listBudgetProposals,
        '/v1/budget-proposals?group=amaru&cycle=amaru-treasury-withdrawal-2026&pageSize=50',
      );
      const units = agreements.data.map(({ paid }) => paid?.unit);
      expect(units).toContain('USDM');
      const members = await read(
        listBudgetProposals,
        '/v1/budget-proposals?group=cardano-builder-dao&cycle=round-2&q=anvil',
      );
      expect(members.data).toMatchObject([
        {
          kind: 'award',
          awarded: { amount: '401853', unit: 'ADA' },
          poll: {
            voters: 'members',
            state: 'final',
            responses: 38,
            yesPercent: 88.89,
          },
        },
      ]);
    });

    it('does not tell which proposal a wallet was paid for', async () => {
      const [{ wallet }] = await owner.query<{ wallet: string }[]>(
        `SELECT r->>'recipientAddress' AS wallet FROM funding_cycles c, jsonb_array_elements(c.record->'proposalList'->'rows') r
         WHERE c.group_slug='cardano-builder-dao' AND c.slug='round-1' AND r->>'recipientAddress' LIKE 'addr1%' LIMIT 1`,
      );
      const { data } = await read(
        listBudgetProposals,
        `/v1/budget-proposals?group=cardano-builder-dao&cycle=round-1&q=${wallet}`,
      );
      expect(data).toEqual([]);
    });

    it('names a group or cycle it does not know instead of showing another', async () => {
      for (const [query, path] of [
        ['group=nobody&cycle=round-1', 'group'],
        ['group=intersect&cycle=round-1', 'cycle'],
        ['cycle=round-1', 'group'],
      ]) {
        const { status, body } = await get(`/v1/budget-proposals?${query}`);
        expect(status).toBe(400);
        expect(body).toMatchObject({ issues: [{ location: 'query', path }] });
      }
      expect((await get('/v1/budget-proposals/none')).status).toBe(404);
      expect((await get('/v1/funding-groups/nobody')).status).toBe(404);
    });
  });

  describe('treasury', () => {
    it('gives exact totals, the newest epoch first', async () => {
      const { data, page } = await read(
        listTreasuryTotals,
        '/v1/treasury?pageSize=2',
      );
      expect(data.map(({ epoch }) => epoch)).toEqual([700, 699]);
      expect(data[0]).toMatchObject({
        treasuryLovelace: '9007199254740993',
        depositsLovelace: '9007199254740995',
        startedAt: new Date(700 * 432_000_000).toISOString(),
      });
      expect(page.totalItems).toBe(700 - 209 + 1);
      // The whole page in one call: these pods make four at a time.
      expect(treasuryReads).toEqual([[699, 700]]);
    });

    it('lists the funded projects with their vendor, and leaves tests out', async () => {
      const { data, page, reason, freshness } = await read(
        listTreasuryProjects,
        '/v1/treasury/projects?pageSize=50',
      );
      expect(page).toMatchObject({ totalItems: 68, totalPages: 2 });
      expect(reason).toBeNull();
      expect(freshness).toEqual({
        updatedAt: data[0].reading.readAt,
        epoch: null,
        stale: null,
      });
      expect(data.filter(({ vendor }) => vendor).length).toBeGreaterThan(40);
      expect(data[0].approved).toMatchObject({ epoch: 580 });
      const [{ vendor }] = data.filter((project) => project.vendor);
      const own = await read(
        listTreasuryProjects,
        `/v1/treasury/projects?vendor=${vendor.slug}`,
      );
      expect(own.data.every((p) => p.vendor.slug === vendor.slug)).toBe(true);
      for (const query of ['q=%00', 'sort=best', 'contract=x', 'pageSize=51'])
        expect([
          query,
          (await get(`/v1/treasury/projects?${query}`)).status,
        ]).toEqual([query, 400]);
    });

    it('compares projects in the order asked, and names the unknown one', async () => {
      const keys = [
        '51486a2f:CTW-26-0003',
        '9e65e4ed:NONE',
        '9e65e4ed:EC-0001-25',
      ];
      const query = keys
        .map((key) => `project=${encodeURIComponent(key)}`)
        .join('&');
      const path = `/v1/treasury/projects/compare?${query}`;
      const { data } = await read(compareTreasuryProjects, path);
      expect(data.projects.map(({ key }) => key)).toEqual([keys[0], keys[2]]);
      expect(data.unknown).toEqual([keys[1]]);
      expect(data.projects[0].milestones).toHaveLength(9);
      expect(data.projects[0].approvals).toMatchObject([
        {
          url: expect.stringContaining(
            '/cardano-governance-actions/gov_action1',
          ),
          enacted: { epoch: 580 },
          approvedLovelace: expect.stringMatching(/^\d+$/),
          votes: [{ body: 'committee', yes: 6, didNotVote: 1 }],
        },
      ]);
      for (const source of ['actions', 'votes']) {
        broken.clear();
        broken.add(source);
        expect([source, (await get(path)).status]).toEqual([source, 503]);
      }
      broken.clear();
      const refused = await get(`${path}&project=a&project=b`);
      expect(refused.status).toBe(400);
      expect(refused.body).toMatchObject({
        issues: [{ path: 'project', message: expect.stringContaining('four') }],
      });
      expect((await get('/v1/treasury/projects/compare')).status).toBe(400);
    });

    it('cannot read who reviewed a match or a kind of work, or why', async () => {
      for (const statement of [
        'SELECT reviewer FROM treasury_action_matches',
        'SELECT note FROM treasury_kinds_of_work',
        'SELECT counterparty FROM treasury_contract_movement',
        'SELECT balance_problem FROM treasury_contract',
      ])
        await expect(reader.query(statement)).rejects.toThrow(
          /permission denied/,
        );
      const columns = await owner.query<{ name: string }[]>(
        `SELECT column_name AS name FROM information_schema.columns
         WHERE table_name IN ('treasury_reviewed_matches','treasury_confirmed_kinds')`,
      );
      expect(
        columns.filter(({ name }) => /review|evidence|note/.test(name)),
      ).toEqual([]);
    });

    it('stays within the epochs on record', async () => {
      const first = await read(
        listTreasuryTotals,
        '/v1/treasury?from=0&to=210',
      );
      expect(first.data.map(({ epoch }) => epoch)).toEqual([210, 209]);
      for (const query of ['from=0&to=100', 'from=900', 'to=210&page=9']) {
        const { data } = await read(
          listTreasuryTotals,
          `/v1/treasury?${query}`,
        );
        expect([query, data]).toEqual([query, []]);
      }
      expect((await get('/v1/treasury?from=5&to=4')).body).toMatchObject({
        statusCode: 400,
        issues: [{ path: 'from' }],
      });
    });

    it('answers 503 rather than leave out an epoch', async () => {
      broken.add('epoch 650');
      expect((await get('/v1/treasury?from=649&to=651')).status).toBe(503);
    });
  });

  describe('treasury before governance', () => {
    const path = '/v1/treasury/before-governance';
    const label = (entryId: string, file: string, more: object = {}) => {
      const row: Record<string, unknown> = {
        network: 'mainnet',
        entry_id: entryId,
        purpose: 'Project Catalyst Fund 8',
        catalyst_funds: [8],
        entity_id: null,
        sources: JSON.stringify([
          { url: 'https://example.org/fund8', supports: 'Names the fund' },
        ]),
        read_on: '2026-12-31',
        reviewer: 'Reviewer name',
        reviewed_on: '2027-01-01',
        file,
        ...more,
      };
      const names = Object.keys(row);
      return owner.query(
        `INSERT INTO treasury_payment_labels(${names.join(',')})
         VALUES (${names.map((_, i) => `$${i + 1}`).join(',')})`,
        Object.values(row),
      );
    };

    it('reads a confirmed label, with its entity, as the public role', async () => {
      const id = 'mir-treasury-341-transfer';
      const find = async () =>
        (
          await read(getTreasuryBeforeGovernance, path)
        ).data.treasury.entries.find((entry) => entry.id === id);
      expect(await find()).toMatchObject({ purpose: null, sources: [] });
      const [{ id: txpipe }] = await owner.query<{ id: string }[]>(
        `SELECT id FROM entities WHERE slug='txpipe'`,
      );
      await label(id, 'test-confirmed-2027-01-01', { entity_id: txpipe });
      expect(await find()).toMatchObject({
        purpose: 'Project Catalyst Fund 8',
        catalystFunds: [8],
        entity: { slug: 'txpipe', name: 'TxPipe' },
        sources: [
          {
            url: 'https://example.org/fund8',
            supports: 'Names the fund',
            readAt: '2026-12-31',
          },
        ],
      });
      const { body } = await get(path);
      expect(JSON.stringify(body)).not.toMatch(/Reviewer name|test-confirmed/);
      expect(JSON.stringify(body)).not.toContain(hiddenWallet);
    });
  });

  describe('surveys', () => {
    const id = `${'c'.repeat(64)}%23`;

    it('gives the final result of each kind of question, without single answers', async () => {
      const { data } = await read(getSurvey, `/v1/surveys/${id}0`);
      expect(data).toMatchObject({
        id: `${'c'.repeat(64)}#0`,
        roles: ['drep', 'spo'],
        governanceActionIds: [canonicalActionId(`${'e'.repeat(64)}#1`)],
        resultState: 'final',
        closes: { epoch: 695 },
        result: { answersCounted: 4 },
      });
      expect(data.questions[4].range).toEqual({
        lowest: '0',
        highest: '9007199254740993',
      });
      expect(data.questions[6]).toMatchObject({
        type: 'rating',
        levels: ['Low', 'High'],
        range: null,
      });
      const [text, single, multiple, ranking, number, points, rating] =
        data.result.roles[0].questions;
      expect(text).toMatchObject({ answers: 4, abstained: 1, options: [] });
      expect(single.options.map(({ answers }) => answers)).toEqual([3, 1]);
      expect(multiple).toMatchObject({
        options: [{ option: 1, answers: 2 }],
        noneSelected: 1,
      });
      expect(ranking.options).toMatchObject([
        { option: 0, answers: 0, ranked: 2 },
        { option: 1, answers: 4, ranked: 4 },
      ]);
      expect(number.numbers).toEqual({
        lowest: '0',
        lowerQuartile: '1',
        median: '2',
        upperQuartile: '3',
        highest: '9007199254740993',
      });
      expect(points.options).toMatchObject([
        { answers: 2, points: '9007199254740993' },
      ]);
      expect(rating.options).toMatchObject([
        { mean: 2.5, medianLevel: null },
        { mean: null, medianLevel: '3' },
      ]);
      const text_ = JSON.stringify(data);
      for (const hidden of ['histogram', 'owner', 'd'.repeat(56)])
        expect(text_).not.toContain(hidden);
    });

    it.each([
      ['open', 0, 'pending'],
      ['open', 1, 'sealed'],
      ['sealed', 1, 'sealed'],
      ['cancelled', 0, 'none'],
    ])(
      'does not even read the result of a survey that is %s in mode %i',
      async (status, submission_mode, state) => {
        surveys = [survey(0, { status, submission_mode })];
        tallies = {};
        const { data } = await read(getSurvey, `/v1/surveys/${id}0`);
        expect(data).toMatchObject({ resultState: state, result: null });
      },
    );

    it.each([
      ['sealed', 'sealed'],
      ['provisional', 'pending'],
    ])('shows no result while the count is %s', async (phase, state) => {
      tallies = { 0: tally(phase) };
      const { data } = await read(getSurvey, `/v1/surveys/${id}0`);
      expect(data).toMatchObject({ resultState: state, result: null });
      expect(JSON.stringify(data)).not.toContain('answersCounted');
    });

    it('lists valid surveys only, and dates no impossible epoch', async () => {
      surveys = [
        survey(0),
        survey(1, { status: 'open', end_epoch: 4_000_000_000, title: '' }),
        survey(2, { valid: false, status: 'invalid' }),
        survey(3, { spec_version: 4 }),
      ];
      const all = await read(listSurveys, '/v1/surveys');
      expect(all.page.totalItems).toBe(2);
      expect(all.data[1]).toMatchObject({
        title: null,
        closes: { epoch: 4_000_000_000, date: null },
      });
      const open = await read(listSurveys, '/v1/surveys?status=open');
      expect(open.data).toHaveLength(1);
      expect((await get(`/v1/surveys/${id}2`)).status).toBe(404);
      expect((await get(`/v1/surveys/${id}9`)).status).toBe(404);
      expect((await get(`/v1/surveys/${id}70000`)).status).toBe(404);
    });

    it('answers 503 when the gateway fails or sends figures of another shape', async () => {
      tallies = { 0: tally('final', [{}, { votes: 3 }]) };
      expect((await get(`/v1/surveys/${id}0`)).status).toBe(503);
      broken.add('surveys');
      expect((await get('/v1/surveys')).status).toBe(503);
    });
  });

  it('gives its database role nothing private from the same tables', async () => {
    for (const column of [
      'entity_details.evidence',
      'entity_governance_actions.evidence',
      'entity_proposals.evidence',
      'entity_claims.id',
      'entity_disputes.subject',
      'entity_messages.id',
      'entity_wallet_links.id',
      'entity_figures.evidence',
      'budget_upstream_voter_vote.drep_id',
      'treasury_action_matches.reviewer',
    ]) {
      const [table, name] = column.split('.');
      await expect(
        reader.query(`SELECT ${name} FROM ${table}`),
        column,
      ).rejects.toThrow(/permission denied/);
    }
  });
});
