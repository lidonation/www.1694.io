import type {
  DRepTimelinePage,
  TimelineApiEpoch,
} from '../../../types/drep-timeline';
export const TIMELINE_TEST_ID =
  'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
export const timelineFiguresFixture = {
  network: 'preview',
  canonicalDrepId: TIMELINE_TEST_ID,
  sourceRevision: 'fixture:1',
  sourceUpdatedAt: null,
  epoch: 594,
  coverage: 'unknown',
  summary: {
    votes: {
      total: 41,
      yes: 30,
      no: 6,
      abstain: 5,
      withRationale: 33,
      byEpoch: Array.from({ length: 6 }, (_, i) => ({
        epoch: 589 + i,
        count: i === 2 ? 0 : i + 1,
      })),
    },
    delegationChanges: {
      joined: 14,
      left: 3,
      netLovelace: null,
      fromEpoch: 589,
      toEpoch: 594,
    },
  },
};
export function timelineFixturePage(
  cursor?: string,
  direction = 'older',
): DRepTimelinePage {
  const start = Math.max(570, Math.min(594, Number(cursor ?? 594)));
  const numbers =
    direction === 'newer'
      ? [start, Math.min(594, start + 1)]
      : [start, Math.max(570, start - 1)];
  const epochs: TimelineApiEpoch[] = [...new Set(numbers)].map((epochNo) => {
    const timestamp = new Date(
      Date.UTC(2026, 10, 1) + (epochNo - 570) * 86400000,
    ).toISOString();
    const common = { epochNo, timestamp };
    const members = Array.from({ length: 14 }, (_, i) => ({
      id: `${epochNo}-member-${i}`,
      type: i % 2 ? 'undelegation' : 'delegation',
      stake_address: `stake_test_${epochNo}_${i}`,
      total_stake: String((i + 1) * 1000000000),
      from: { kind: 'unknown' as const },
      to: { kind: 'none' as const },
      ...common,
    }));
    return {
      epochNo,
      startTime: timestamp,
      endTime: new Date(Date.parse(timestamp) + 86400000).toISOString(),
      items: [
        {
          id: `vote-${epochNo}`,
          type: 'voting_activity',
          vote: 'Yes',
          proposal: {
            title: `A public vote in epoch ${epochNo}`,
            txHash: 'a'.repeat(64),
          },
          gov_action_proposal_id: 'a'.repeat(64) + '#0',
          time_voted: timestamp,
          ...common,
        },
        {
          id: `note-${epochNo}`,
          type: 'note',
          visibility: 'everyone',
          title: `Public note in epoch ${epochNo}`,
          preview: 'A long public note about the governance record. '.repeat(8),
          ...common,
        },
        {
          id: `bundle-${epochNo}`,
          type: 'bundled_delegations',
          count: 14,
          joinedCount: 7,
          leftCount: 7,
          netLovelace: null,
          items: members,
          ...common,
        },
        {
          id: `change-${epochNo}`,
          type: 'stake_change',
          deltaLovelace: '-1000000000',
          stakeAfterLovelace: '99000000000',
          stake_address: `stake_test_${epochNo}`,
          ...common,
        },
        {
          id: `profile-${epochNo}`,
          type: 'retirement',
          txHash: 'b'.repeat(64),
          ...common,
        },
      ],
    };
  });
  if (start === 579)
    for (const epoch of epochs) if (epoch.epochNo === 579) epoch.items = [];
  const high = Math.max(...numbers),
    low = Math.min(...numbers);
  return {
    epochs,
    nextCursor: low > 570 ? String(low - 1) : null,
    prevCursor: high < 594 ? String(high + 1) : null,
    firstEpoch: direction === 'newer' ? low : high,
    lastEpoch: direction === 'newer' ? high : low,
    registrationEpoch: 570,
    recordStartEpoch: 570,
    hasActivity: true,
    matchingEventCount: 500,
    updatedAt: null,
    epoch: null,
    chainEpoch: 594,
    figuresRevision: 'fixture:1',
    completeness: { unplacedVoteCount: 3, stakeChanges: 'unavailable' },
  };
}
