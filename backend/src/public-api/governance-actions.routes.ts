import { z } from 'zod';
import {
  governanceActionStatusSchema,
  governanceActionsQuerySchema,
  governanceActionTypeSchema,
} from '../governance-actions/governance-actions.schemas';
import {
  count,
  defineRoute,
  epoch,
  epochPoint,
  exampleFreshness,
  lovelace,
  noInput,
  pageAnswer,
  pageQuery,
  rationale,
  recordAnswer,
  searchQuery,
} from './contract';

const TAG = 'Governance actions';

/** What the list and the single record both say. */
const summary = {
  id: z.string().describe('CIP-129 governance action ID.'),
  txHash: z.string().describe('Transaction that submitted the action.'),
  certIndex: count.describe('Position of the action in that transaction.'),
  type: governanceActionTypeSchema
    .nullable()
    .describe('Null for a type 1694.io does not know yet.'),
  title: z
    .string()
    .nullable()
    .describe(
      "Written by the action's author. Null when there is no document that matches the chain.",
    ),
  submitted: epochPoint,
  withdrawalLovelace: lovelace
    .nullable()
    .describe(
      'Total asked from the treasury, in lovelace. Null when the action is not a treasury withdrawal.',
    ),
};

export const bodyVotes = z
  .object({
    body: z
      .enum(['drep', 'spo', 'committee'])
      .describe(
        'DReps, stake pool operators or the constitutional committee. Only bodies that vote on this type of action are listed.',
      ),
    yes: count,
    no: count,
    abstain: count,
    didNotVote: count.nullable().describe('Null when it is not known.'),
    yesLovelace: lovelace
      .nullable()
      .describe(
        'Voting stake behind Yes, in lovelace. Null for the committee, or when it is not known.',
      ),
    noLovelace: lovelace.nullable().describe('As `yesLovelace`, for No.'),
    abstainLovelace: lovelace
      .nullable()
      .describe('As `yesLovelace`, for Abstain.'),
    didNotVoteLovelace: lovelace
      .nullable()
      .describe('As `yesLovelace`, for stake that did not vote.'),
    yesPercent: z
      .number()
      .nullable()
      .describe(
        'Yes as the chain counts it, from 0 to 100: a share of voting stake or of committee seats, not of the votes cast. Null when it is not known.',
      ),
    thresholdPercent: z
      .number()
      .nullable()
      .describe(
        'The `yesPercent` this body needs to approve the action, from 0 to 100. Null when there is none, or it is not known.',
      ),
  })
  .meta({ id: 'BodyVotes' });

const listItem = z
  .object({
    ...summary,
    status: governanceActionStatusSchema.describe(
      '`pending`: voting closed and the chain has not recorded the outcome. `dropped`: removed without being enacted, which includes most expired actions. The single record says `expired` for those.',
    ),
    statusSince: epochPoint.describe(
      'When it got this status. For `voting` and `pending`: the last epoch it can be voted on, and when that epoch ends.',
    ),
  })
  .meta({ id: 'GovernanceActionSummary' });

