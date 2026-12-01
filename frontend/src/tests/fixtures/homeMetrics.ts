import type { Metrics } from '../../../types/commonTypes';

export const homeMetricsFixture: Metrics = {
  totalRegisteredDReps: 1204,
  totalActiveDReps: 812,
  totalLiveStake: 1000000,
  totalGovernanceActions: 999,
  totalVotingPower: 2000000,
  totalRegisteredStakeAddresses: 42,
  totalProposals: 63,
  liveProposals: 7,
  votingPower: {
    delegatedToDReps: 5210000000,
    alwaysAbstain: 4380000000,
    alwaysNoConfidence: 212460000,
    total: 9802460000,
  },
  treasury: { withdrawn: null, balance: null, epoch: null },
  epoch: 594,
  chainEpoch: 594,
  updatedAt: '2026-12-01T10:00:00Z',
};
