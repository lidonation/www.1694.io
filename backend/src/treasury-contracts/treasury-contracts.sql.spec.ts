import { randomUUID } from 'node:crypto';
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
import {
  chainAction,
  fakeGateway,
  fakeVotes,
} from '../../test/gateway-actions.fake';
import {
  createTreasuryTables,
  loadSundaeReading,
  loadTreasuryLedger,
} from '../../test/treasury-ledger';
import { CycleProposalsService } from '../actions-proposals/cycle-proposals.service';
import { contractSnapshotSchema } from '../actions-proposals/proposal-detail.contract';
import { proposalListSchema } from '../actions-proposals/proposal-list.contract';
import { ProposalRecordService } from '../actions-proposals/proposal-record.service';
import {
  ChainVendorContracts,
  cycleFigures,
} from '../funding-groups/chain-vendor-contracts';
import { GroupContractsController } from '../funding-groups/group-contracts.controller';
import { CycleMandateService } from '../funding-groups/cycle-mandate.service';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { actionTreasury } from '../governance-actions/governance-action-funding';
import type { IndexedAction } from '../governance-actions/governance-action-record.sql';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { ProposalDetails1796210400000 } from '../migrations/1796210400000-ProposalDetails';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import matches from '../treasury-matches/data/action-matches-2026-12-27.json';
import enactedActions from '../treasury-matches/data/enacted-withdrawals-2026-12-27.fixture.json';
import {
  CYCLE_CONTRACTS,
  actionDistribution,
  publicDistribution,
} from './action-distribution';
import { TreasuryFiguresService } from './treasury-figures.service';
import { readSundaeEvidence, type SundaeMilestone } from './milestone-evidence';
import {
  CONTRACT_MATCHED,
  NOT_MATCHED,
  NOT_READ,
  ProjectApprovals,
} from './project-approvals.service';
import {
  compareProjectsSchema,
  listProjectsSchema,
} from './tracked-projects.contract';
import { TrackedProjectsService } from './tracked-projects.service';
import { readTreasuryRecord } from './treasury-record.reader';

const url = process.env.FUNDING_TEST_DATABASE_URL;
const intersect2025 = CYCLE_CONTRACTS['intersect/2025-cardano-budget'][0];
const intersect2026 = CYCLE_CONTRACTS['intersect/cardano-budget-2026'][0];
const actionOf = (projectId: string) =>
  matches.find((m) => m.projectId === projectId).actionId;
const awardOf = (ref: string) =>
  enactedActions
    .find(({ actionId }) => actionId === ref)
    .withdrawals.reduce((sum, w) => sum + BigInt(w.amountLovelace), 0n)
    .toString();

