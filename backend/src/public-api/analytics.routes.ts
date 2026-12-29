import { z } from 'zod';
import { governanceActionTypeSchema } from '../governance-actions/governance-actions.schemas';
import {
  count,
  defineRoute,
  epoch,
  exampleFreshness,
  lovelace,
  noInput,
  percent,
  recordAnswer,
  utcDate,
} from './contract';

const TAG = 'Analytics';

/** Each epoch of a period can take a gateway call. Raising it later breaks nobody. */
export const MAX_ANALYTICS_EPOCHS = 100;

const period = z.object({
  from: epoch.describe('First epoch.'),
  to: epoch.describe('Last epoch.'),
});

const periodQuery = z.object({
  from: z.coerce
    .number()
    .int()
    .min(0)
    .max(2_147_483_647)
    .optional()
    .describe(
      'First epoch. By default the period has 73 epochs, which is about a year on mainnet.',
    ),
  to: z.coerce
    .number()
    .int()
    .min(0)
    .max(2_147_483_647)
    .optional()
    .describe('Last epoch. The current one when it is left out or later.'),
});

const SHARED_TEXT = `The period can have ${MAX_ANALYTICS_EPOCHS} epochs. A figure that is missing is null, never 0. Then \`state\` is not \`complete\`, \`reasons\` says why, and \`latestEpoch\` and \`updatedAt\` say how far the source had come.`;

const coverage = {
  state: z
    .enum(['complete', 'partial', 'unavailable'])
    .describe(
      '`partial`: some figures are missing. `unavailable`: all of them are.',
    ),
  reasons: z
    .array(z.string())
    .describe(
      'Short codes that say what is missing, such as `latest_epoch_not_settled`. Empty when complete. Codes can be added.',
    ),
  latestEpoch: epoch
    .nullable()
    .describe('Newest epoch in the source. Null when it is not known.'),
  updatedAt: utcDate
    .nullable()
    .describe('When the source was last updated. Null when it is not known.'),
};

/** Figures over time, with what is known about the ones that are missing. */
const series = <T extends z.ZodType>(point: T, description: string) =>
  z.object({ ...coverage, points: z.array(point) }).describe(description);

const perEpoch = <T extends z.ZodRawShape>(shape: T, description: string) =>
  series(z.object({ epoch, ...shape }), `${description} One row per epoch.`);

const change = z.object({
  delegators: count.nullable(),
  lovelace: lovelace.nullable(),
});

const delegation = z.object({
  period,
  delegators: perEpoch(
    { delegators: count.nullable() },
    'Accounts that delegate their vote to a DRep, without the automatic options.',
  ),
  delegated: perEpoch(
    {
      toDRepsLovelace: lovelace.nullable(),
      toAutomaticOptionsLovelace: lovelace
        .nullable()
        .describe('To always abstain or always no confidence, in lovelace.'),
      notDelegatedLovelace: lovelace.nullable(),
      totalLovelace: lovelace.nullable(),
    },
    'Where the ada in stake pools delegates its vote.',
  ),
  changes: perEpoch(
    {
      first: change.describe('Delegated for the first time.'),
      changed: change.describe('Moved to another DRep or option.'),
      removed: change.describe('Stopped delegating.'),
    },
    'What changed during the epoch.',
  ),
  sizes: perEpoch(
    {
      bands: z
        .array(
          z.object({
            fromLovelace: lovelace.describe('Smallest amount, in lovelace.'),
            belowLovelace: lovelace
              .nullable()
              .describe('Amounts stay below this. Null for no limit.'),
            delegators: count,
            lovelace,
            delegatorsPercent: percent.nullable(),
            lovelacePercent: percent.nullable(),
          }),
        )
        .nullable(),
    },
    'Accounts that delegate to a DRep, by the amount they hold.',
  ),
});

const turnoutPoint = z.object({
  actionId: z.string().describe('CIP-129 governance action ID.'),
  closedEpoch: epoch.describe('Epoch in which voting was over.'),
  percent: percent.nullable(),
});

