import { expect, test } from 'vitest';
import { useDelegationContent } from '@/components/analytics/DelegationContent';
import { delegationAnalyticsResponse } from '@/components/analytics/delegationAnalytics.types';
import { useDRepAnalyticsContent } from '@/components/analytics/DRepAnalyticsContent';
import { drepAnalyticsResponse } from '@/components/analytics/drepAnalytics.types';
import { useGovernanceActionsContent } from '@/components/analytics/GovernanceActionsContent';
import { governanceActionsAnalyticsResponse } from '@/components/analytics/governanceActionsAnalytics.types';
import type { TreasuryAnalytics } from '@/components/analytics/treasury.types';
import { useTreasuryContent } from '@/components/analytics/TreasuryCards';
import { useVotingBodiesContent } from '@/components/analytics/VotingBodiesContent';
import { votingBodiesAnalyticsResponse } from '@/components/analytics/votingBodiesAnalytics.types';
import { bareRoutePatterns } from '@/i18n/bareRoutes';
import { MAX_RESULT_CHARACTERS } from '../../../../packages/agent-tools/src/tool';
import { renderUi } from '../components/ui/helpers';
// Recorded from api.1694.io on 26 December 2026, for epochs 667 to 676.
import recorded from './fixtures/statsResponses.json';
import { run, siteUrl } from './runRecorded';

const retry = () => {};
/** The response of each topic, and the page's own reading of it. */
const topics = {
  delegation: {
    route: 'delegation',
    result: 'delegation',
    page: '/analytics/delegation',
    useContent: (answer: unknown) =>
      useDelegationContent(delegationAnalyticsResponse.parse(answer), retry),
  },
  dreps: {
    route: 'dreps',
    result: 'dreps',
    page: '/analytics/dreps',
    useContent: (answer: unknown) =>
      useDRepAnalyticsContent(drepAnalyticsResponse.parse(answer), null, retry),
  },
  actions: {
    route: 'governance-actions',
    result: 'actions',
    page: '/analytics/governance-actions',
    useContent: (answer: unknown) =>
      useGovernanceActionsContent(
        governanceActionsAnalyticsResponse.parse(answer),
        retry,
      ),
  },
  voting_bodies: {
    route: 'voting-bodies',
    result: 'votingBodies',
    page: '/analytics/voting-bodies',
    useContent: (answer: unknown) =>
      useVotingBodiesContent(
        votingBodiesAnalyticsResponse.parse(answer),
        retry,
      ),
  },
  treasury: {
    route: 'treasury',
    result: 'treasury',
    page: '/analytics',
    useContent: (answer: unknown) =>
      useTreasuryContent(answer as TreasuryAnalytics, retry),
  },
} as const;
type Topic = keyof typeof topics;

function Figures({
  answer,
  useContent,
}: {
  answer: unknown;
  useContent: (answer: unknown) => ReturnType<typeof useDelegationContent>;
}) {
  const { figures } = useContent(answer);
  return figures.map(({ value, detail }, index) => (
    <p key={index}>
      {value} / {detail}
    </p>
  ));
}

/** The figures an agent gets, and those the page shows, from one answer. */
async function both(topic: Topic, change: Record<string, unknown> = {}) {
  const { route, result: key, useContent } = topics[topic];
  const answer = { ...recorded[route], ...change };
  const { outcome, result } = await run(
    'get_governance_stats',
    { topic },
    { [`analytics/${route}`]: answer, 'misc/metrics': recorded.metrics },
  );
  const { container } = renderUi(
    <Figures answer={answer} useContent={useContent} />,
  );
  for (const tip of container.querySelectorAll('[role="tooltip"]'))
    tip.remove();
  return {
    outcome,
    result,
    figures: result?.[key] as Record<string, unknown> | undefined,
    page: [...container.querySelectorAll('p')].map(({ textContent }) =>
      textContent.replace(/\s+/g, ' '),
    ),
  };
}