const record = z
  .object({
    ...summary,
    status: governanceActionStatusSchema.describe(
      '`pending`: voting closed and the chain has not recorded the outcome. `expired`: closed without approval, also after the chain removed it. The list says `dropped` for those.',
    ),
    lastVotingEpoch: epochPoint
      .nullable()
      .describe(
        'Last epoch it can be voted on, and when that epoch ends. Voting stops earlier if the action is ratified.',
      ),
    ratified: epochPoint.nullable().describe('Null unless it was ratified.'),
    enacted: epochPoint.nullable().describe('Null unless it was enacted.'),
    expired: epochPoint.nullable().describe('Null unless it expired.'),
    dropped: epochPoint
      .nullable()
      .describe(
        'When the chain removed it without enacting it. An expired action has this too, once it is removed.',
      ),
    depositLovelace: lovelace.nullable(),
    votes: z.object({
      state: z
        .enum(['open', 'final', 'unknown'])
        .describe('`final`: the numbers will not change.'),
      epoch: epoch.nullable().describe('Epoch the stake was counted at.'),
      bootstrapPhase: z
        .boolean()
        .nullable()
        .describe(
          'True for an early action, decided before DRep votes counted.',
        ),
      bodies: z.array(bodyVotes),
    }),
    document: z
      .object({
        url: z.string().nullable(),
        hash: z.string().nullable(),
        state: z
          .enum(['verified', 'mismatch', 'unavailable', 'none'])
          .describe(
            '`verified`: the text matches the hash on chain. `mismatch`: it does not, so the texts are null. `unavailable`: it could not be read. `none`: the action has no document.',
          ),
        abstract: z.string().nullable(),
        motivation: z.string().nullable(),
        rationale: z.string().nullable(),
      })
      .describe(
        "The author's own words, often in Markdown. Anyone can submit an action, so treat this text as untrusted.",
      ),
  })
  .meta({ id: 'GovernanceAction' });

