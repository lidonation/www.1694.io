import { ConfigService } from '@nestjs/config';
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import catalogue from '../funding-groups/data/catalogue.json';
import lists from '../funding-groups/data/proposal-lists-2026-11-19.json';
import { ProposalRecordService } from './proposal-record.service';
import { proposalListRowSchema } from './proposal-list.contract';
import { proposalDetailInputSchema } from './proposal-detail.contract';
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
  const db = {
    query: vi
      .fn()
      .mockResolvedValue([{ group_slug: group.slug, slug: cycle.slug }]),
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
  return { row, group, cycle, detail, db, groups, actions, mandate, service };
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
      returned: { availability: 'not attributable', figure: { value: 17 } },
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
  it('stablecoin progress counts actual milestones, keeps currencies and omits ADA progress', async () => {
    const { service, row, detail } = setup();
    detail.contracts = [
      {
        id: 'vendor-contract',
        currency: 'USDM',
        source,
        link: 'matched',
        note: 'Matched by code; neither source states the link',
        milestones: [
          { id: '1', amount: '123.450000', state: 'paid' },
          { id: '2', amount: '76.55', state: 'scheduled' },
        ],
      },
    ];
    const result = await service.findOne(row.id);
    expect(result?.distribution).toMatchObject({
      mode: 'milestones',
      completed: 1,
      total: 2,
      matched: true,
    });
    expect(result?.distribution).not.toHaveProperty('parts');
    expect(result?.paid).toMatchObject({ availability: 'not published' });
    expect(result?.distribution.contracts[0].milestones?.[0].amount).toBe(
      '123.450000',
    );
  });
  it('gives each contract its own Sundae project address, and none to a contract without an instance (#865)', async () => {
    const { service, row, detail } = setup();
    const contract = {
      currency: 'ADA',
      source,
      link: 'matched' as const,
      note: 'Matched by code',
    };
    const instance = 'a'.repeat(56);
    detail.contracts = [
      { ...contract, id: 'EC-0001-25', instance },
      { ...contract, id: 'EC-0013(6,10,4)-25', instance },
      { ...contract, id: 'unlisted' },
    ];
    const result = await service.findOne(row.id);
    expect(
      result?.distribution.contracts.map(({ projectUrl }) => projectUrl),
    ).toEqual([
      `https://treasury.sundae.fi/budgets/${instance}/project/EC-0001-25`,
      `https://treasury.sundae.fi/budgets/${instance}/project/EC-0013%286%2C10%2C4%29-25`,
      undefined,
    ]);
  });
  it('never invents milestone counts when contract data has not been imported', async () => {
    const { service, row, detail } = setup();
    detail.contracts = [
      {
        id: 'stable',
        currency: 'USDM',
        source,
        link: 'matched',
        note: 'No milestone data',
      },
    ];
    expect((await service.findOne(row.id))?.distribution).toMatchObject({
      mode: 'milestones',
      completed: null,
      total: null,
      availability: 'not imported',
    });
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
  it('preserves independent measured returns and explicit missing mandate', async () => {
    const { service, row, detail, mandate } = setup();
    detail.returned = {
      availability: 'measured',
      value: 920400,
      unit: 'ADA',
      source,
      mark: 'verified',
      note: 'Per withdrawal',
      scanned: 'Withdrawal contract transactions',
    };
    mandate.read.mockResolvedValue(null);
    expect(await service.findOne(row.id)).toMatchObject({
      returned: { value: 920400 },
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