const turnout = (description: string) =>
  series(turnoutPoint, `${description} One row per closed action.`).extend({
    average: z
      .array(
        z.object({
          epoch,
          percent: percent.nullable(),
          actions: count,
        }),
      )
      .describe(
        'Average of the actions that closed in the last six epochs. Null when there were none, or when one of them is not known.',
      ),
  });

const dreps = z.object({
  period,
  votingPower: perEpoch(
    {
      toDRepsLovelace: lovelace
        .nullable()
        .describe('Of active DReps, in lovelace.'),
      alwaysAbstainLovelace: lovelace.nullable(),
      alwaysNoConfidenceLovelace: lovelace.nullable(),
      totalLovelace: lovelace.nullable(),
    },
    'Voting power by where it is delegated.',
  ),
  registeredPower: perEpoch(
    { lovelace: lovelace.nullable() },
    'Voting power of all registered DReps, active or not.',
  ),
  registeredDReps: perEpoch({ dreps: count.nullable() }, 'Registered DReps.'),
  activeDReps: perEpoch({ dreps: count.nullable() }, 'Active DReps.'),
  concentration: perEpoch(
    {
      top10Percent: percent.nullable(),
      top25Percent: percent.nullable(),
      top50Percent: percent.nullable(),
      top100Percent: percent.nullable(),
    },
    'Part of the active voting power held by the largest DReps.',
  ),
  turnout: turnout('Part of the active voting power that voted.'),
  registeredTurnout: turnout(
    'Part of the voting power of all registered DReps that voted.',
  ),
});

const body = z.enum(['drep', 'spo', 'committee']);
const actionType = governanceActionTypeSchema
  .nullable()
  .describe('Null for a type 1694.io does not know yet.');
const shares = {
  yesPercent: percent.nullable(),
  noPercent: percent.nullable(),
  abstainPercent: percent.nullable(),
  turnoutPercent: percent
    .nullable()
    .describe('Part of the voting power, or of the seats, that voted.'),
};

const votingBodies = z.object({
  period,
  closedActions: count
    .nullable()
    .describe('Actions on which voting ended in the period.'),
  byType: series(
    z.object({
      type: actionType,
      body,
      actions: count.describe('Closed actions that count for this average.'),
      ...shares,
    }),
    'Average votes of each body on each type of action. A percentage is null when no such action closed, or when one of them has none.',
  ),
  actions: series(
    z.object({
      actionId: z.string().describe('CIP-129 governance action ID.'),
      type: actionType,
      closedEpoch: epoch.describe('Epoch in which voting was over.'),
      body,
      ...shares,
      thresholdPercent: percent
        .nullable()
        .describe(
          'Yes votes needed. Null when there is no threshold, or when `reasons` says that it is not known.',
        ),
      reasons: z
        .array(z.string())
        .describe('Why percentages are null, such as `no_votes_cast`.'),
    }),
    'How each body voted on each closed action.',
  ),
  committee: perEpoch(
    {
      seats: count.nullable().describe('Members with a seat.'),
      minimumSeats: count
        .nullable()
        .describe('Seats needed for the committee to decide.'),
      thresholdPercent: percent.nullable().describe('Yes votes needed.'),
    },
    'The constitutional committee.',
  ),
});

const typed = governanceActionTypeSchema;
const epochs = z.number().min(0).nullable();

