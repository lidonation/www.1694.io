import { ConfigService } from '@nestjs/config';
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import catalogue from '../funding-groups/data/catalogue.json';
import lists from '../funding-groups/data/proposal-lists-2026-11-19.json';
import { ProposalRecordService } from './proposal-record.service';
import { proposalListRowSchema } from './proposal-list.contract';
import { proposalDetailInputSchema } from './proposal-detail.contract';
import { emptyTreasuryRecord } from '../../test/treasury-ledger';
import type { TreasuryProject } from '../treasury-contracts/treasury-record.reader';
const source = {
  name: 'Contract index',
  url: 'https://example.test/contracts',
  readAt: '2026-12-01',
};
function setup() {
  const row = proposalListRowSchema.parse(
    structuredClone(lists[0].proposalList.rows[0]),
  );
  const group = structuredClone(catalogue.groups[0]);
  const cycle = {
    ...structuredClone(catalogue.cycles[0]),
    proposalList: { ...lists[0].proposalList, rows: [row] },
  };
  const detail = proposalDetailInputSchema.parse({
    administrator: 'Treasury administrator',
    contracts: [],
    noMatchedContract: {
      availability: 'not imported',
      reason: 'Unmatched balance not read',
    },
    returned: {
      availability: 'not attributable',
      reason: 'Shared treasury contract',
      scope: 'cycle',
      figure: {
        availability: 'measured',
        value: 17,
        unit: 'ADA',
        source,
        mark: 'verified',
        note: 'Cycle scan',
        scanned: 'Transactions spending from the cycle treasury',
      },
    },
    sources: [source],
  });
  row.detail = detail;
  const treasury = emptyTreasuryRecord();
  const db = {
    query: vi.fn((sql: string): Promise<unknown[]> =>
      Promise.resolve(
        sql.includes('treasury_contract')
          ? [{ record: treasury }]
          : [{ group_slug: group.slug, slug: cycle.slug }],
      ),
    ),
  };
  const groups = {
    findCycle: vi
      .fn()
      .mockImplementation(() => Promise.resolve({ group, cycle })),
  };
  const actions = {
    getProposalById: vi.fn().mockResolvedValue({
      id: 'gov_action1id',
      actionRef: row.action?.id,
      tallies: [{ body: 'drep', yes: 7 }],
    }),
  };
  const mandate = {
    read: vi.fn().mockResolvedValue({
      availability: 'imported',
      action: { id: 'mandate' },
    }),
  };
  const service = new ProposalRecordService(
    db as never,
    groups as never,
    actions as never,
    mandate as never,
    new ConfigService({ CARDANO_NETWORK: '' }),
  );
  /** Matches the row's action to these projects of one contract. */
  const track = (...projects: Partial<TreasuryProject>[]) => {
    const instanceId = 'a'.repeat(56);
    treasury.tracked = true;
    treasury.contracts = [
      {
        instanceId,
        scriptHash: 'c'.repeat(56),
        label: null,
        registryTx: 'b'.repeat(64),
        readBlock: 1,
        readAt: new Date().toISOString(),
        unbalancedSince: null,
        held: {},
        uncollected: '0',
        flows: {},
        moves: [],
        returns: [],
        actions: [row.action.id],
      },
    ];
    treasury.projects = projects.map((project, i) => ({
      instanceId,
      projectId: `project-${i}`,
      title: null,
      kindOfWork: null,
      onSundae: true,
      flows: {},
      paidByMonth: [],
      milestones: [],
      ...project,
    }));
    treasury.matches = treasury.projects.map(({ projectId }) => ({
      ref: row.action.id,
      tracking: 'project',
      instanceId,
      projectId,
    }));
  };
  return {
    row,
    group,
    cycle,
    detail,
    db,
    groups,
    actions,
    mandate,
    service,
    track,
  };
}
describe('proposal page record (#372)', () => {
  it('keeps overall group figures separate from cycle figures for proposal comparisons', async () => {
    const { service, row, group, cycle } = setup();
    const base = {
      metric: 'distributed_ada',
      value: 11100000,
      sourceName: 'Group website',
      url: 'https://example.test/total',
      readAt: '2026-11-19',
      mark: 'reported',
      note: 'Across both rounds',
    };
    group.reportedFigures = [base] as typeof group.reportedFigures;
    cycle.reportedFigures = [
      { ...base, value: 5541335, note: 'Round 1' },
    ] as typeof cycle.reportedFigures;
    const result = await service.findOne(row.id);
    expect(result?.overallReportedFigures).toEqual([base]);
    expect(result?.roundReportedFigures).toHaveLength(2);
  });

  it('derives scope and all ordered step states from the record, preserving facts and canonical action', async () => {
    const { service, row, cycle } = setup();
    const result = await service.findOne(row.id);
    expect(result).toMatchObject({
      id: row.id,
      group: { slug: 'intersect' },
      cycle: { slug: cycle.slug, state: 'closed' },
      requested: row.requested,
      action: { id: 'gov_action1id', tallies: [{ yes: 7 }] },
      mandateAction: { action: { id: 'mandate' } },
    });
    expect(result?.steps).toHaveLength(cycle.steps.length);
    expect(
      result?.steps.filter((s) => s.state === 'at this step'),
    ).toHaveLength(1);
    expect(result?.steps[0].state).toBe('reached');
    expect(result?.steps.at(-1)?.state).toBe('not reached');
  });
  it('completed records have no current step; invalid step keys fail closed', async () => {
    const { service, row, detail } = setup();
    detail.completed = true;
    expect(
      (await service.findOne(row.id))?.steps.every(
        (s) => s.state === 'reached',
      ),
    ).toBe(true);
    row.reachedSteps = ['other-cycle-step'];
    await expect(service.findOne(row.id)).rejects.toMatchObject({
      status: 503,
    });
  });
  it('stablecoin progress counts the milestones still to complete, keeps currencies and omits ADA progress', async () => {
    const { service, row, track } = setup();
    const usdm =
      'c48cbb3d5e57ed56e276bc45f99ab39abe94e6cd7ac39fb402da47ad0014df105553444d';
    const milestone = (
      position: number,
      state: 'paid' | 'scheduled' | 'cancelled' | 'replaced',
      amount: string,
      asset = usdm,
    ) => ({
      position,
      state,
      amount,
      asset,
      label: 'm-1',
      claimFrom: '2026-12-01T00:00:00Z',
      changedTx: 'c'.repeat(64),
      changedAt: '2026-12-02T00:00:00Z',
    });
    track({
      milestones: [
        milestone(1, 'paid', '123450000'),
        milestone(1, 'paid', '1180000', 'lovelace'),
        milestone(2, 'scheduled', '76550000'),
        milestone(3, 'cancelled', '1'),
        milestone(4, 'replaced', '1'),
      ],
    });
    const result = await service.findOne(row.id);
    expect(result?.distribution).toMatchObject({
      mode: 'milestones',
      completed: 1,
      total: 2,
      matched: true,
    });
    expect(result?.distribution).not.toHaveProperty('parts');
    expect(result?.paid).toMatchObject({ availability: 'not published' });
    expect(
      result?.distribution.contracts[0].milestones?.map((m) => [
        m.position,
        m.amount,
        m.asset,
      ]),
    ).toEqual([
      [1, '123.45', 'USDM'],
      [1, '1.18', 'ADA'],
      [2, '76.55', 'USDM'],
      [3, '0.000001', 'USDM'],
      [4, '0.000001', 'USDM'],
    ]);
  });
  it('gives each project its own Sundae address (#865)', async () => {
    const { service, row, track } = setup();
    track({ projectId: 'EC-0001-25' }, { projectId: 'EC-0013(6,10,4)-25' });
    const result = await service.findOne(row.id);
    const instance = 'a'.repeat(56);
    expect(
      result?.distribution.contracts.map((contract) =>
        'projectUrl' in contract ? contract.projectUrl : null,
      ),
    ).toEqual([
      `https://treasury.sundae.fi/budgets/${instance}/project/EC-0001-25`,
      `https://treasury.sundae.fi/budgets/${instance}/project/EC-0013%286%2C10%2C4%29-25`,
    ]);
  });
  it('never falls back to the stored figures of a withdrawal it cannot read', async () => {
    const { service, row, detail } = setup();
    expect(row.paid).toHaveProperty('value');
    detail.contracts = [
      { id: 'old', currency: 'ADA', source, link: 'matched', note: 'Old' },
    ];
    const result = await service.findOne(row.id);
    expect(result?.distribution).toMatchObject({
      mode: 'unavailable',
      contracts: [],
      reason: expect.any(String),
    });
    for (const figure of [result?.paid, result?.returned])
      expect(figure).not.toHaveProperty('value');
  });
  it('award has no own action and suppresses unpublished name/request, retaining genuine scanned zero', async () => {
    const { service, row, group, detail, actions } = setup();
    group.fundingModel = 'lump-sum';
    row.kind = 'award';
    row.action = null;
    row.recipientAddress = 'addr_recipient';
    row.distributionTransaction = 'a'.repeat(64);
    detail.returned = {
      availability: 'measured',
      value: 0,
      unit: 'ADA',
      source,
      mark: 'verified',
      note: 'No donation outputs',
      scanned:
        'Only the two distribution transactions; other DAO transactions not scanned',
    };
    const result = await service.findOne(row.id);
    expect(result).toMatchObject({
      action: null,
      recipientAddress: 'addr_recipient',
      distributionTransaction: 'a'.repeat(64),
      vendor: { availability: 'not published' },
      requested: { availability: 'not published' },
      returned: { value: 0, scanned: expect.stringContaining('Only the two') },
      lumpSumAction: { action: { id: 'mandate' } },
    });
    expect(actions.getProposalById).not.toHaveBeenCalled();
  });
  it('does not confuse unknown membership with ambiguous membership or failed reads', async () => {
    const { db, service } = setup();
    db.query.mockResolvedValue([]);
    expect(await service.findOne('20')).toBeNull();
    db.query.mockResolvedValue([
      { group_slug: 'a', slug: 'x' },
      { group_slug: 'b', slug: 'y' },
    ]);
    await expect(service.findOne('20')).rejects.toMatchObject({ status: 503 });
  });
  it('says when the mandate is missing, and still names the detail’s sources', async () => {
    const { service, row, mandate } = setup();
    mandate.read.mockResolvedValue(null);
    expect(await service.findOne(row.id)).toMatchObject({
      mandateAction: null,
      sources: expect.arrayContaining([source]),
    });
  });
  it('lists the sources of a proposal from the most specific to the group’s own', async () => {
    const { service, row, group, cycle } = setup();
    const names = (await service.findOne(row.id))?.sources.map((s) => s.name);
    const own = [
      ...new Set([...cycle.sources, ...group.sources].map((s) => s.label)),
    ];
    expect(names?.[0]).toBe(source.name);
    expect(names?.slice(-own.length)).toEqual(own);
  });
  it('keeps an existing curated record readable when its linked action is not indexed', async () => {
    const { service, row, actions } = setup();
    actions.getProposalById.mockRejectedValue(new NotFoundException());
    expect(await service.findOne(row.id)).toMatchObject({
      id: row.id,
      action: { availability: 'not imported', id: row.action?.id },
    });
  });
});

it('serves no hard-coded historical poll; the frozen Ekklesia record supplies 2025 results', async () => {
  const { service, row } = setup();
  row.poll = null;
  expect(await service.findOne(row.id)).not.toHaveProperty('historicalPoll');
  row.poll = { proposalId: '20', yesShare: 60, responses: 10 };
  expect(await service.findOne(row.id)).toMatchObject({
    poll: { proposalId: '20' },
  });
});
