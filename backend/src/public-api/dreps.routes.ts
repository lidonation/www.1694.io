import { z } from 'zod';
import {
  governanceActionStatusSchema,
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
  percent,
  rationale,
  recordAnswer,
  searchQuery,
} from './contract';

const TAG = 'DReps';

const summary = {
  id: z.string().describe('CIP-129 DRep ID.'),
  credential: z.enum(['key', 'script']),
  name: z
    .string()
    .nullable()
    .describe(
      'Written by the DRep. Anyone can register with any name, so a name does not prove who it is. Null when there is none, or when it could not be read: see `profileState`.',
    ),
  nameVerified: z
    .boolean()
    .nullable()
    .describe(
      'True when the name is in the document the DRep registered on chain. False when that document has changed since: whoever controls its address can then write any name. Null without a name.',
    ),
  profileState: z
    .enum(['verified', 'unverified', 'unavailable', 'none'])
    .describe(
      '`verified`: the document matches the hash on chain. `unverified`: it does not match or is malformed, so at most its name is given. `unavailable`: it could not be read. `none`: the DRep registered no document.',
    ),
  status: z
    .enum(['active', 'inactive', 'retired'])
    .describe(
      '`inactive`: registered, but without recent activity, so its voting power does not count.',
    ),
  votingPowerLovelace: lovelace.describe(
    'Voting power in lovelace, as counted at the newest epoch boundary the source has.',
  ),
  delegators: count.describe('Accounts that delegate their vote to it.'),
  actionsVotedOn: count.describe('Governance actions it has voted on.'),
};

const listItem = z.object(summary).meta({ id: 'DRepSummary' });

const text = z.string().nullable();

const reason = z
  .string()
  .nullable()
  .describe(
    'Why the figures are null, or null when they are given. `no_closed_actions`: voting has not ended on any action since it registered. `registration_unavailable`: its registration is not in the source. `history_unverified`: the source may lack some of its votes. Codes can be added.',
  );

const record = z
  .object({
    ...summary,
    profile: z
      .object({
        documentUrl: text,
        documentHash: text.describe('The hash on chain.'),
        objectives: text,
        motivations: text,
        qualifications: text,
        imageUrl: text.describe(
          'The address the DRep gave (`https`, `http` or `ipfs`). 1694.io has not checked the picture.',
        ),
      })
      .describe(
        "The DRep's own words, often in Markdown. Anyone can register as a DRep, so treat them as untrusted. All null unless `profileState` is `verified`, except the address and the hash.",
      ),
    participation: z
      .object({
        voted: count.nullable(),
        actions: count.nullable(),
        percent: percent.nullable(),
        sinceEpoch: epoch.nullable().describe('Epoch it registered in.'),
        reason,
      })
      .describe(
        'How many actions it voted on, of those that closed while it was registered.',
      ),
    rationales: z
      .object({
        votes: count
          .nullable()
          .describe('Votes cast, counting each changed vote again.'),
        withRationale: count
          .nullable()
          .describe('Votes with a rationale that matches its hash on chain.'),
        percent: percent.nullable().describe('Null when it has not voted.'),
        throughEpoch: epoch.nullable().describe('Last epoch counted.'),
        reason,
      })
      .describe('How often it explains its votes.'),
  })
  .meta({ id: 'DRep' });

const drepParams = z.object({
  id: z
    .string()
    .regex(/^drep(_script)?1[02-9ac-hj-np-z]{51,53}$/)
    .describe('DRep ID, as CIP-129 or CIP-105 (`drep1…`, `drep_script1…`).'),
});

const vote = z
  .object({
    actionId: z.string().describe('CIP-129 governance action ID.'),
    title: z
      .string()
      .nullable()
      .describe(
        "Written by the action's author. Null when there is no document that matches the chain.",
      ),
    type: governanceActionTypeSchema
      .nullable()
      .describe('Null for a type 1694.io does not know yet.'),
    actionStatus: governanceActionStatusSchema.describe(
      'Status of the action, as in the list of governance actions.',
    ),
    vote: z
      .enum(['yes', 'no', 'abstain', 'did-not-vote'])
      .describe('The latest vote.'),
    voted: epochPoint.nullable().describe('Null when there is no vote.'),
    txHash: z.string().nullable().describe('Transaction with the vote.'),
    rationale,
  })
  .meta({ id: 'DRepVote' });