test.each([
  [
    'delegation',
    ['75.5% / ₳ 16.2B of ₳ 21.45B', '83,908 / 133', '— / —', '44.5% / 0.1%'],
    {
      asOfEpoch: 675,
      stakedAda: '21453228727.11714',
      delegatedAda: '16201449204.69478',
      delegatedPercent: 75.5,
      delegators: 83908,
      delegatorsChange: 133,
      changedAddresses: null,
      changedAda: null,
      under500AdaPercent: 44.5,
      under500AdaStakePercent: 0.1,
    },
  ],
  [
    'dreps',
    ['243 / 1,045', '₳ 4.09B / ₳ 549.65M less', '53%', '76%'],
    {
      activeDReps: 243,
      registeredDReps: 1045,
      votingPowerAda: '4090105710.884432',
      votingPowerChangeAda: '-549646054.897233',
      top10Percent: 53.2,
      turnout: { averagePercent: 76.4, actions: 3, throughEpoch: 676 },
    },
  ],
  [
    'actions',
    ['7 / 169', '5 / 3 treasury', '0 / 6 whose voting closed', '— / '],
    {
      submitted: 7,
      submittedInTotal: 169,
      inVoting: 5,
      treasuryWithdrawalsInVoting: 3,
      enacted: 0,
      votingClosed: 6,
    },
  ],
  [
    'voting_bodies',
    ['6 / ', '78.8% / Average over 6', '0.1% / Average over 1', '66.7% / '],
    {
      closedActions: 6,
      dreps: { averageTurnoutPercent: 78.8, actions: 6 },
      stakePools: { averageTurnoutPercent: 0.1, actions: 1 },
      committee: { averageTurnoutPercent: 66.7, actions: 6 },
    },
  ],
  [
    'treasury',
    ['₳ 1.46B / ₳ 32.07M', '₳ 32.07M', '₳ 0 / 0 withdrawals', '₳ 92.1'],
    {
      balanceAda: '1455231756.466006',
      changeAda: '32069058.488181',
      withdrawnAda: '0',
      withdrawals: 0,
      donatedAda: '92.1',
      donationsComplete: false,
    },
  ],
] as const)(
  '%s has the figures of its analytics page',
  async (topic, shown, expected) => {
    const { result, figures, page } = await both(topic);
    expect(page).toHaveLength(shown.length);
    shown.forEach((text, index) => expect(page[index]).toContain(text));
    expect(figures).toMatchObject(expected);
    expect(result).toMatchObject({
      url: siteUrl + topics[topic].page,
      epoch: 676,
      period: { from: 667, to: 676 },
      updatedAt: expect.stringMatching(/^2026-12-2[56]T/),
    });
    expect(bareRoutePatterns).toContain(topics[topic].page);
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(
      MAX_RESULT_CHARACTERS,
    );
    // Three epochs, or closed actions, and no address of anyone.
    const latest = figures?.recent ?? figures?.recentlyClosed;
    expect(latest).toHaveLength(3);
    expect(JSON.stringify(result)).not.toMatch(/addr1|stake1/);
  },
);

test('no median without an enacted action, which is not a missing figure', async () => {
  const { figures } = await both('actions');
  expect(figures).not.toHaveProperty('medianEpochsToEnactment');
});

const gone = { status: 'unavailable', points: [] };
const missing = { status: 'unavailable', data: null };
const {
  delegation,
  dreps,
  treasury,
  'governance-actions': actions,
  'voting-bodies': bodies,
} = recorded;

