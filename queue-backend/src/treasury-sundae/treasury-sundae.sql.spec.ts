import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Logger } from '@nestjs/common';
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
import { TreasuryContract1798390000000 } from '../../../backend/src/migrations/1798390000000-TreasuryContract';
import { TreasuryMovements1798410000000 } from '../../../backend/src/migrations/1798410000000-TreasuryMovements';
import { TreasuryBalanceCheck1798420000000 } from '../../../backend/src/migrations/1798420000000-TreasuryBalanceCheck';
import { TreasurySundae1798448400000 } from '../../../backend/src/migrations/1798448400000-TreasurySundae';
import { TreasuryPauseAmounts1798581600000 } from '../../../backend/src/migrations/1798581600000-TreasuryPauseAmounts';
import { loadTreasuryLedger } from '../../../backend/test/treasury-ledger';
import { DifferenceAlerts } from './difference-alerts';
import {
  matchMilestones,
  projectEvidence,
  type SundaeReading,
} from '../../../backend/src/treasury-contracts/milestone-evidence';
import { SundaeClient } from './sundae.client';
import { SundaeStore } from './sundae.store';
import { TreasurySundaeWorker } from './treasury-sundae.worker';

const url = process.env.BUDGET_TEST_DATABASE_URL;
const intersect1 = '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619';
const intersect2 = '51486a2f1496d4d3a688a9b111971aa9b731ed045d900b601345ca4e';
const webhook = 'https://hooks.slack.com/services/T0/B0/x';
const chainTables = [
  'treasury_contract',
  'treasury_transaction',
  'treasury_project',
  'treasury_milestone',
  'treasury_contract_movement',
];

/** Sundae's whole answer on 28 December 2026, with long texts cut short. */
const recorded = () =>
  JSON.parse(
    gunzipSync(
      readFileSync(
        join(
          __dirname,
          '../../test/treasury-tracking/sundae-2026-12-28.json.gz',
        ),
      ),
    ).toString(),
  ) as {
    errors?: unknown[];
    data: {
      indexerStatus: { healthy: boolean };
      projectCounts: { byInstance: { instanceId: string; total: number }[] };
      instances: {
        identifier: string;
        projects: {
          identifier: string;
          description: string;
          milestones: {
            status: string;
            value: { assetId: string; quantity: string }[];
            withdrawnAt: { unixMilli: string } | null;
            completions: { evidence: unknown[] }[];
            attestations: unknown[];
          }[];
        }[];
      }[];
    };
  };
type Answer = ReturnType<typeof recorded>;

const budget = (answer: Answer, id = intersect1) =>
  answer.data.instances.find(({ identifier }) => identifier === id);
const project = (answer: Answer, id: string) =>
  budget(answer).projects.find(({ identifier }) => identifier === id);
/** Takes projects out the way Sundae would: its own count follows. */
const keep = (
  answer: Answer,
  wanted: (id: string) => boolean,
  id = intersect1,
) => {
  const own = budget(answer, id);
  own.projects = own.projects.filter(({ identifier }) => wanted(identifier));
  answer.data.projectCounts.byInstance.find(
    ({ instanceId }) => instanceId === id,
  ).total = own.projects.length;
};