const governanceActions = z.object({
  period,
  actions: z.object({
    ...coverage,
    figures: z
      .object({
        submitted: count,
        enacted: count,
        closed: count.describe('Actions on which voting ended in the period.'),
        inVotingNow: count,
        medianEpochsToEnactment: epochs.describe(
          'From submission. Null when none was enacted.',
        ),
        byType: z.array(
          z.object({
            type: typed,
            submitted: count,
            enacted: count,
            expired: count.describe(
              'Closed without approval. Also counts an action whose voting is over while the chain has not recorded its outcome, which other routes call `pending`.',
            ),
            dropped: count,
            live: count.describe('In voting, or ratified and not enacted yet.'),
            medianEpochsToEnactment: epochs.describe(
              'Of actions of this type enacted in the period, whenever they were submitted. Null when there are none.',
            ),
          }),
        ),
      })
      .nullable()
      .describe(
        'Null when they cannot be counted: see `reasons`. `byType` follows the actions submitted in the period and says what became of them.',
      ),
  }),
  perEpoch: perEpoch(
    {
      submitted: count.nullable(),
      inVoting: count.nullable().describe('Open for votes in the epoch.'),
    },
    'Governance actions over time.',
  ),
  deposits: perEpoch(
    { lovelace: lovelace.nullable() },
    'Deposits held for governance actions.',
  ),
});

const examplePeriod = { from: 566, to: 567 };
const known = {
  state: 'complete' as const,
  reasons: [],
  latestEpoch: 567,
  updatedAt: exampleFreshness.updatedAt,
};
const notSettled = {
  state: 'partial' as const,
  reasons: ['latest_epoch_not_settled'],
  latestEpoch: 566,
  updatedAt: '2025-06-22T21:52:45.000Z',
};
const actionId =
  'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez';
const noChange = { delegators: null, lovelace: null };
const exampleInput = { params: {}, query: examplePeriod };

export const getDelegationAnalytics = defineRoute({
  path: '/v1/analytics/delegation',
  operationId: 'getDelegationAnalytics',
  tag: TAG,
  summary: 'Delegation over time',
  description: `How many accounts delegate their vote, and how much ada. ${SHARED_TEXT}`,
  params: noInput,
  query: periodQuery,
  output: recordAnswer(delegation),
  cacheSeconds: 60,
  example: {
    ...exampleInput,
    answer: {
      data: {
        period: examplePeriod,
        delegators: {
          ...notSettled,
          points: [
            { epoch: 566, delegators: 83908 },
            { epoch: 567, delegators: null },
          ],
        },
        delegated: {
          ...notSettled,
          points: [
            {
              epoch: 566,
              toDRepsLovelace: '5597204018276121',
              toAutomaticOptionsLovelace: '10604245186418659',
              notDelegatedLovelace: '5251779522422360',
              totalLovelace: '21453228727117140',
            },
            {
              epoch: 567,
              toDRepsLovelace: null,
              toAutomaticOptionsLovelace: null,
              notDelegatedLovelace: null,
              totalLovelace: null,
            },
          ],
        },
        changes: {
          ...notSettled,
          points: [
            {
              epoch: 566,
              first: { delegators: 673, lovelace: '14202856481653' },
              changed: { delegators: 81, lovelace: '22933415004869' },
              removed: { delegators: 286, lovelace: '28451592334690' },
            },
            {
              epoch: 567,
              first: noChange,
              changed: noChange,
              removed: noChange,
            },
          ],
        },
        sizes: {
          ...notSettled,
          points: [
            {
              epoch: 566,
              bands: [
                {
                  fromLovelace: '1000000000000',
                  belowLovelace: null,
                  delegators: 915,
                  lovelace: '3429370187228140',
                  delegatorsPercent: 1.1,
                  lovelacePercent: 61.3,
                },
              ],
            },
            { epoch: 567, bands: null },
          ],
        },
      },
      freshness: exampleFreshness,
    },
  },
});

const exampleTurnout = {
  ...known,
  points: [{ actionId, closedEpoch: 566, percent: 78.1 }],
  average: [{ epoch: 567, percent: 76.4, actions: 3 }],
};