test.each([
  [
    'the stake is unavailable',
    'delegation',
    { stakedAda: { ...delegation.stakedAda, ...gone } },
    0,
    { stakedAda: null, delegatedAda: null, delegatedPercent: null },
  ],
  [
    'a settled epoch is missing',
    'delegation',
    { delegators: { ...delegation.delegators, reason: 'epoch_missing' } },
    1,
    { delegators: null, delegatorsChange: null },
  ],
  [
    'the voting power is unavailable',
    'dreps',
    { votingPower: { ...dreps.votingPower, ...gone } },
    1,
    { votingPowerAda: null, votingPowerChangeAda: null, activeDReps: 243 },
  ],
  [
    'the turnout is unavailable',
    'dreps',
    { turnout: { ...dreps.turnout, ...gone, rollingAverage: [] } },
    3,
    { turnout: null },
  ],
  [
    'the stake pool snapshots are unavailable',
    'voting_bodies',
    { coverage: { poolSnapshotsFromEpoch: null } },
    2,
    { stakePools: { averageTurnoutPercent: null, actions: 1 } },
  ],
  [
    'one action has no recorded turnout',
    'voting_bodies',
    {
      turnout: {
        ...bodies.turnout,
        points: bodies.turnout.points.map((point, index) =>
          index ? point : { ...point, turnout: null },
        ),
      },
    },
    1,
    { dreps: { averageTurnoutPercent: null, actions: 6 } },
  ],
  [
    'the withdrawals may be incomplete',
    'treasury',
    { withdrawals: { ...treasury.withdrawals, status: 'partial' } },
    2,
    { withdrawnAda: null, withdrawals: null },
  ],
  [
    'the donations are unavailable',
    'treasury',
    { donations: { ...treasury.donations, ...missing } },
    3,
    { donatedAda: null },
  ],
] as const)(
  'when %s, the page shows a dash and %s has null, never zero',
  async (_, topic, change, index, expected) => {
    const { page, figures } = await both(topic, change);
    expect(page[index]).toMatch(/^(₳ )?—/);
    expect(figures).toMatchObject(expected);
  },
);

test('when no action closed lately, the turnout is the last known one, as on the page', async () => {
  const rollingAverage = dreps.turnout.rollingAverage.map((point) =>
    point.epoch > 674 ? { ...point, percentage: null, actionCount: 0 } : point,
  );
  const known = rollingAverage.find(({ epoch }) => epoch === 674)!;
  const { page, figures } = await both('dreps', {
    turnout: { ...dreps.turnout, rollingAverage },
  });
  expect(page[3]).toContain('epoch 674');
  expect(figures?.turnout).toMatchObject({
    averagePercent: Math.round(known.percentage! * 10) / 10,
    throughEpoch: 674,
  });
});

test('the numbers of DReps now come from the site metrics, and may be missing', async () => {
  const { figures } = await both('dreps');
  expect(figures?.now).toEqual({ activeDReps: 247, registeredDReps: 1044 });
  const { result } = await run(
    'get_governance_stats',
    { topic: 'dreps' },
    { 'analytics/dreps': dreps },
  );
  expect(result?.dreps).toMatchObject({ now: null, activeDReps: 243 });
});

test('the date covers the turnout too, unless it is unavailable', async () => {
  const updatedAt = '2026-12-27T00:00:00Z';
  const turnout = { ...dreps.turnout, updatedAt };
  expect((await both('dreps', { turnout })).result?.updatedAt).toBe(updatedAt);
  const none = { ...turnout, status: 'unavailable' };
  expect((await both('dreps', { turnout: none })).result?.updatedAt).not.toBe(
    updatedAt,
  );
});

test('a topic without any figure is an error, and so is a failed read', async () => {
  const { outcome } = await both('actions', {
    actions: { ...actions.actions, ...missing },
  });
  expect(outcome).toMatchObject({
    status: 'error',
    error: { code: 'unavailable' },
  });
  expect(
    (await run('get_governance_stats', { topic: 'treasury' })).outcome,
  ).toMatchObject({ status: 'error', error: { code: 'unavailable' } });
  expect(
    (await run('get_governance_stats', { topic: 'wallets' })).outcome,
  ).toMatchObject({ status: 'error', error: { code: 'invalid_input' } });
});