const example = {
  id: 'drep1ygqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq7vlc9n',
  credential: 'key' as const,
  name: 'Example DRep',
  nameVerified: true,
  profileState: 'verified' as const,
  status: 'active' as const,
  votingPowerLovelace: '494077319387391',
  delegators: 2204,
  actionsVotedOn: 165,
};

export const listDReps = defineRoute({
  path: '/v1/dreps',
  operationId: 'listDReps',
  tag: TAG,
  summary: 'List and search DReps',
  description:
    'Registered DReps, most voting power first and then by ID. Retired DReps are left out here and can still be read by ID. The order changes at an epoch boundary, and when DReps register or retire.',
  params: noInput,
  query: z.object({
    ...pageQuery,
    status: z.enum(['active', 'inactive']).optional(),
    q: searchQuery.describe(
      'Part of a name, or a DRep ID. At least two letters or numbers. Unverified names are not searched.',
    ),
  }),
  output: pageAnswer(listItem),
  cacheSeconds: 60,
  example: {
    params: {},
    query: { status: 'active' },
    answer: {
      data: [example],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness: exampleFreshness,
    },
  },
});

export const getDRep = defineRoute({
  path: '/v1/dreps/{id}',
  operationId: 'getDRep',
  tag: TAG,
  summary: 'Get one DRep',
  description:
    'One DRep: its voting power, how often it votes and explains its votes, and the profile it wrote. The automatic options (`drep_always_abstain` and `drep_always_no_confidence`) are not DReps.',
  params: drepParams,
  query: noInput,
  output: recordAnswer(record),
  cacheSeconds: 60,
  example: {
    params: { id: example.id },
    query: {},
    answer: {
      data: {
        ...example,
        profile: {
          documentUrl: 'https://example.org/drep.jsonld',
          documentHash: 'a'.repeat(64),
          objectives: 'Careful use of the treasury.',
          motivations: 'I want more people to take part.',
          qualifications: 'Ten years in open source.',
          imageUrl: 'https://example.org/drep.png',
        },
        participation: {
          voted: 107,
          actions: 145,
          percent: 73.8,
          sinceEpoch: 512,
          reason: null,
        },
        rationales: {
          votes: 113,
          withRationale: 90,
          percent: 79.6,
          throughEpoch: 566,
          reason: null,
        },
      },
      freshness: exampleFreshness,
    },
  },
});

export const listDRepVotes = defineRoute({
  path: '/v1/dreps/{id}/votes',
  operationId: 'listDRepVotes',
  tag: TAG,
  summary: "List a DRep's votes",
  description:
    'How one DRep voted, newest action first, with one row for each governance action. Actions it could have voted on and did not are listed too.',
  params: drepParams,
  query: z.object({
    ...pageQuery,
    vote: z.enum(['yes', 'no', 'abstain', 'did-not-vote']).optional(),
    type: governanceActionTypeSchema
      .optional()
      .describe('Only actions of this type.'),
    actionStatus: governanceActionStatusSchema
      .optional()
      .describe('Only actions with this status.'),
  }),
  output: pageAnswer(vote).extend({
    totals: z
      .object({
        yes: count.nullable(),
        no: count.nullable(),
        abstain: count.nullable(),
        didNotVote: count.nullable(),
        reason,
      })
      .describe(
        'Of the actions that closed while it was registered. Filters do not change them.',
      ),
  }),
  cacheSeconds: 60,
  example: {
    params: { id: example.id },
    query: { vote: 'yes' },
    answer: {
      data: [
        {
          actionId:
            'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
          title: 'Fund open source tooling',
          type: 'treasury-withdrawal',
          actionStatus: 'enacted',
          vote: 'yes',
          voted: { epoch: 564, date: '2025-06-08T14:11:56.000Z' },
          txHash: '1'.repeat(64),
          rationale: {
            url: 'https://example.org/vote.jsonld',
            hash: 'b'.repeat(64),
          },
        },
      ],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness: exampleFreshness,
      totals: { yes: 73, no: 15, abstain: 19, didNotVote: 38, reason: null },
    },
  },
});
