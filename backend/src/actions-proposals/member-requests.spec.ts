import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import seed from '../funding-groups/data/builder-dao-rounds-2026-12-28.json';
import catalogue from '../funding-groups/data/catalogue-v3.json';
import { memberRoundSeedSchema } from '../funding-groups/member-rounds';
import { CycleProposalsService } from './cycle-proposals.service';
import { ProposalRecordService } from './proposal-record.service';
import { proposalListRowSchema } from './proposal-list.contract';

const { cycles } = memberRoundSeedSchema.parse(seed);
const cycle = cycles[1];
const group = catalogue.groups.find((g) => g.slug === 'cardano-builder-dao');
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
const mandates = { read: vi.fn().mockResolvedValue(null) };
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

describe('member funding requests', () => {
  it('lists the latest round with each request, its vote and its organisation', async () => {
    const result = await new CycleProposalsService(
      groups as never,
      mandates as never,
      { read: vi.fn() } as never,
      { linked: () => null, rounds: () => Promise.resolve([]) } as never,
    ).findAll({ group: group.slug, search: 'clarity' });
    expect(result.total).toBe(1);
    expect(result.data[0]).toMatchObject({
      id: 'cbdao-r2-clarity',
      vendor: { value: 'Clarity' },
      memberRequest: { usd: 150000, votes: { yes: 29, no: 3, abstain: 6 } },
      awarded: { value: 709153 },
    });
  });

  it('publishes the name, request and vote of a paid request', async () => {
    const result = await record('cbdao-r2-clarity');
    expect(result).toMatchObject({
      kind: 'award',
      vendor: { value: 'Clarity' },
      requested: { value: 709153 },
      memberRequest: { outcome: 'paid', votes: { yes: 29 } },
      returned: { availability: 'not attributable', scope: 'group' },
    });
    expect(result.sources[0].name).toBe('Member vote on Clarity');
    expect(result.sources.some((s) => /amaru|pragma/i.test(s.name))).toBe(
      false,
    );
  });

  it('says why a request that passed was not paid', async () => {
    expect(await record('cbdao-r2-atrium')).toMatchObject({
      kind: 'proposal',
      awarded: { value: 0 },
      memberRequest: { outcome: 'no-funds-left' },
      recipientAddress: null,
    });
  });

  it('refuses a paid request that is not an award', () => {
    const row = structuredClone(cycle.proposalList.rows[0]);
    row.memberRequest.outcome = 'not-paid';
    expect(proposalListRowSchema.safeParse(row).success).toBe(false);
  });

  it('refuses an unpaid request that carries money or a recipient', () => {
    const { rows } = cycle.proposalList;
    const unpaid = rows.find((r) => r.memberRequest.outcome === 'not-passed');
    const award = rows.find((r) => r.kind === 'award');
    expect(proposalListRowSchema.safeParse(unpaid).success).toBe(true);
    for (const change of [
      { awarded: award.awarded },
      { paid: award.paid },
      { recipientAddress: award.recipientAddress },
      { distributionTransaction: award.distributionTransaction },
    ])
      expect(
        proposalListRowSchema.safeParse({ ...unpaid, ...change }).success,
        Object.keys(change)[0],
      ).toBe(false);
  });
});
