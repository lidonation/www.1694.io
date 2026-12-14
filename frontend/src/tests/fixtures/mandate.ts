import type { MandateAction } from '@/lib/mandateAction';
import type { BodyTally } from '../../../types/governance-tally';

export const mandateBody = (body: BodyTally['body']): BodyTally => ({
  body,
  yes: 123,
  no: 45,
  abstain: 6,
  yesStakeLovelace: '1000000',
  noStakeLovelace: '2000000',
  abstainStakeLovelace: '0',
  yesPercentage: 65.4,
  noPercentage: 34.6,
  explicitNoPercentage: null,
  threshold: 67,
  membersSeated: body === 'committee' ? 7 : null,
  seatedYes: body === 'committee' ? 6 : null,
  seatedNo: body === 'committee' ? 1 : null,
  seatedAbstain: body === 'committee' ? 0 : null,
  seatedNotVoted: null,
  availability: [],
});
export const mandate: Extract<MandateAction, { availability: 'imported' }> = {
  availability: 'imported',
  action: {
    id: `${'ab'.repeat(32)}#0`,
    txHash: 'ab'.repeat(32),
    certIndex: 0,
    governanceType: 'info_action',
    title: 'The on-chain mandate title',
    status: 'expired',
    expirationEpoch: 600,
    enactedEpoch: null,
    withdrawalTotalLovelace: null,
    lifecycle: {
      submission: { epoch: 580, date: '2025-08-01T00:00:00Z' },
      end: { epoch: 600, date: '2025-11-01T00:00:00Z' },
    },
    votingBodies: ['drep', 'committee', 'spo'],
    tallies: ['drep', 'committee', 'spo'].map((b) =>
      mandateBody(b as BodyTally['body']),
    ),
    tallyState: 'final',
    bootstrapPhase: false,
    securityRelevant: false,
    evaluationEpoch: 600,
  },
};
