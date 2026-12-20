import { describe, expect, it } from 'vitest';
import { proposalListRowSchema } from './proposal-list.contract';

const source = {
  name: 'Intersect community grants GitBook',
  url: 'https://intersect.gitbook.io/intersect-community-grants/cohort-2/drep-campaign-platform',
  readAt: '2026-12-20',
};
const notPublished = {
  availability: 'not published',
  reason: 'The source does not state this figure.',
} as const;

function grantRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'intersect-grants-2024-lidonation-drep-campaign-platform',
    kind: 'grant',
    title: 'DRep Campaign Platform',
    vendor: {
      value: 'LidoNation',
      source,
      mark: 'reported',
      note: 'Grantee as published by Intersect.',
    },
    requested: notPublished,
    awarded: {
      availability: 'reported',
      value: 130000,
      unit: 'ADA',
      source,
      mark: 'reported',
      note: 'Grant value as published by Intersect.',
    },
    paid: notPublished,
    reachedSteps: ['call', 'awarded', 'delivering', 'complete'],
    statusEvidence: { mark: 'reported', note: 'Status as published.' },
    action: null,
    recipientAddress: null,
    distributionTransaction: null,
    filters: { committee: ['Intersect / CDH'], state: ['complete'] },
    poll: null,
    updatedAt: null,
    grant: {
      committee: 'Intersect / CDH',
      programme: '2024 Intersect community grants',
      cohort: 'Cohort 2',
      grantee: 'LidoNation',
      deliverable: 'Establish the first version of the DRep Campaign Platform',
      status: { text: 'Complete', state: 'complete' },
      milestones: [
        {
          id: 'm1',
          label: 'Milestone 1',
          state: 'delivered',
          evidence: ['https://drive.google.com/file/d/1/view'],
        },
        { id: 'm2', label: 'Milestone 2', state: 'unknown', evidence: [] },
      ],
      closeOutReport: null,
      call: {
        title: 'DRep campaign platform',
        url: 'https://docs.intersectmbo.org/drep-campaign-platform',
      },
      page: source.url,
      source,
    },
    ...overrides,
  };
}

describe('grant rows', () => {
  it('accepts a grant row with its grant block and milestones', () => {
    const row = proposalListRowSchema.parse(grantRow());
    expect(row.kind).toBe('grant');
    expect(row.grant?.milestones).toHaveLength(2);
  });

  it('requires a grant block on a grant row', () => {
    expect(
      proposalListRowSchema.safeParse(grantRow({ grant: undefined })).success,
    ).toBe(false);
  });

  it.each([
    [
      'an on-chain action',
      {
        action: {
          id: `${'a'.repeat(64)}#0`,
          type: 'TreasuryWithdrawals',
          status: 'enacted',
          drepYesShare: null,
          source,
        },
      },
    ],
    ['a distribution transaction', { distributionTransaction: 'b'.repeat(64) }],
    ['a recipient address', { recipientAddress: 'addr1qxy' }],
    ['a poll', { poll: { yesShare: 50, responses: 2 } }],
  ])('rejects a grant row with %s', (_label, overrides) => {
    expect(proposalListRowSchema.safeParse(grantRow(overrides)).success).toBe(
      false,
    );
  });

  it('rejects a grant block on a non-grant row', () => {
    expect(
      proposalListRowSchema.safeParse(grantRow({ kind: 'proposal' })).success,
    ).toBe(false);
  });

  it('rejects duplicate milestone ids', () => {
    const base = grantRow();
    const grant = {
      ...base.grant,
      milestones: [
        { id: 'm1', label: 'A', state: 'delivered', evidence: [] },
        { id: 'm1', label: 'B', state: 'pending', evidence: [] },
      ],
    };
    expect(proposalListRowSchema.safeParse(grantRow({ grant })).success).toBe(
      false,
    );
  });

  it('rejects non-http evidence links', () => {
    const base = grantRow();
    const grant = {
      ...base.grant,
      milestones: [
        {
          id: 'm1',
          label: 'A',
          state: 'delivered',
          evidence: ['javascript:alert(1)'],
        },
      ],
    };
    expect(proposalListRowSchema.safeParse(grantRow({ grant })).success).toBe(
      false,
    );
  });
});