export const getDRepAnalytics = defineRoute({
  path: '/v1/analytics/dreps',
  operationId: 'getDRepAnalytics',
  tag: TAG,
  summary: 'DReps over time',
  description: `How many DReps there are, their voting power and how much of it votes. ${SHARED_TEXT}`,
  params: noInput,
  query: periodQuery,
  output: recordAnswer(dreps),
  cacheSeconds: 60,
  example: {
    params: {},
    query: { from: 567, to: 567 },
    answer: {
      data: {
        period: { from: 567, to: 567 },
        votingPower: {
          ...known,
          points: [
            {
              epoch: 567,
              toDRepsLovelace: '4090105710884432',
              alwaysAbstainLovelace: '10611288904799404',
              alwaysNoConfidenceLovelace: '119890910764687',
              totalLovelace: '14821285526448523',
            },
          ],
        },
        registeredPower: {
          ...known,
          points: [{ epoch: 567, lovelace: '4892455066788962' }],
        },
        registeredDReps: { ...known, points: [{ epoch: 567, dreps: 1045 }] },
        activeDReps: { ...known, points: [{ epoch: 567, dreps: 243 }] },
        concentration: {
          ...known,
          points: [
            {
              epoch: 567,
              top10Percent: 53.2,
              top25Percent: 78.4,
              top50Percent: 92.7,
              top100Percent: 98.3,
            },
          ],
        },
        turnout: exampleTurnout,
        registeredTurnout: exampleTurnout,
      },
      freshness: exampleFreshness,
    },
  },
});

const exampleShares = {
  yesPercent: 88.2,
  noPercent: 4.1,
  abstainPercent: 7.7,
  turnoutPercent: 78.1,
};

export const getVotingBodyAnalytics = defineRoute({
  path: '/v1/analytics/voting-bodies',
  operationId: 'getVotingBodyAnalytics',
  tag: TAG,
  summary: 'How each voting body votes',
  description: `How DReps, stake pool operators and the constitutional committee voted on the actions that closed in the period. ${SHARED_TEXT}`,
  params: noInput,
  query: periodQuery,
  output: recordAnswer(votingBodies),
  cacheSeconds: 60,
  example: {
    params: {},
    query: { from: 567, to: 567 },
    answer: {
      data: {
        period: { from: 567, to: 567 },
        closedActions: 1,
        byType: {
          ...known,
          points: [
            {
              type: 'treasury-withdrawal',
              body: 'drep',
              actions: 1,
              ...exampleShares,
            },
          ],
        },
        actions: {
          ...known,
          points: [
            {
              actionId,
              type: 'treasury-withdrawal',
              closedEpoch: 567,
              body: 'drep',
              ...exampleShares,
              thresholdPercent: 67,
              reasons: [],
            },
          ],
        },
        committee: {
          ...known,
          points: [
            { epoch: 567, seats: 7, minimumSeats: 5, thresholdPercent: 66.7 },
          ],
        },
      },
      freshness: exampleFreshness,
    },
  },
});

export const getGovernanceActionAnalytics = defineRoute({
  path: '/v1/analytics/governance-actions',
  operationId: 'getGovernanceActionAnalytics',
  tag: TAG,
  summary: 'Governance actions over time',
  description: `How many actions were submitted, what became of them and how long that took. ${SHARED_TEXT}`,
  params: noInput,
  query: periodQuery,
  output: recordAnswer(governanceActions),
  cacheSeconds: 60,
  example: {
    ...exampleInput,
    answer: {
      data: {
        period: examplePeriod,
        actions: {
          ...known,
          figures: {
            submitted: 3,
            enacted: 1,
            closed: 2,
            inVotingNow: 5,
            medianEpochsToEnactment: 8,
            byType: [
              {
                type: 'treasury-withdrawal',
                submitted: 3,
                enacted: 1,
                expired: 0,
                dropped: 0,
                live: 2,
                medianEpochsToEnactment: 8,
              },
            ],
          },
        },
        perEpoch: {
          ...known,
          points: [
            { epoch: 566, submitted: 2, inVoting: 6 },
            { epoch: 567, submitted: 1, inVoting: 5 },
          ],
        },
        deposits: {
          state: 'partial',
          reasons: ['deposit_history_gap'],
          latestEpoch: 567,
          updatedAt: exampleFreshness.updatedAt,
          points: [
            { epoch: 566, lovelace: null },
            { epoch: 567, lovelace: '500000000000' },
          ],
        },
      },
      freshness: exampleFreshness,
    },
  },
});