describe.skipIf(!url)('live treasury figures (#870, Postgres)', () => {
  const schema = `treasury_figures_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  const cycles = new ChainVendorContracts(db);
  let records: ProposalRecordService;
  let groups: FundingGroupsService;

  /** The treasury block of the action endpoint, for an enacted withdrawal. */
  const action = async (ref: string) => {
    const [tx_hash, index] = ref.split('#');
    return actionTreasury(
      {
        tx_hash,
        cert_index: Number(index),
        type: 'treasury-withdrawal',
        status: 'enacted',
        withdrawals: [],
        facts_version: 1,
        withdrawal_total_lovelace: awardOf(ref),
        enacted_epoch: 650,
      } as unknown as IndexedAction,
      await readTreasuryRecord(db, [ref]),
      'mainnet',
      null,
      await readSundaeEvidence(db, ref),
    );
  };
  const contract = (columns: string, instance = intersect2025) =>
    db.query(`UPDATE treasury_contract SET ${columns} WHERE instance_id=$1`, [
      instance,
    ]);

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    await db.transaction(async ({ queryRunner }) => {
      for (const migration of [
        new FundingGroups1796175000000(),
        new CycleProposalLists1796202000000(),
        new ProposalDetails1796210400000(),
        new EntityRegistry1796400000000(),
        new EntityMerges1796425500000(),
      ])
        await migration.up(queryRunner);
    });
    await createTreasuryTables(db);
    // Three cycles the first catalogue does not have yet.
    for (const [group, cycle, actionPrefix] of [
      ['alphagrowth', 'cardano-prime', actionOf('CTW-26-0025')],
      ['amaru', 'amaru-treasury-withdrawal-2025', '60ed6ab4'],
      ['amaru', 'amaru-treasury-withdrawal-2026', '2f2fc253'],
    ] as const) {
      await db.query(
        `INSERT INTO funding_cycles(group_slug,slug,position,start_date,end_date,record)
         SELECT $1,$2,count(*)+90,'2025-01-01','2027-01-01','{}' FROM funding_cycles WHERE group_slug=$1`,
        [group, cycle],
      );
      await db.query(
        `INSERT INTO funding_cycle_actions(group_slug,cycle_slug,action_id,mark,source,read_at)
         SELECT DISTINCT $1,$2,action_ref,'verified','koios','2026-12-27'::date
         FROM treasury_action_matches WHERE starts_with(action_ref,$3)`,
        [group, cycle, actionPrefix],
      );
    }
    const chain = {
      getProposalById: (id: string) => Promise.resolve({ id }),
    };
    groups = new FundingGroupsService(db);
    records = new ProposalRecordService(
      db,
      groups,
      chain as never,
      new CycleMandateService(chain as never),
      new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
    );
  });
  beforeEach(() => loadTreasuryLedger(db));
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.destroy();
  });

  it('links a project only while the last reading of Sundae lists it, with the same figures', async () => {
    const ref = actionOf('EC-0001-25');
    const shown = async () => {
      const { contracts, ...figures } = publicDistribution(
        actionDistribution(await readTreasuryRecord(db, [ref]), ref, {
          awarded: BigInt(awardOf(ref)),
          enacted: true,
        }),
        null,
      );
      return {
        figures,
        contracts: contracts.map(({ projectUrl: _, ...rest }) => rest),
        links: contracts.map(({ projectUrl }) => projectUrl),
      };
    };
    const never = await shown();
    expect(never.links).toEqual([undefined]);
    expect(never.contracts[0]).not.toHaveProperty('onSundae');

    await loadSundaeReading(db, [
      { instanceId: intersect2025, projectId: 'EC-0001-25' },
    ]);
    const listed = await shown();
    expect(listed.links).toEqual([
      `https://treasury.sundae.fi/budgets/${intersect2025}/project/EC-0001-25`,
    ]);

    // The same ID in another budget is another project.
    await loadSundaeReading(db, [
      { instanceId: intersect2026, projectId: 'EC-0001-25' },
    ]);
    const removed = await shown();
    expect(removed.links).toEqual([undefined]);
    expect(removed).toEqual(never);
    expect({ ...listed, links: [] }).toEqual({ ...never, links: [] });
  });

  it('gives the kind of work a person confirmed, never a suggestion (#941)', async () => {
    const ref = actionOf('EC-0001-25');
    const kind = async () =>
      (await action(ref)).distribution.contracts.map((c) => c.kindOfWork);
    expect(await kind()).toEqual(['core-protocol']);
    const add = (value: string, reviewer: string | null) =>
      db.query(
        `INSERT INTO treasury_kinds_of_work(network,subject,instance_id,ref,kind,note,reviewer,reviewed_on)
         VALUES('mainnet','project',$1,'EC-0001-25',$2,'Read.',$3,CASE WHEN $3::text IS NOT NULL THEN '2027-01-02'::date END)`,
        [intersect2025, value, reviewer],
      );
    await add('research', null);
    expect(await kind()).toEqual(['core-protocol']);
    await add('research', 'Second Reader');
    expect(await kind()).toEqual(['research']);
  });

  it('gives the text of Sundae to the milestone it is about, and says when there is none', async () => {
    const ref = actionOf('ER-0004a-25');
    const read = async () => {
      const { distribution } = await action(ref);
      return distribution.contracts[0];
    };
    await db.query('TRUNCATE treasury_sundae_reading CASCADE');
    const never = await read();
    expect(never.evidence).toBeNull();

    const text = (number: number, id: string, claimFrom: string) =>
      ({
        id,
        number,
        claimFrom,
        description: null,
        acceptanceCriteria: `Criteria ${number}`,
        requiresEvidence: true,
        pauseReason: 'No form submitted',
        pauseResolution: 'Submit the form',
        resumeReason: null,
        completions: [
          {
            date: '2026-05-01T10:00:00.000Z',
            description: 'Report',
            evidence: [{ label: 'Form', url: 'javascript:alert(1)' }],
          },
        ],
        approvals: [
          {
            decision: 'Approved',
            reason: null,
            signerKeyHash: 'ab'.repeat(28),
            date: '2026-05-02T10:00:00Z',
          },
        ],
      }) satisfies SundaeMilestone;
    await loadSundaeReading(db, [
      {
        instanceId: intersect2025,
        projectId: 'ER-0004a-25',
        milestones: [
          // Positions 9 and 15 share this label and date: the number decides.
          text(15, 'm-8', '2026-02-28T00:00:00.000Z'),
          // Sundae's number is wrong here, and position 2 is another milestone.
          text(2, 'm-10', '2025-11-30T00:00:00.000Z'),
          // The contract has no such date for this label.
          text(1, 'm-0', '2020-01-01T00:00:00.000Z'),
        ],
      },
    ]);
    const { evidence, ...listed } = await read();
    expect(evidence.readAt).toMatch(/^\d{4}-.*Z$/);
    expect(
      evidence.milestones.map((m) => [m.position, m.acceptanceCriteria]),
    ).toEqual([
      [11, 'Criteria 2'],
      [15, 'Criteria 15'],
    ]);
    expect(evidence.milestones[0]).toEqual({
      position: 11,
      description: null,
      acceptanceCriteria: 'Criteria 2',
      evidenceRequired: true,
      pauseReason: 'No form submitted',
      pauseResolution: 'Submit the form',
      resumeReason: null,
      submissions: [
        {
          date: '2026-05-01T10:00:00.000Z',
          description: 'Report',
          files: [{ label: 'Form', url: 'javascript:alert(1)' }],
        },
      ],
      approvals: [
        {
          decision: 'Approved',
          reason: null,
          signerKeyHash: 'ab'.repeat(28),
          date: '2026-05-02T10:00:00Z',
        },
      ],
    });
    // Nothing else on the project changes with it.
    const { evidence: _, projectUrl: __, ...before } = never;
    const { projectUrl: ___, ...after } = listed;
    expect(after).toEqual(before);

    // Another project of the same reading brings nothing here.
    await loadSundaeReading(db, [
      { instanceId: intersect2025, projectId: 'EC-0001-25' },
    ]);
    expect((await read()).evidence).toEqual({
      readAt: expect.any(String),
      milestones: [],
    });
  });

  describe('a funding cycle', () => {
    it('returns ₳23,178,772 from Intersect 2025, with the two October returns', async () => {
      const { returned } = await cycles.read(
        'intersect',
        '2025-cardano-budget',
        null,
      );
      expect(returned).toMatchObject({
        state: 'measured',
        value: {
          amount: '23178772000000',
          transactions: [
            { amount: '55172000000', date: '2026-10-20T15:53:23.000Z' },
            { amount: '60000000000', date: '2026-10-21T15:28:58.000Z' },
            { amount: '21000000000000', date: '2026-11-06T19:57:07.000Z' },
            { amount: '2063600000000', date: '2026-11-10T21:43:45.000Z' },
          ],
        },
      });
    });

    it('splits the whole award, counting a project shared by several actions once', async () => {
      const awarded = '270531507000000';
      const { distribution, withdrawalsByMonth } = await cycles.read(
        'intersect',
        '2025-cardano-budget',
        awarded,
      );
      if (!('value' in distribution)) throw new Error(distribution.reason);
      // The contract's ₳224,640,071 less the ₳5M loan, whose action is in no cycle.
      expect(distribution.value.paid).toBe('219640071000000');
      const total = (amounts: string[]) =>
        amounts.reduce((sum, amount) => sum + BigInt(amount), 0n).toString();
      expect(total(Object.values(distribution.value))).toBe(awarded);
      expect(total(withdrawalsByMonth.value.map((m) => m.amount))).toBe(
        distribution.value.paid,
      );
    });

    it('keeps what was sent out directly apart from what was paid', async () => {
      const { contracts } = await cycles.read(
        'intersect',
        '2025-cardano-budget',
        null,
      );
      expect(contracts).toHaveLength(1);
      expect(contracts[0].assets).toEqual([
        {
          unit: 'lovelace',
          ticker: 'ADA',
          decimals: 6,
          received: '569625624000000',
          otherIn: '515204017160',
          movedIn: '0',
          paid: '224640071000000',
          sentOut: '286759917000000',
          movedOut: '18404531000000',
          depositOut: '10000000',
          returned: '23178772000000',
          held: '17157527017160',
        },
      ]);
    });

    it('gives no ada total to a cycle that also pays in stablecoins, and a true zero return', async () => {
      const { distribution, returned, contracts } = await cycles.read(
        'intersect',
        'cardano-budget-2026',
        '36724179000000',
      );
      expect(distribution).toMatchObject({
        state: 'not published',
        reason: expect.stringContaining('stablecoins'),
      });
      expect(returned).toMatchObject({ value: { amount: '0' } });
      expect(contracts[0].assets.map(({ ticker }) => ticker)).toEqual([
        'ADA',
        'USDCx',
        'USDM',
      ]);
    });

    it('reads the milestones of a programme paid through a shared contract', async () => {
      const { distribution, milestones, returned } = await cycles.read(
        'alphagrowth',
        'cardano-prime',
        '120000000000000',
      );
      expect(distribution).toMatchObject({
        value: { paid: '118800000000000', scheduled: '240000000000' },
      });
      expect(milestones.value).toEqual([
        {
          position: 1,
          label: 'm-0',
          amount: '12000000000000',
          withdrawn: true,
        },
        {
          position: 2,
          label: 'm-1',
          amount: '106800000000000',
          withdrawn: true,
        },
        { position: 3, label: 'm-2', amount: '240000000000', withdrawn: false },
      ]);
      expect(returned).toMatchObject({ value: { amount: '0' } });
      await db.query(
        `UPDATE treasury_contract_movement SET kind='returned'
         WHERE instance_id=$1 AND kind='sent_out'`,
        [intersect2026],
      );
      const later = await cycles.read('alphagrowth', 'cardano-prime', null);
      expect(later.returned).toMatchObject({ state: 'not published' });
      expect(later.returned).not.toHaveProperty('value');
    });

    it('adds up the five contracts of Amaru 2025, which pay no vendor', async () => {
      const { distribution, returned, contracts } = await cycles.read(
        'amaru',
        'amaru-treasury-withdrawal-2025',
        '1500000000000',
      );
      expect(returned).toMatchObject({ value: { amount: '920400000000' } });
      expect(contracts).toHaveLength(5);
      expect(distribution).toMatchObject({ state: 'not published' });
    });

    it('leaves what another cycle’s contract returned with that cycle', async () => {
      const refs = [actionOf('CTW-26-0001'), actionOf('EC-0001-25')];
      const record = await readTreasuryRecord(db, refs);
      expect(record.contracts).toHaveLength(2);
      const { returned } = cycleFigures(record, refs, [intersect2026], null);
      expect(returned).toMatchObject({
        value: { amount: '0', transactions: [] },
      });
    });

    it('gives no total when one matched project is missing and another is there twice', async () => {
      const refs = [actionOf('EC-0001-25'), actionOf('EC-0014-25')];
      const record = await readTreasuryRecord(db, refs);
      const [project] = record.projects;
      const { distribution } = cycleFigures(
        { ...record, projects: [project, project] },
        refs,
        [intersect2025],
        '270531507000000',
      );
      expect(distribution).toMatchObject({
        state: 'not imported',
        reason: 'A matched project was not found in its contract.',
      });
    });

    it('is unavailable while any one of its contracts is, never the sum of the rest', async () => {
      const [, ledger] =
        CYCLE_CONTRACTS['amaru/amaru-treasury-withdrawal-2025'];
      await contract(`unbalanced_since=now(),balance_problem='x'`, ledger);
      const { returned, contracts, reading } = await cycles.read(
        'amaru',
        'amaru-treasury-withdrawal-2025',
        '1500000000000',
      );
      expect(returned).toMatchObject({ state: 'not imported' });
      expect(returned).not.toHaveProperty('value');
      expect(reading.state).toBe('unbalanced');
      expect(contracts.filter(({ assets }) => !assets)).toHaveLength(1);
    });
  });

  describe('a proposal and its action', () => {
    it('say the same for every action of both Intersect cycles', async () => {
      let paid = 0;
      for (const slug of ['2025-cardano-budget', 'cardano-budget-2026']) {
        const { cycle } = await groups.findCycle('intersect', slug);
        const { rows } = proposalListSchema.parse(cycle.proposalList);
        for (const row of rows) {
          if (row.action?.status !== 'enacted') continue;
          const proposal = await records.findOne(row.id);
          const treasury = await action(row.action.id);
          const { distribution } = treasury;
          if ('value' in proposal.paid) {
            paid += 1;
            expect(treasury.distributed).toEqual(proposal.paid);
          } else {
            expect(treasury.distributed).toEqual({
              availability: 'not published',
              reason: proposal.paid.reason,
            });
          }
          expect(distribution).toEqual(proposal.distribution);
          expect(treasury.returned).toEqual(proposal.returned);
        }
      }
      expect(paid).toBe(36);
    }, 30_000);

    it('gives the list the paid amount of the page', async () => {
      const list = new CycleProposalsService(
        groups,
        undefined,
        undefined,
        undefined,
        new TreasuryFiguresService(db),
      );
      const id = actionOf('EC-0014-25');
      const { csv } = await list.download({ cycle: '2025-cardano-budget' });
      const row = csv.split('\r\n').find((line) => line.includes(`"${id}"`));
      // The stored row still says 483,106.83, from November.
      expect(row).toContain('"578571","measured","Cardano treasury contracts"');
      expect((await records.findOne(id)).paid).toMatchObject({
        value: 578_571,
      });
    });

    it('keeps all 18 milestones of a project that repeats its labels', async () => {
      const {
        distribution: { contracts },
      } = await action(actionOf('ER-0004a-25'));
      const project = contracts.find(({ id }) => id === 'ER-0004a-25');
      expect(contractSnapshotSchema.safeParse(project).success).toBe(true);
      expect(project.milestones.map(({ position }) => position)).toEqual(
        Array.from({ length: 18 }, (_, i) => i + 1),
      );
      expect(new Set(project.milestones.map(({ id }) => id)).size).toBe(14);
      expect(project.milestones[8].state).toBe('replaced');
      expect(project.milestones[15]).toEqual({
        id: 'm-11',
        position: 16,
        asset: 'ADA',
        amount: '70000',
        state: 'paid',
        claimFrom: '2026-07-15T00:00:00.000Z',
        changedAt: expect.stringMatching(/^2026-/),
        txHash:
          '0d73fead9bbc84c13fed3fce648215180b4fc1c15ae34d4e4afa1ab894963c47',
      });
      // The movement, not the ₳60,998 the cancelled and replaced rows add up to.
      expect(project.parts).toEqual({
        paid: 290_000,
        scheduled: 0,
        paused: 0,
        cancelled: 60_000,
      });
    });

    it('counts the milestones of a stablecoin project once, and gives no ada amount', async () => {
      const { distribution, distributed } = await action(
        actionOf('CTW-26-0014'),
      );
      expect(distribution).toMatchObject({
        mode: 'milestones',
        completed: 3,
        total: 12,
        contracts: [{ currency: 'USDM' }],
      });
      expect(distribution.contracts[0]).not.toHaveProperty('parts');
      expect(
        new Set(distribution.contracts[0].milestones.map((m) => m.asset)),
      ).toEqual(new Set(['ADA', 'USDM']));
      expect(distributed).not.toHaveProperty('value');
    });

    it('shows a shared project in full, and as no single action’s payment', async () => {
      const id = 'EC-0011-25 EC-0005-25';
      const { distribution, distributed } = await action(actionOf(id));
      expect(distribution.contracts[0]).toMatchObject({
        id,
        parts: { paid: 724_800 },
      });
      expect(distribution.contracts[0].sharedWith).toHaveLength(1);
      // The page shows this note beside the whole project's amounts.
      expect(distribution.contracts[0].note).toContain(
        'several governance actions',
      );
      expect(distributed).toMatchObject({
        availability: 'not published',
        reason: expect.stringContaining('several actions'),
      });
    });

    it('leaves returns with the cycle unless only this action paid the contract', async () => {
      expect((await action(actionOf('EC-0001-25'))).returned).toMatchObject({
        availability: 'not attributable',
        scope: 'cycle',
        figure: { value: 23_178_772 },
      });
      // The exchange listing loan is in no cycle.
      expect((await action(actionOf('EMI-0010-25'))).returned).toMatchObject({
        availability: 'not attributable',
        scope: 'group',
      });
      const amaru = matches.find((m) => m.actionId.startsWith('60ed6ab4'));
      expect((await action(amaru.actionId)).returned).toMatchObject({
        availability: 'measured',
        value: 920_400,
      });
      // A second withdrawal into the contract that nobody has matched yet.
      await db.query(
        `UPDATE treasury_contract_movement SET amount=amount+1 WHERE kind='withdrawal' AND instance_id=$1`,
        [amaru.instanceId],
      );
      expect((await action(amaru.actionId)).returned).toMatchObject({
        availability: 'not attributable',
      });
    });

    it('describes the whole contract when no project is published', async () => {
      const { actionId } = matches.find((m) =>
        m.instanceId?.startsWith('d161c89f'),
      );
      const { distribution, distributed } = await action(actionId);
      expect(distribution).toMatchObject({
        mode: 'unavailable',
        basis: 'contract',
        contracts: [],
        wholeContracts: [
          {
            assets: [
              { ticker: 'ADA', paid: '185000000000', sentOut: '5630000000000' },
              { ticker: 'USDCx' },
            ],
          },
        ],
      });
      expect(distributed).not.toHaveProperty('value');
    });

    it('says why there is nothing to read', async () => {
      const wallet = matches.find((m) => m.tracking === 'wallet').actionId;
      expect((await action(wallet)).distribution.basis).toBe('wallet');
      const ref = actionOf('EC-0001-25');
      await db.query(
        `UPDATE treasury_action_matches SET reviewer=NULL,reviewed_on=NULL WHERE action_ref=$1`,
        [ref],
      );
      try {
        expect((await action(ref)).distribution.basis).toBe('unmatched');
        await db.query(
          `INSERT INTO treasury_contract(network,treasury_script_hash,first_action_ref) VALUES('mainnet',$1,$2)`,
          ['f'.repeat(56), ref],
        );
        expect((await action(ref)).distribution.basis).toBe('unknown-contract');
      } finally {
        await db.query(
          `UPDATE treasury_action_matches SET reviewer='1694.io research',reviewed_on='2026-11-19' WHERE action_ref=$1`,
          [ref],
        );
      }
    });

    it.each([
      [
        'does not balance',
        () => contract(`unbalanced_since=now(),balance_problem='x'`),
        'unbalanced',
      ],
      [
        'has not been read',
        () =>
          contract('read_block=NULL,read_at=NULL,held=NULL,uncollected=NULL'),
        'not-read',
      ],
      [
        'is not tracked here',
        () => db.query('TRUNCATE treasury_contract CASCADE'),
        'off',
      ],
    ])(
      'gives a reason and no amount when the contract %s',
      async (_label, change, state) => {
        await change();
        const id = actionOf('EC-0001-25');
        const proposal = await records.findOne(id);
        const treasury = await action(id);
        expect(proposal.distribution).toMatchObject({
          mode: 'unavailable',
          reason: expect.any(String),
          reading: { state },
        });
        for (const figure of [
          proposal.paid,
          proposal.returned,
          proposal.distribution.noMatchedContract,
          treasury.distributed,
          treasury.returned,
        ]) {
          expect(figure).toHaveProperty('reason');
          expect(figure).not.toHaveProperty('value');
        }
      },
    );

    it('keeps the last good figures, marked stale, after four missed runs', async () => {
      await contract(`read_at=now()-interval '59 minutes'`);
      const id = actionOf('EC-0001-25');
      const fresh = await action(id);
      expect(fresh.distribution.reading.state).toBe('current');
      await contract(`read_at=now()-interval '61 minutes'`);
      const stale = await action(id);
      expect(stale.distribution.reading.state).toBe('stale');
      expect(stale.distributed).toMatchObject({ value: 1_823_371 });
    });
  });

  describe('a group (#872)', () => {
    const setHeader = vi.fn();
    const contractsOf = (group: string) =>
      new GroupContractsController(db).read(group, { setHeader } as never);
    const flows = [
      'received',
      'otherIn',
      'movedIn',
      'paid',
      'sentOut',
      'movedOut',
      'depositOut',
      'returned',
      'held',
    ] as const;

    it('counts the ₳18,404,531 Intersect moved between its two contracts once', async () => {
      const { contracts, total, reason } = await contractsOf('intersect');
      const ada = contracts.map((c) =>
        c.assets.find((a) => a.unit === 'lovelace'),
      );
      expect(contracts.map((c) => [c.instanceId, c.cycle])).toEqual([
        [intersect2025, '2025-cardano-budget'],
        [intersect2026, 'cardano-budget-2026'],
      ]);
      expect(ada.map((a) => [a.movedOut, a.movedIn])).toEqual([
        ['18404531000000', '0'],
        ['0', '18404531000000'],
      ]);
      expect(reason).toBeNull();
      expect(total.find((a) => a.unit === 'lovelace')).toMatchObject({
        received: '728135136000000',
        movedIn: '0',
        movedOut: '0',
        movedWithin: '18404531000000',
        paid: '371467864729060',
        returned: '23178772000000',
        held: '46620928229680',
      });
      expect(total.map((a) => a.ticker).sort()).toEqual([
        'ADA',
        'USDCx',
        'USDM',
      ]);
    });

    it.each(['intersect', 'amaru'])(
      'adds up for %s in every asset: what came in went out or is held',
      async (group) => {
        const { contracts, total } = await contractsOf(group);
        for (const asset of total) {
          const n = Object.fromEntries(
            flows.map((flow) => [flow, BigInt(asset[flow])]),
          ) as Record<(typeof flows)[number], bigint>;
          expect(n.received + n.otherIn + n.movedIn).toBe(
            n.paid +
              n.sentOut +
              n.movedOut +
              n.depositOut +
              n.returned +
              n.held,
          );
          expect(n.held).toBe(
            contracts
              .flatMap((c) => c.assets)
              .filter((a) => a.unit === asset.unit)
              .reduce((sum, a) => sum + BigInt(a.held), 0n),
          );
        }
      },
    );

    it('leaves out of the total only what stayed between its own contracts', async () => {
      await db.query(
        `UPDATE treasury_contract_movement SET counterparty=$2 WHERE instance_id=$1 AND kind='moved_out'`,
        [
          intersect2025,
          CYCLE_CONTRACTS['amaru/amaru-treasury-withdrawal-2025'][0],
        ],
      );
      const { total } = await contractsOf('intersect');
      expect(total.find((a) => a.unit === 'lovelace')).toMatchObject({
        movedIn: '18404531000000',
        movedOut: '18404531000000',
        movedWithin: '0',
      });
    });

    it.each([
      // The contract that received it has not been read since, or the one that sent it.
      ['moved_in', intersect2026, { movedIn: '0', movedOut: '18404531000000' }],
      [
        'moved_out',
        intersect2025,
        { movedIn: '18404531000000', movedOut: '0' },
      ],
    ])(
      'never goes below zero while only one side of a transfer is recorded (no %s)',
      async (kind, instanceId, expected) => {
        await db.query(
          `DELETE FROM treasury_contract_movement WHERE instance_id=$1 AND kind=$2`,
          [instanceId, kind],
        );
        const { total } = await contractsOf('intersect');
        expect(total.find((a) => a.unit === 'lovelace')).toMatchObject({
          ...expected,
          movedWithin: '0',
        });
      },
    );

    it('links to Sundae only for the contracts it lists, and gives every address', async () => {
      const [first, second] = (await contractsOf('intersect')).contracts;
      expect(first.budgetUrl).toBe(
        `https://treasury.sundae.fi/budgets/${intersect2025}`,
      );
      expect(second.budgetUrl).toContain(intersect2026);
      // Read from the chain for this contract's unspent outputs.
      expect(first.address).toBe(
        'addr1xxzc8pt7fgf0lc0x7eq6z7z6puhsxmzktna7dluahrj6g6v9swzhujsjlls7dajp59u95re0qdk9vh8mumlemw89535s4ecqxj',
      );
      const amaru = (await contractsOf('amaru')).contracts;
      expect(amaru).toHaveLength(10);
      for (const { budgetUrl, address, name, cycle } of amaru) {
        expect(budgetUrl).toBeNull();
        expect(address).toMatch(/^addr1x/);
        if (cycle.endsWith('2026')) expect(name).toMatch(/^Amaru 2026: /);
      }
    });

    it('gives no total while one contract is unavailable, and keeps the other rows', async () => {
      await contract("unbalanced_since=now(),balance_problem='ada'");
      const { contracts, total, reason } = await contractsOf('intersect');
      expect(total).toBeNull();
      expect(reason).toMatch(/does not balance/);
      expect(contracts.map((c) => c.assets === null)).toEqual([true, false]);
    });

    it('has nothing to show for a group with no contract, and no answer for an unknown one', async () => {
      expect(await contractsOf('cardano-builder-dao')).toEqual({
        group: 'cardano-builder-dao',
        reading: null,
        contracts: [],
        total: null,
        reason: null,
      });
      setHeader.mockClear();
      await expect(contractsOf('nobody')).rejects.toMatchObject({
        status: 404,
      });
      expect(setHeader).not.toHaveBeenCalled();
    });
  });

  it('matches every contract a cycle is said to own', () => {
    const used = new Set(matches.map((m) => m.instanceId));
    for (const id of Object.values(CYCLE_CONTRACTS).flat())
      expect(used).toContain(id);
  });

  describe('comparing and listing projects (#942)', () => {
    const key2025 = (id: string) => `${intersect2025.slice(0, 8)}:${id}`;
    const key2026 = (id: string) => `${intersect2026.slice(0, 8)}:${id}`;
    const withdrawn = enactedActions.map(({ actionId }, i) =>
      chainAction(actionId, {
        governance_type: 'treasury_withdrawals',
        enacted_epoch: 560 + (i % 9),
      }),
    );
    /** Actions that the gateway leaves out of its answer. */
    const unread = new Set<string>();
    const chain = fakeGateway(withdrawn);
    const gateway = {
      ...chain,
      byIds: async (refs: readonly string[]) =>
        chain.byIds(refs.filter((ref) => !unread.has(ref))),
      withdrawals: (a: { tx_hash: string; cert_index: number }) =>
        Promise.resolve([
          { amountLovelace: awardOf(`${a.tx_hash}#${a.cert_index}`) },
        ]),
    };
    const service = () =>
      new TrackedProjectsService(
        db,
        new ProjectApprovals(
          new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
          gateway as never,
          fakeVotes(),
        ),
      );
    const compare = (...keys: string[]) =>
      service().compare(compareProjectsSchema.parse({ project: keys }).project);
    const one = async (key: string) => (await compare(key)).projects[0];
    const list = (query: Record<string, string> = {}) =>
      service().list(listProjectsSchema.parse({ pageSize: '100', ...query }));
    const move = (project: string, position: number, state: string) =>
      db.query(
        `UPDATE treasury_milestone s SET state=$3 FROM treasury_project p
         WHERE p.funding_output=s.funding_output AND p.project_id=$1 AND s.position=$2`,
        [project, position, state],
      );

    it('gives a paused, a cancelled and a replaced milestone each its own state', async () => {
      const before = (await one(key2025('EC-0001-25'))).figures.milestones;
      expect(before).toMatchObject({ paid: 6, cancelled: 0, replaced: 0 });
      await move('EC-0001-25', 1, 'paused');
      await move('EC-0001-25', 2, 'cancelled');
      await move('EC-0001-25', 3, 'replaced');
      const { milestones, figures } = await one(key2025('EC-0001-25'));
      expect(milestones.slice(0, 3).map((m) => [m.position, m.state])).toEqual([
        [1, 'paused'],
        [2, 'cancelled'],
        [3, 'replaced'],
      ]);
      expect(figures.milestones).toMatchObject({
        paid: 3,
        paused: before.paused + 1,
        cancelled: 1,
        replaced: 1,
      });
      const kept = milestones.slice(3).map((m) => m.claimFrom);
      await db.query(
        `UPDATE treasury_milestone s SET claim_from='2030-01-01' FROM treasury_project p
         WHERE p.funding_output=s.funding_output AND p.project_id='EC-0001-25' AND s.position IN (2,3)`,
      );
      const moved = (await one(key2025('EC-0001-25'))).figures;
      expect(moved.dates.last).toBe(figures.dates.last);
      expect(figures.dates.last).toBe(
        [milestones[0].claimFrom, ...kept].sort().at(-1),
      );
    });

    it('counts a milestone that pays in two currencies once, with no sum', async () => {
      const project = await one(key2026('CTW-26-0003'));
      const { milestones, figures } = project;
      expect(milestones).toHaveLength(9);
      for (const { amounts } of milestones)
        expect(amounts.map(({ unit }) => unit)).toEqual(['USDCx', 'ADA']);
      expect(figures.paysIn).toEqual(['USDCx']);
      expect(figures.totals.map(({ unit }) => unit)).toEqual(['USDCx', 'ADA']);
      const { ready, ...states } = figures.milestones;
      expect(ready).toBeLessThanOrEqual(states.scheduled);
      expect(Object.values(states).reduce((a, b) => a + b)).toBe(9);
      const rows = await db.query<{ asset: string; n: number; left: string }[]>(
        `SELECT s.asset,count(*)::int AS n,
           trim_scale(sum(s.amount) FILTER (WHERE s.state='scheduled')/1000000)::text AS left
         FROM treasury_milestone s JOIN treasury_project p USING(funding_output)
         WHERE p.project_id='CTW-26-0003' GROUP BY s.asset ORDER BY s.asset='lovelace'`,
      );
      expect(rows.map(({ n }) => n)).toEqual([9, 9]);
      expect(figures.totals.map(({ scheduled }) => scheduled)).toEqual(
        rows.map(({ left }) => left),
      );
      expect(JSON.stringify(project)).not.toMatch(/"(total|sum)"/);
    });

    it('agrees with the page of the action, and shows nothing cancelled as zero', async () => {
      const { figures, approvals } = await one(key2025('EC-0001-25'));
      const ref = actionOf('EC-0001-25');
      const { distribution } = await action(ref);
      const ada = figures.totals[0];
      expect(ada.cancelled).toBe('0');
      expect(Number(ada.paid)).toBe(distribution.contracts[0].parts.paid);
      expect(Number(ada.scheduled)).toBe(
        distribution.contracts[0].parts.scheduled,
      );
      expect(approvals).toMatchObject([
        { approvedLovelace: awardOf(ref), otherProjects: 0, reason: null },
      ]);
    });

    it('keeps what was set aside apart from what the action approved', async () => {
      const { figures, approvals } = await one(key2025('EC-0013(1,2,7)-25'));
      expect(figures.totals).toMatchObject([
        { unit: 'ADA', setAside: '3975000' },
      ]);
      expect(approvals).toMatchObject([
        { approvedLovelace: '5885000000000', otherProjects: 2 },
      ]);
    });

    it('dates a change that lowers the total, with the amount and no cancelled milestone', async () => {
      const { figures, history } = await one(key2025('UTXO-EC-0002-25-05'));
      expect(figures.milestones.cancelled).toBe(0);
      expect(figures.totals[0].cancelled).toBe('2704000');
      const cancellations = history.filter((h) => h.event === 'cancelled');
      expect(cancellations.flatMap((h) => h.amounts)).toEqual([
        { unit: 'ADA', amount: '2704000' },
      ]);
      const same = history.filter((h) => h.txHash === cancellations[0].txHash);
      expect(same).toHaveLength(1);
      const dates = history.map((h) => h.at);
      expect(dates).toEqual([...dates].sort());
    });

    it('gives a reason and no figure for a contract that does not balance, and the other in full', async () => {
      await contract(`unbalanced_since=now(),balance_problem='x'`);
      const { projects } = await compare(
        key2025('EC-0001-25'),
        key2026('CTW-26-0003'),
      );
      expect(projects[0]).toMatchObject({
        title: expect.any(String),
        figures: null,
        milestones: null,
        history: null,
        reading: { state: 'unbalanced', readAt: expect.any(String) },
        reason: expect.stringContaining('does not balance'),
        approvals: [{ reason: null }],
      });
      expect(projects[1]).toMatchObject({ reason: null });
      expect(projects[1].milestones).toHaveLength(9);
      const rows = (await list({ contract: intersect2025.slice(0, 8) })).data;
      expect(rows.length).toBeGreaterThan(20);
      expect(rows.every((row) => row.figures === null && row.reason)).toBe(
        true,
      );
    });

    it('names an unknown project, keeps the order and counts a repeated one once', async () => {
      const [b, a] = [key2026('CTW-26-0003'), key2025('EC-0001-25')];
      const { projects, unknown } = await compare(b, 'ffffffff:NONE', a, b, a);
      expect(projects.map(({ key }) => key)).toEqual([b, a]);
      expect(unknown).toEqual(['ffffffff:NONE']);
      const odd = await compare('no colon', key2025('EX-000-01'));
      expect(odd.projects).toEqual([]);
      expect(odd.unknown).toHaveLength(2);
    });

    it('lists every project but the tests, and gives none without an ID a key', async () => {
      const { data, totalItems, contracts, reason } = await list();
      expect(reason).toBeNull();
      expect(totalItems).toBe(68);
      expect(data.map((p) => p.projectId)).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(EX-000-0|12345)/)]),
      );
      const unnamed = data.filter(({ key }) => key === null);
      expect(unnamed).toMatchObject([
        {
          title: 'Blink Labs milestone funding',
          projectId: null,
          vendor: null,
          approved: null,
          approvalReason: CONTRACT_MATCHED,
        },
      ]);
      expect(contracts.length).toBe(
        new Set(data.map((p) => p.contract.instanceId)).size,
      );
      const pages = await Promise.all(
        ['1', '2', '3'].map((page) => list({ page, pageSize: '25' })),
      );
      expect(pages.flatMap((p) => p.data)).toEqual(data);
    });

    it('gives no key to two projects with one ID in one contract', async () => {
      await db.query(
        `UPDATE treasury_project SET project_id='EC-0001-25' WHERE project_id='EC-0014-25'`,
      );
      const key = key2025('EC-0001-25');
      expect((await compare(key)).unknown).toEqual([key]);
      const { data } = await list({ q: 'EC-0001-25' });
      expect(data.map((p) => p.key)).toEqual([null, null]);
    });

    it('names only reviewed vendors, by the entry that stays after a merge', async () => {
      const key = key2025('EC-0001-25');
      const vendor = async () => (await one(key)).vendor;
      const [a, b] = await db.query<{ id: string; slug: string }[]>(
        'SELECT id,slug FROM entities ORDER BY id LIMIT 2',
      );
      const review = (entity: string, reviewer: string | null) =>
        db.query(
          `UPDATE treasury_action_matches SET vendor_entity_id=$1,vendor_evidence='Read.',vendor_reviewer=$2,
             vendor_reviewed_on=CASE WHEN $2::text IS NOT NULL THEN '2027-01-02'::date END
           WHERE project_id='EC-0001-25'`,
          [entity, reviewer],
        );
      await review(a.id, null);
      expect(await vendor()).toBeNull();
      await review(a.id, 'Reviewer');
      expect(await vendor()).toMatchObject({ slug: a.slug });
      expect((await list({ vendor: a.slug })).data.map((p) => p.key)).toContain(
        key,
      );
      await db.query(
        `WITH record AS (INSERT INTO entity_records(entity_id,change,author)
           VALUES($1,'Built from the public record','Public record') RETURNING id)
         INSERT INTO entity_merges(entity_id,into_entity_id,record_id) SELECT $1,$2,id FROM record`,
        [a.id, b.id],
      );
      expect(await vendor()).toMatchObject({ slug: b.slug });
      const merged = await list({ vendor: a.slug });
      expect(merged.data.map((p) => p.key)).toContain(key);
      expect((await list({ vendor: 'nobody-here' })).data).toEqual([]);
    });

    it('follows a match that a reviewer takes back', async () => {
      const key = key2025('EC-0001-25');
      await db.query(
        `UPDATE treasury_action_matches SET reviewer=NULL,reviewed_on=NULL,vendor_entity_id=NULL,vendor_evidence=NULL,
           vendor_reviewer=NULL,vendor_reviewed_on=NULL WHERE project_id='EC-0001-25'`,
      );
      expect(await one(key)).toMatchObject({
        key,
        vendor: null,
        approvals: [],
        approvalReason: NOT_MATCHED,
        figures: { paysIn: ['ADA'] },
      });
      await db.query(
        `UPDATE treasury_action_matches SET reviewer='1694.io',reviewed_on='2026-12-27' WHERE project_id='EC-0001-25'`,
      );
    });

    it('leaves the first approval out while one of two actions cannot be read', async () => {
      const key = key2025('EC-0001-25');
      const own = async () =>
        (await list({ q: 'EC-0001-25' })).data.find((p) => p.key === key);
      const { epoch } = (await own()).approved;
      const later = matches.find(
        ({ actionId, projectId }) =>
          projectId &&
          withdrawn.some(
            (a) =>
              `${a.tx_hash}#${a.cert_index}` === actionId &&
              a.enacted_epoch > epoch,
          ),
      );
      const moveTo = (instanceId: string, projectId: string, from: string) =>
        db.query(
          'UPDATE treasury_action_matches SET instance_id=$1,project_id=$2 WHERE action_ref=$3 AND project_id=$4',
          [instanceId, projectId, later.actionId, from],
        );
      await moveTo(intersect2025, 'EC-0001-25', later.projectId);
      expect((await own()).approved).toMatchObject({ epoch });
      unread.add(actionOf('EC-0001-25'));
      expect(await own()).toMatchObject({
        approved: null,
        approvalReason: NOT_READ,
      });
      unread.clear();
      await moveTo(later.instanceId, later.projectId, 'EC-0001-25');
    });

    it('says that tracking is off instead of calling a project unknown', async () => {
      await db.query('TRUNCATE treasury_contract CASCADE');
      const reason = expect.stringContaining('not running on this site');
      expect(await compare(key2025('EC-0001-25'))).toEqual({
        reason,
        projects: [],
        unknown: [],
      });
      expect(await list()).toMatchObject({ reason, data: [], totalItems: 0 });
    });
  });
});
