import { z } from 'zod';
import {
  count,
  defineRoute,
  figure,
  lovelace,
  noInput,
  pageAnswer,
  pageQuery,
  recordAnswer,
  sourceFreshness,
  typedText,
  utcDate,
} from './contract';

const TAG = 'Budget proposals';

export const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const fundingGroupLink = z
  .object({ slug: z.string(), name: z.string() })
  .meta({ id: 'FundingGroupLink' });

const poll = {
  voters: z
    .enum(['dreps', 'members'])
    .describe('Who voted: DReps, or the members of the group.'),
  state: z
    .enum(['live', 'final', 'certified'])
    .describe(
      '`final`: voting is over. `certified`: the organiser also certified the result.',
    ),
  responses: count.describe('How many voted, abstentions included.'),
  yesPercent: z
    .number()
    .min(0)
    .max(100)
    .nullable()
    .describe(
      'Yes as a share of Yes and No, from 0 to 100: by voting power for DReps, by votes for members. Null when nobody chose either.',
    ),
};

const summary = {
  id: z.string(),
  kind: z
    .string()
    .describe(
      '`proposal`: asked for money. `award`: was paid by the group. `grant`: awarded by a committee. `programme`: run by the group itself. More can be added.',
    ),
  title: z.string(),
  proposer: z
    .string()
    .nullable()
    .describe('Name of who asked or was paid, as the source gives it.'),
  entity: z
    .object({ slug: z.string(), name: z.string(), url: z.string() })
    .meta({ id: 'EntityLink' })
    .nullable()
    .describe(
      'The entity on 1694.io behind it. Null when none is linked, or more than one. Among the proposals of one entity: that entity.',
    ),
  group: fundingGroupLink,
  cycle: z.object({ slug: z.string(), label: z.string() }).meta({
    id: 'FundingCycleLink',
  }),
  status: z
    .object({
      key: z.string(),
      label: z.string().describe('In English.'),
    })
    .describe('The last step of its cycle that it reached, or `withdrawn`.'),
  requested: figure
    .nullable()
    .describe('What it asked for. Null when that is not published.'),
  awarded: figure
    .nullable()
    .describe(
      'What it was awarded. Null when nothing was, or the amount is not published.',
    ),
  paid: figure
    .nullable()
    .describe(
      'What was paid out so far. Null when it is not published, and for a treasury withdrawal: its payments are not in this API yet. Also null for a MIR withdrawal, made before governance: its amounts are not in this API yet.',
    ),
  governanceActionId: z
    .string()
    .nullable()
    .describe('CIP-129 ID of the governance action that carries it on chain.'),
  url: z.string().describe('Its page on 1694.io.'),
};

export const proposalSummary = z
  .object({
    ...summary,
    poll: z
      .object(poll)
      .meta({ id: 'PollSummary' })
      .nullable()
      .describe(
        'The off-chain poll on it. Null when there was none, or no result is published.',
      ),
  })
  .meta({ id: 'BudgetProposalSummary' });
export type ProposalSummary = z.input<typeof proposalSummary>;

const record = z
  .object({
    ...summary,
    summary: z
      .string()
      .nullable()
      .describe("The proposer's or the group's own words, often in Markdown."),
    rationale: z.string().nullable().describe('As `summary`.'),
    poll: z
      .object({
        ...poll,
        certifiedAt: utcDate.nullable(),
        options: z
          .array(
            z.object({
              option: z.enum(['yes', 'no', 'abstain']),
              responses: count,
              votingPowerLovelace: lovelace
                .nullable()
                .describe(
                  'DRep voting power behind it, in lovelace. Null for a vote by members.',
                ),
            }),
          )
          .describe('Empty when only the share of Yes is published.'),
        threshold: z
          .object({
            percent: z.number().min(0).max(100),
            comparison: z
              .enum(['gt', 'gte'])
              .describe('`gt`: more than `percent`. `gte`: at least that.'),
            met: z.boolean().nullable().describe('Null when it is not known.'),
          })
          .nullable()
          .describe('The `yesPercent` it needed. Null when none is published.'),
      })
      .meta({ id: 'Poll' })
      .nullable()
      .describe(
        'The off-chain poll on it, without the voters. Null when there was none, or no result is published.',
      ),
  })
  .meta({ id: 'BudgetProposal' });