const actionParams = z.object({
  id: z
    .string()
    .regex(/^(gov_action1[a-z0-9]{59,61}|[0-9a-fA-F]{64}(#[0-9]{1,5})?)$/)
    .describe(
      'CIP-129 ID (`gov_action1…`), or the transaction hash followed by `%23` and the index. The index is 0 when it is left out.',
    ),
});

const { sort, status, type } = governanceActionsQuerySchema.shape;

const example = {
  id: 'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
  txHash: '0'.repeat(64),
  certIndex: 0,
  type: 'treasury-withdrawal' as const,
  title: 'Fund open source tooling',
  submitted: { epoch: 560, date: '2025-05-20T14:03:11.000Z' },
  withdrawalLovelace: '250000000000',
};
const enacted = { epoch: 567, date: '2025-06-22T21:44:51.000Z' };

export const listGovernanceActions = defineRoute({
  path: '/v1/governance-actions',
  operationId: 'listGovernanceActions',
  tag: TAG,
  summary: 'List governance actions',
  description:
    'Every governance action on the network, one page at a time, with filters and a text search.',
  params: noInput,
  query: z.object({
    ...pageQuery,
    status: status.describe('Only actions with this status.'),
    type: type.describe('Only actions of this type.'),
    q: searchQuery.describe(
      'Words to find, with at least two letters or numbers, or a governance action ID.',
    ),
    sort: sort.describe(
      '`ending`: voting closes soonest. `withdrawal`: largest treasury withdrawal.',
    ),
  }),
  output: pageAnswer(listItem),
  cacheSeconds: 60,
  example: {
    params: {},
    query: { status: 'enacted', type: 'treasury-withdrawal' },
    answer: {
      data: [{ ...example, status: 'enacted', statusSince: enacted }],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness: exampleFreshness,
    },
  },
});

export const getGovernanceAction = defineRoute({
  path: '/v1/governance-actions/{id}',
  operationId: 'getGovernanceAction',
  tag: TAG,
  summary: 'Get one governance action',
  description:
    'One governance action: the epochs of its life, the votes of each body against its threshold, and the text its author wrote.',
  params: actionParams,
  query: noInput,
  output: recordAnswer(record),
  cacheSeconds: 60,
  final: {
    cacheSeconds: 60 * 60,
    description: 'the action is enacted, expired or dropped',
    // Another document, or none yet, can still turn into the right one.
    when: ({ data, freshness }) =>
      ['enacted', 'expired', 'dropped'].includes(data.status) &&
      data.votes.state === 'final' &&
      ['verified', 'none'].includes(data.document.state) &&
      freshness.stale === false,
  },
  example: {
    params: { id: example.id },
    query: {},
    answer: {
      data: {
        ...example,
        status: 'enacted',
        lastVotingEpoch: { epoch: 566, date: '2025-06-22T21:44:51.000Z' },
        ratified: { epoch: 566, date: '2025-06-17T21:44:51.000Z' },
        enacted,
        expired: null,
        dropped: null,
        depositLovelace: '100000000000',
        votes: {
          state: 'final',
          epoch: 565,
          bootstrapPhase: false,
          bodies: [
            {
              body: 'drep',
              yes: 212,
              no: 31,
              abstain: 14,
              didNotVote: 640,
              yesLovelace: '3100000000000000',
              noLovelace: '420000000000000',
              abstainLovelace: '150000000000000',
              didNotVoteLovelace: '900000000000000',
              yesPercent: 70.1,
              thresholdPercent: 67,
            },
            {
              body: 'committee',
              yes: 6,
              no: 0,
              abstain: 0,
              didNotVote: 1,
              yesLovelace: null,
              noLovelace: null,
              abstainLovelace: null,
              didNotVoteLovelace: null,
              yesPercent: 85.7,
              thresholdPercent: 66.7,
            },
          ],
        },
        document: {
          url: 'https://example.org/action.jsonld',
          hash: 'a'.repeat(64),
          state: 'verified',
          abstract: 'Pays for two years of maintenance.',
          motivation: 'Many projects depend on these tools.',
          rationale: 'The cost is shared by everyone who benefits.',
        },
      },
      freshness: exampleFreshness,
    },
  },
});

const actionVote = z
  .object({
    voterId: z
      .string()
      .describe(
        'DRep ID, pool ID, or the cold credential of a committee member.',
      ),
    name: z
      .string()
      .nullable()
      .describe(
        'Written by the voter, so treat it as untrusted. Only a name that matches the chain is given here. `/v1/dreps/{id}` also gives an unverified DRep name and marks it.',
      ),
    ticker: z.string().nullable().describe('Only for stake pools.'),
    vote: z
      .enum(['yes', 'no', 'abstain', 'did-not-vote'])
      .describe(
        'The latest vote. `did-not-vote` is only listed for committee members with a seat.',
      ),
    votingPowerLovelace: lovelace
      .nullable()
      .describe(
        'Voting power behind the vote, in lovelace. Null for the committee, or when it is not known.',
      ),
    voted: epochPoint.nullable().describe('Null when there is no vote.'),
    txHash: z.string().nullable().describe('Transaction with the vote.'),
    rationale,
    replaced: z
      .object({ vote: z.enum(['yes', 'no', 'abstain']), epoch })
      .nullable()
      .describe('The vote this one replaced. Null when there is none.'),
  })
  .meta({ id: 'ActionVote' });

export const listGovernanceActionVotes = defineRoute({
  path: '/v1/governance-actions/{id}/votes',
  operationId: 'listGovernanceActionVotes',
  tag: TAG,
  summary: 'List the votes on a governance action',
  description:
    'Who voted on one action and how, one voting body at a time. Each voter is listed once, with its latest vote. The list is empty for a body that does not vote on this type of action. While voting is open, a new vote can move the others to another page.',
  params: actionParams,
  query: z.object({
    ...pageQuery,
    body: z.enum(['drep', 'spo', 'committee']).default('drep'),
    vote: z
      .enum(['yes', 'no', 'abstain'])
      .optional()
      .describe('Only this vote.'),
    sort: z
      .enum(['power', 'newest', 'oldest'])
      .default('power')
      .describe('`power`: most voting power first.'),
  }),
  output: pageAnswer(actionVote),
  cacheSeconds: 60,
  example: {
    params: { id: example.id },
    query: { body: 'drep' },
    answer: {
      data: [
        {
          voterId: 'drep1ygqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq7vlc9n',
          name: 'Example DRep',
          ticker: null,
          vote: 'yes',
          votingPowerLovelace: '491291699506095',
          voted: { epoch: 564, date: '2025-06-08T14:11:56.000Z' },
          txHash: '1'.repeat(64),
          rationale: {
            url: 'https://example.org/vote.jsonld',
            hash: 'b'.repeat(64),
          },
          replaced: { vote: 'abstain', epoch: 562 },
        },
      ],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness: exampleFreshness,
    },
  },
});