describe.skipIf(!url)('the daily Sundae comparison (#874, Postgres)', () => {
  const schema = `treasury_sundae_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  let answer: Answer;
  let respond: () => Response;
  let slack: string[];
  let slackStatus: number;
  const sundae = vi.fn<typeof globalThis.fetch>(() =>
    Promise.resolve(respond()),
  );

  const run = (
    settings: Record<string, string> = {},
    network: string | null = 'mainnet',
  ) => {
    const config = new ConfigService({
      CARDANO_NETWORK: 'preview',
      BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL: webhook,
      ...settings,
    });
    const store = new SundaeStore(db);
    return new TreasurySundaeWorker(
      config,
      { open: () => network && { network } } as never,
      new SundaeClient(sundae),
      store,
      new DifferenceAlerts(store, config),
    ).process();
  };
  const reading = () =>
    db.query<{ id: string; description: string | null }[]>(
      `SELECT project_id AS id,description,r.read_at FROM treasury_sundae_reading r
       LEFT JOIN treasury_sundae_project USING(network) ORDER BY instance_id,id`,
    );
  const differences = (): Promise<Record<string, unknown>[]> =>
    db.query(
      `SELECT project_id AS id,asset,chain_amount AS chain,sundae_amount AS sundae,gap,
              review_note IS NOT NULL AS reviewed,resolved_at IS NOT NULL AS resolved
       FROM treasury_sundae_difference ORDER BY id,asset`,
    );
  const chain = async () => {
    const rows: unknown[] = [];
    for (const table of chainTables)
      rows.push(
        await db.query(
          `SELECT count(*),md5(string_agg(t::text,'' ORDER BY t::text)) FROM ${table} t`,
        ),
      );
    return rows;
  };
  const known = [
    {
      id: 'ER-0004a-25',
      asset: 'lovelace',
      chain: '290000000000',
      sundae: '351000000000',
      gap: '61000000000',
      reviewed: false,
      resolved: false,
    },
    {
      id: 'EX-000-02',
      asset: 'lovelace',
      chain: null,
      sundae: '10000000',
      gap: '10000000',
      reviewed: true,
      resolved: false,
    },
  ];

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    await db.transaction(async ({ queryRunner }) => {
      for (const migration of [
        new TreasuryContract1798390000000(),
        new TreasuryMovements1798410000000(),
        new TreasuryBalanceCheck1798420000000(),
        new TreasurySundae1798448400000(),
      ])
        await migration.up(queryRunner);
      // Down and up again: the way back has to work too.
      await new TreasurySundae1798448400000().down(queryRunner);
      await new TreasurySundae1798448400000().up(queryRunner);
      await new TreasuryPauseAmounts1798581600000().up(queryRunner);
    });
    await loadTreasuryLedger(db);
    await db.query(
      `UPDATE treasury_contract SET label='Intersect Treasury Contracts 1' WHERE instance_id=$1`,
      [intersect1],
    );
  });
  beforeEach(async () => {
    await db.query(
      'TRUNCATE treasury_sundae_reading,treasury_sundae_project,treasury_sundae_difference',
    );
    await db.query(
      `UPDATE treasury_contract SET read_at=now(),unbalanced_since=NULL,balance_problem=NULL WHERE instance_id IS NOT NULL`,
    );
    answer = recorded();
    respond = () => Response.json(answer);
    slack = [];
    slackStatus = 200;
    sundae.mockClear();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(globalThis, 'fetch').mockImplementation((_, init) => {
      const { blocks } = JSON.parse(init.body as string) as {
        blocks: { text: { text: string } }[];
      };
      slack.push(blocks[0].text.text);
      return Promise.resolve(new Response(null, { status: slackStatus }));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await db.destroy();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.destroy();
  });

  it('reports the ₳61,000 on ER-0004a-25 once, and never the reviewed deposit', async () => {
    expect(await run()).toEqual({
      projects: 70,
      compared: 3,
      waiting: 0,
      differences: 2,
    });
    expect(await differences()).toEqual(known);
    expect(slack).toEqual([
      '[preview] Sundae and the chain disagree on what a project was paid. Our figures are unchanged.\n' +
        'ER-0004a-25 (Intersect Treasury Contracts 1): Sundae 351,000 ADA, chain 290,000 ADA',
    ]);
    await run();
    expect(await differences()).toEqual(known);
    expect(slack).toHaveLength(1);
  });

  it('asks once a run, and keeps the project text and evidence without any figure or state', async () => {
    await run();
    expect(sundae).toHaveBeenCalledOnce();
    expect(sundae.mock.calls[0]).toEqual([
      'https://api.treasury.sundae.fi/graphql',
      expect.objectContaining({
        method: 'POST',
        redirect: 'manual',
        signal: expect.any(AbortSignal),
      }),
    ]);
    const [{ milestones }] = await db.query<{ milestones: object[] }[]>(
      `SELECT milestones FROM treasury_sundae_project WHERE project_id='ER-0004a-25'`,
    );
    expect(milestones).toHaveLength(17);
    expect(milestones[10]).toEqual({
      id: 'm-10',
      number: 11,
      claimFrom: expect.any(String),
      title: 'Milestone 11',
      description: null,
      acceptanceCriteria: expect.any(String),
      requiresEvidence: true,
      pauseReason: null,
      pauseResolution: null,
      resumeReason: 'Resumed through the Cardano Treasury Admin.',
      completions: [
        {
          txHash: expect.stringMatching(/^[0-9a-f]{64}$/),
          date: expect.any(String),
          description: expect.any(String),
          evidence: expect.any(Array),
        },
      ],
      approvals: expect.any(Array),
    });
  });

  it('places every milestone of a project we track on its own chain position', async () => {
    await run();
    const projects = await db.query<
      {
        id: string;
        chain: { id: string; position: number; claimFrom: string }[];
        published: { id: string; number: number; claimFrom: string }[];
      }[]
    >(
      `SELECT p.project_id AS id,s.milestones AS published,(
         SELECT jsonb_agg(jsonb_build_object('id',m.label,'position',m.position,'claimFrom',m.claim_from)
           ORDER BY m.position,m.asset)
         FROM treasury_milestone m WHERE m.instance_id=p.instance_id AND m.funding_output=p.funding_output) AS chain
       FROM treasury_sundae_project s JOIN treasury_project p USING(instance_id,project_id)`,
    );
    const placed = projects.map(({ id, chain, published }) => {
      const matched = matchMilestones(chain, published);
      // No text is lost, and none is shown twice.
      expect(new Set(matched.values()).size, id).toBe(published.length);
      expect(matched.size, id).toBe(published.length);
      return [...matched].filter(([position, m]) => m.number !== position);
    });
    expect(projects).toHaveLength(69);
    expect(placed.flat()).toHaveLength(11);
  });

  it('stores the evidence and approvals in the form that the pages read', async () => {
    await run();
    const [reading] = await db.query<SundaeReading[]>(
      `SELECT read_at AS "readAt",(SELECT jsonb_agg(jsonb_build_object(
         'instanceId',instance_id,'projectId',project_id,'milestones',milestones))
         FROM treasury_sundae_project) AS projects FROM treasury_sundae_reading`,
    );
    const milestones = await db.query<
      { id: string; position: number; claimFrom: string }[]
    >(
      `SELECT m.label AS id,m.position,m.claim_from AS "claimFrom"
       FROM treasury_milestone m JOIN treasury_project p USING(instance_id,funding_output)
       WHERE p.instance_id=$1 AND p.project_id='ER-0004a-25'`,
      [intersect1],
    );
    const { milestones: shown } = projectEvidence(reading, {
      id: 'ER-0004a-25',
      instance: intersect1,
      milestones,
    } as never);
    const sent = project(answer, 'ER-0004a-25').milestones;
    expect(shown).toHaveLength(sent.length);
    const count = (of: (m: (typeof sent)[number]) => unknown[]) =>
      sent.flatMap(of).length;
    const submissions = shown.flatMap((m) => m.submissions);
    const files = submissions.flatMap((s) => s.files);
    const approvals = shown.flatMap((m) => m.approvals);
    expect(submissions).toHaveLength(count((m) => m.completions));
    expect(files).toHaveLength(
      count((m) => m.completions.flatMap((c) => c.evidence)),
    );
    expect(approvals).toHaveLength(count((m) => m.attestations));
    for (const list of [submissions, files, approvals])
      expect(list.length).toBeGreaterThan(0);
    for (const { date } of [...submissions, ...approvals])
      expect(Date.parse(date)).not.toBeNaN();
    for (const { url } of files) expect(url).toMatch(/^(https|ipfs):/);
    for (const { decision, signerKeyHash } of approvals) {
      expect(decision).toBe('Approved');
      expect(signerKeyHash).toMatch(/^[0-9a-f]{56}$/);
    }
  });

  it('alerts again when a gap changes, and closes a difference that is gone', async () => {
    await run();
    const paid = project(answer, 'ER-0004a-25').milestones.filter(
      ({ status }) => status === 'Withdrawn',
    );
    paid[0].value[0].quantity = '51000000000';
    await run();
    expect(slack).toHaveLength(2);
    expect(slack[1]).toContain('Sundae 352,000 ADA, chain 290,000 ADA');

    paid[0].value[0].quantity = '0';
    paid[1].value[0].quantity = '29000000000';
    await run();
    expect(await differences()).toEqual([
      expect.objectContaining({ id: 'ER-0004a-25', resolved: true }),
      known[1],
    ]);
    expect(slack).toHaveLength(2);
  });

  it('tells the next run about a difference that Slack did not take', async () => {
    slackStatus = 500;
    await expect(run()).rejects.toThrow('could not be delivered');
    slackStatus = 200;
    await run();
    await run();
    expect(slack).toHaveLength(2);
  });

  it('names one broken field once, however often it repeats', async () => {
    for (const { milestones } of budget(answer).projects)
      for (const milestone of milestones) milestone.status = 'Unknown';
    await expect(run()).rejects.toThrow(
      /^Sundae's answer is incomplete or has another form: .{1,150} at data\.instances\.1\.projects\.0\.milestones\.0\.status, and \d+ more$/,
    );
  });

  it.each<[string, () => void]>([
    ['a GraphQL error beside the data', () => (answer.errors = [{}])],
    ['a list shorter than its own count', () => budget(answer).projects.pop()],
    [
      'a budget left out',
      () => {
        answer.data.instances.pop();
        answer.data.projectCounts.byInstance.pop();
      },
    ],
    ['a budget that lost every project', () => keep(answer, () => false)],
    [
      'a state it never used before',
      () => (budget(answer).projects[0].milestones[0].status = 'Unknown'),
    ],
    [
      'an amount in another form',
      () =>
        (budget(answer).projects[0].milestones[0].value[0].quantity = '1.5'),
    ],
    [
      'a missing field',
      () =>
        delete (budget(answer).projects[0] as { description?: string })
          .description,
    ],
    [
      'an indexer that is behind',
      () => (answer.data.indexerStatus.healthy = false),
    ],
    ['an error page', () => (respond = () => new Response('<html>'))],
    [
      'a server error',
      () => (respond = () => new Response(null, { status: 502 })),
    ],
    [
      'an endless answer',
      () =>
        (respond = () =>
          new Response(
            new ReadableStream({
              pull: (controller) =>
                controller.enqueue(new Uint8Array(1024 * 1024).fill(32)),
            }),
          )),
    ],
  ])('keeps the last good reading after %s', async (_, breakIt) => {
    await run();
    const before = await reading();
    project(answer, 'ER-0004a-25').description = 'Must not be saved';
    breakIt();
    await expect(run()).rejects.toThrow();
    expect(await reading()).toEqual(before);
    expect(await differences()).toEqual(known);
    expect(slack).toHaveLength(1);
  });

  it('never writes a chain table, whatever Sundae says', async () => {
    const before = await chain();
    await run();
    for (const { milestones } of budget(answer).projects)
      for (const milestone of milestones)
        for (const amount of milestone.value) {
          amount.quantity = '1';
          amount.assetId = `${'a'.repeat(56)}.${'b'.repeat(64)}`;
        }
    await run();
    // However much differs, Slack can take the message.
    expect(slack[1].length).toBeLessThanOrEqual(3_000);
    expect(await chain()).toEqual(before);
  });

  it('is off with SUNDAE_SYNC_ENABLED=false, and reads nothing', async () => {
    await run();
    sundae.mockClear();
    const before = [await chain(), await reading(), await differences()];
    expect(await run({ SUNDAE_SYNC_ENABLED: 'false' })).toEqual({
      skipped: 'switched-off',
    });
    expect(sundae).not.toHaveBeenCalled();
    expect([await chain(), await reading(), await differences()]).toEqual(
      before,
    );
  });

  it.each([null, 'preview'])(
    'reads nothing where Mainnet contracts are not tracked (%s)',
    async (network) => {
      expect(await run({}, network)).toEqual({ skipped: 'not-configured' });
      expect(sundae).not.toHaveBeenCalled();
    },
  );

  it('drops a project that Sundae removed, and says that we still count it', async () => {
    await run();
    keep(answer, (id) => id !== 'EC-0001-25');
    await run();
    const ids = (await reading()).map(({ id }) => id);
    expect(ids).toHaveLength(69);
    expect(ids).not.toContain('EC-0001-25');
    expect(slack[1]).toMatch(
      /^EC-0001-25 \(Intersect Treasury Contracts 1\): Sundae no such project, chain [\d,.]+ ADA$/m,
    );
  });

  it('does not compare a contract whose own figures are not shown', async () => {
    await db.query(
      `UPDATE treasury_contract SET unbalanced_since=now(),balance_problem='test' WHERE instance_id=$1`,
      [intersect1],
    );
    expect(await run()).toMatchObject({ compared: 2, differences: 0 });
    expect(slack).toEqual([]);
  });

  it('waits an hour before it compares a new payout, on either side', async () => {
    const [milestone] = budget(answer, intersect2)
      .projects.flatMap(({ milestones }) => milestones)
      .filter(({ status }) => status === 'Active');
    milestone.status = 'Withdrawn';
    milestone.withdrawnAt = { unixMilli: `${Date.now() - 30 * 60_000}` };
    expect(await run()).toMatchObject({ differences: 2 });
    milestone.withdrawnAt = { unixMilli: `${Date.now() - 90 * 60_000}` };
    expect(await run()).toMatchObject({ differences: 3 });
  });

  it('waits with a whole project when Sundae dates its older payouts to the newest one', async () => {
    await run();
    const paidNow = (id: string) => {
      for (const milestone of project(answer, id).milestones)
        if (milestone.withdrawnAt)
          milestone.withdrawnAt = { unixMilli: `${Date.now() - 30 * 60_000}` };
    };
    // Agreed before, so nothing may be reported. Open before, so it may not be closed.
    paidNow('EMI-0004-25');
    paidNow('ER-0004a-25');
    expect(await run()).toMatchObject({ differences: 1, waiting: 2 });
    expect(await differences()).toEqual(known);
    expect(slack).toHaveLength(1);
  });

  it('keeps a difference due until there is a Slack channel to tell', async () => {
    await run({ BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL: '' });
    expect(slack).toEqual([]);
    await run();
    await run();
    expect(slack).toHaveLength(1);
  });

  it('stores text that PostgreSQL would refuse', async () => {
    project(answer, 'ER-0004a-25').description = 'a\0b\ud800c';
    await run();
    expect(await reading()).toContainEqual(
      expect.objectContaining({ id: 'ER-0004a-25', description: 'abc' }),
    );
  });
});