const source = {
  name: 'Intersect proposal module',
  url: 'https://example.org/proposals/1',
  readAt: '2026-06-19',
};
const example = {
  id: '69fd1b97e1ab5d003a0cab6f',
  kind: 'proposal',
  title: 'Maintain open source tooling',
  proposer: 'Example Labs',
  entity: {
    slug: 'example-labs',
    name: 'Example Labs',
    url: 'https://www.1694.io/cardano-treasury-funded-entities/example-labs',
  },
  group: { slug: 'intersect', name: 'Intersect' },
  cycle: { slug: 'cardano-budget-2026', label: 'Cardano Budget 2026' },
  status: { key: 'phase-3', label: 'Phase 3: Selection & Voting' },
  requested: { amount: '3006828', unit: 'ADA', source },
  awarded: null,
  paid: null,
  governanceActionId: null,
  url: 'https://www.1694.io/cardano-governance-proposals/69fd1b97e1ab5d003a0cab6f',
};
const examplePoll = {
  voters: 'dreps' as const,
  state: 'certified' as const,
  responses: 97,
  yesPercent: 22.5,
};
export const exampleProposal: ProposalSummary = {
  ...example,
  poll: examplePoll,
};
const freshness = sourceFreshness('2026-06-19T15:47:55.000Z');

export const listBudgetProposals = defineRoute({
  path: '/v1/budget-proposals',
  operationId: 'listBudgetProposals',
  tag: TAG,
  summary: 'List the proposals of a funding cycle',
  description:
    'Every proposal, award and grant in one cycle of a funding group, the last updated first. `/v1/funding-groups` lists the groups and their cycles.',
  params: noInput,
  query: z.object({
    group: slug.describe('Funding group, such as `intersect`.'),
    cycle: slug.describe('Cycle of that group, such as `cardano-budget-2026`.'),
    ...pageQuery,
    q: typedText
      .default('')
      .describe('Words to find in the title or the name of the proposer.'),
  }),
  output: pageAnswer(proposalSummary),
  cacheSeconds: 300,
  hidesContacts: true,
  example: {
    params: {},
    query: { group: 'intersect', cycle: 'cardano-budget-2026' },
    answer: {
      data: [exampleProposal],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness,
    },
  },
});

export const getBudgetProposal = defineRoute({
  path: '/v1/budget-proposals/{id}',
  operationId: 'getBudgetProposal',
  tag: TAG,
  summary: 'Get one budget proposal',
  description:
    'One proposal, award or grant: what it asked for and was awarded, its text, and the result of its poll. Voters, comments and reactions are not included.',
  params: z.object({
    id: typedText.min(1).describe('ID from the list. Write `#` as `%23`.'),
  }),
  query: noInput,
  output: recordAnswer(record),
  cacheSeconds: 300,
  hidesContacts: true,
  example: {
    params: { id: example.id },
    query: {},
    answer: {
      data: {
        ...example,
        summary: 'Pays for two years of maintenance.',
        rationale: 'Many projects depend on these tools.',
        poll: {
          ...examplePoll,
          certifiedAt: '2026-06-19T15:47:55.674Z',
          options: [
            {
              option: 'yes',
              responses: 34,
              votingPowerLovelace: '844525852293306',
            },
            {
              option: 'no',
              responses: 40,
              votingPowerLovelace: '2908361638335810',
            },
            {
              option: 'abstain',
              responses: 23,
              votingPowerLovelace: '1110650035033554',
            },
          ],
          threshold: { percent: 67, comparison: 'gte', met: false },
        },
      },
      freshness,
    },
  },
});
