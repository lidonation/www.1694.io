import type { CycleSummary } from '@/services/cycleSummary.types';
export const source = {
  name: 'Koios',
  url: 'https://koios.rest',
  readAt: '2026-11-19',
};
const measured = <T>(value: T) => ({
  state: 'measured' as const,
  source,
  value,
});
export const unpublished = {
  state: 'not published' as const,
  source: null,
  reason: 'No public recipient figures.',
};
export const returns = measured({
  amount: '0',
  scanned:
    'None in the two distribution transactions. Other transactions of the DAO were not scanned',
  transactions: [],
});
export const closed: Extract<CycleSummary, { kind: 'closed-per-proposal' }> = {
  group: 'intersect',
  cycle: '2025',
  kind: 'closed-per-proposal',
  series: {},
  bySource: [],
  cards: {
    reachedChain: { linked: measured(39), submitted: measured(194) },
    governanceOutcome: measured({ enacted: 37, notRatified: 2, inVoting: 0 }),
    awardedAndDistributed: {
      awarded: measured('270530000000000'),
      paid: measured('215560000000000'),
      distribution: measured({
        paid: '215560000000000',
        scheduled: '54970000000000',
        paused: '0',
        cancelled: '0',
        unmatched: '0',
      }),
    },
    returnedToTreasury: returns,
  },
};
export const lump: Extract<CycleSummary, { kind: 'lump-sum' }> = {
  group: 'cardano-builder-dao',
  cycle: 'round-1',
  kind: 'lump-sum',
  series: {},
  bySource: [
    {
      metric: 'lump_sum_ada',
      primary: measured('6000000000000'),
      reports: [],
      reportState: 'no figure from the group',
    },
    {
      metric: 'distributed_ada',
      primary: measured('5541336000000'),
      reports: [
        {
          figure: {
            state: 'reported',
            source: { ...source, name: "DAO's own report" },
            value: 5541337,
          },
          difference: '1000000',
        },
      ],
      reportState: 'reported',
    },
  ],
  cards: {
    lumpSum: {
      received: measured('6000000000000'),
      action: measured({ id: 'action-1', enactedOn: '2025-01-02T00:00:00Z' }),
      vote: measured({
        votingBodies: ['drep', 'committee'],
        securityRelevant: false,
        bootstrapPhase: false,
        tallyState: 'final',
        evaluationEpoch: 500,
        tallies: [
          {
            body: 'drep',
            yes: 2,
            no: 1,
            abstain: 0,
            yesPercentage: 80,
            noPercentage: 20,
            explicitNoPercentage: null,
            threshold: 67,
            yesStakeLovelace: null,
            noStakeLovelace: null,
            abstainStakeLovelace: null,
            membersSeated: null,
            seatedYes: null,
            seatedNo: null,
            seatedAbstain: null,
            seatedNotVoted: null,
            availability: [],
          },
        ],
      }),
    },
    awards: { made: measured(10), applications: measured(20) },
    distribution: {
      distributed: measured('5541336000000'),
      received: measured('6000000000000'),
      releasedToProgramme: unpublished,
    },
    returnedToTreasury: returns,
  },
};
export const open: Extract<CycleSummary, { kind: 'open-per-proposal' }> = {
  group: 'intersect',
  cycle: 'open',
  kind: 'open-per-proposal',
  series: {},
  bySource: [],
  cards: {
    submissions: { count: measured(25), requested: measured('2000000000000') },
    currentStep: measured({
      key: 'community-poll',
      endsAt: '2027-01-03T00:00:00Z',
    }),
    poll: measured({ aboveThreshold: 5, threshold: 50, comparison: 'gt' }),
    requestLimit: {
      requested: measured('2000000000000'),
      limit: measured('4000000000000'),
    },
  },
};
