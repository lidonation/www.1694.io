import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import seed from '../funding-groups/data/amaru-agreements-2026-12-28.json';
import catalogue from '../funding-groups/data/catalogue-v3.json';
import { readActionFunding } from '../governance-actions/governance-action-funding';
import { agreementCycleSeedSchema } from '../funding-groups/agreement-cycles';
import { CycleProposalsService } from './cycle-proposals.service';
import { ProposalRecordService } from './proposal-record.service';
import { proposalListRowSchema } from './proposal-list.contract';

const { cycles } = agreementCycleSeedSchema.parse(seed);
const cycle = cycles[1];
const group = catalogue.groups.find((g) => g.slug === 'amaru');
const groups = {
  findAll: vi.fn().mockResolvedValue([
    {
      ...group,
      cycles: cycles.map(({ slug }) => ({ slug, hasRecords: true })),
      defaultCycle: cycle.slug,
    },
  ]),
  findCycle: vi.fn().mockResolvedValue({ group, cycle }),
};
const mandates = { read: vi.fn().mockResolvedValue({ id: 'mandate' }) };
const record = (id: string) =>
  new ProposalRecordService(
    {
      query: vi
        .fn()
        .mockResolvedValue([{ group_slug: group.slug, slug: cycle.slug }]),
    } as never,
    groups as never,
    { getProposalById: vi.fn() } as never,
    mandates as never,
    new ConfigService({ CARDANO_NETWORK: '' }),
  ).findOne(id);

describe('contributor agreements', () => {
  it('lists each agreement with its company, state and payments', async () => {
    const result = await new CycleProposalsService(
      groups as never,
      { read: vi.fn() } as never,
      { read: vi.fn() } as never,
      { linked: () => null, rounds: vi.fn().mockResolvedValue([]) } as never,
    ).findAll({ group: 'amaru', cycle: cycle.slug, page: 1 });
    expect(result.data.length).toBeGreaterThan(1);
    const rows = result.data.filter((r) => r.agreement);
    expect(rows[0].vendor).not.toBeNull();
    expect(rows[0].agreement.payments.length).toBeGreaterThan(0);
  });

  it('gives a listed agreement the entity of its company', async () => {
    const entity = {
      slug: 'cyber-castellum',
      name: 'Cyber Castellum',
      status: 'unclaimed',
      logo: null,
      tie: { basis: 'public_record', recordedOn: '2026-12-28' },
    };
    const proposalId = 'amaru-2026-security-research';
    const query = vi.fn().mockResolvedValue([{ proposalId, entity }]);
    const { data } = await new CycleProposalsService(
      groups as never,
      undefined,
      undefined,
      undefined,
      undefined,
      { query } as never,
      new ConfigService({ CARDANO_NETWORK: 'mainnet' }),
    ).findAll({ group: 'amaru', cycle: cycle.slug, search: 'castellum' });
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({ id: proposalId, entity });
    expect(query.mock.calls[0][1]).toEqual([
      'mainnet',
      ['amaru', `group/amaru/cycle/${cycle.slug}`],
      [proposalId],
    ]);
  });

  it('publishes a page for every agreement, with its company and amounts', async () => {
    for (const row of cycle.proposalList.rows.filter((r) => r.agreement))
      expect(await record(row.id)).toMatchObject({
        id: row.id,
        vendor: { value: row.vendor.value },
        requested: row.requested,
        agreement: row.agreement,
        lumpSumAction: null,
      });
  });

  it('counts the withdrawal as funded by its mandate, and no agreement beside it', async () => {
    const [funded] = cycles;
    const db = {
      query: vi.fn().mockResolvedValue([
        {
          group_slug: group.slug,
          cycle_slug: funded.slug,
          name: group.name,
          funding_model: group.fundingModel,
          logo: group.logo,
          mechanism: group.mechanism,
          label: funded.label,
          mandate_action_id: funded.mandateActionId,
          proposal_list: funded.proposalList,
        },
      ]),
    };
    const { origin } = await readActionFunding(
      db as never,
      funded.mandateActionId,
    );
    expect(origin.mandates[0]).toMatchObject({
      fundedProposalCount: 1,
      fundedProposals: [{ id: funded.proposalList.rows[0].id }],
    });
  });

  it('refuses an agreement on another kind of row, or a paid sum that is not its payments', () => {
    const row = cycle.proposalList.rows.find(
      (r) => r.agreement?.currency === 'ADA',
    );
    expect(proposalListRowSchema.safeParse(row).success).toBe(true);
    for (const change of [
      { kind: 'proposal' },
      { paid: { ...row.paid, value: 1 } },
      { paid: { availability: 'not published', reason: 'None.' } },
    ])
      expect(
        proposalListRowSchema.safeParse({ ...row, ...change }).success,
      ).toBe(false);
  });
});
