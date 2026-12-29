import { z } from 'zod';
import { slug } from './budget-proposals.routes';
import {
  count,
  defineRoute,
  noInput,
  pageAnswer,
  pageQuery,
  recordAnswer,
  source,
  sourceFreshness,
} from './contract';

const TAG = 'Funding groups';

const cycle = {
  slug: z.string(),
  label: z.string(),
  round: z
    .string()
    .describe(
      '`vote`: the group or the DReps vote on proposals. `grant`: a committee decides. More can be added.',
    ),
  state: z.enum(['not-started', 'open', 'closed', 'ongoing']),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  proposals: count.describe(
    'Proposals, awards and grants in the list 1694.io read last. `/v1/budget-proposals` can have newer ones.',
  ),
  url: z.string().describe('Its page on 1694.io.'),
};

const summary = {
  slug: z.string(),
  name: z.string(),
  kind: z.string().describe('In English, such as `Member-based organisation`.'),
  fundingModel: z
    .enum(['per-proposal', 'lump-sum', 'not-applicable'])
    .describe(
      '`per-proposal`: the treasury pays for each proposal. `lump-sum`: the treasury pays the group, which funds others. `not-applicable`: it runs no funding process.',
    ),
  description: z.string(),
  website: z.string(),
  entity: z
    .string()
    .nullable()
    .describe('Slug of the entity that runs it. Null when none is linked.'),
  url: z.string().describe('Its page on 1694.io.'),
};

const listItem = z
  .object({
    ...summary,
    cycles: z.array(z.object(cycle).meta({ id: 'FundingCycleSummary' })),
  })
  .meta({ id: 'FundingGroupSummary' });

const record = z
  .object({
    ...summary,
    process: z
      .object({
        title: z.string(),
        how: z.string().describe('How it decides, in English.'),
        passed: z.string().describe('What a proposal needs to pass.'),
      })
      .nullable()
      .describe('How it decides what to fund. Null when it funds nobody.'),
    cycles: z.array(
      z
        .object({
          ...cycle,
          dateMeaning: z.string().describe('What the two dates mark.'),
          steps: z
            .array(
              z.object({
                key: z.string(),
                label: z.string(),
                detail: z.string(),
              }),
            )
            .describe('In order. The status of a proposal is one of these.'),
          pollThreshold: z
            .object({
              percent: z.number().min(0).max(100),
              comparison: z.enum(['gt', 'gte']),
            })
            .nullable()
            .describe('Share of Yes a proposal needs in the poll, if any.'),
          governanceActionIds: z
            .array(z.string())
            .describe('CIP-129 IDs of the actions that belong to it.'),
          sources: z.array(source),
        })
        .meta({ id: 'FundingCycle' }),
    ),
    sources: z.array(source),
  })
  .meta({ id: 'FundingGroup' });

const exampleCycle = {
  slug: 'cardano-budget-2026',
  label: 'Cardano Budget 2026',
  round: 'vote',
  state: 'closed' as const,
  startDate: '2026-04-16',
  endDate: '2026-06-12',
  proposals: 112,
  url: 'https://www.1694.io/cardano-governance-proposals?group=intersect&cycle=cardano-budget-2026',
};
const example = {
  slug: 'intersect',
  name: 'Intersect',
  kind: 'Member-based organisation',
  fundingModel: 'per-proposal' as const,
  description: 'Runs the yearly Cardano budget process.',
  website: 'https://www.intersectmbo.org',
  entity: 'intersect',
  url: 'https://www.1694.io/cardano-mbos-groups/intersect',
};
const exampleSource = {
  name: 'Budget process',
  url: 'https://example.org/process',
  readAt: '2026-11-19',
};
const freshness = sourceFreshness('2026-11-19');

export const listFundingGroups = defineRoute({
  path: '/v1/funding-groups',
  operationId: 'listFundingGroups',
  tag: TAG,
  summary: 'List funding groups',
  description:
    'Groups that decide on public funding on Cardano, or received it for others, with their funding cycles.',
  params: noInput,
  query: z.object(pageQuery),
  output: pageAnswer(listItem),
  cacheSeconds: 300,
  hidesContacts: true,
  example: {
    params: {},
    query: {},
    answer: {
      data: [{ ...example, cycles: [exampleCycle] }],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness,
    },
  },
});

export const getFundingGroup = defineRoute({
  path: '/v1/funding-groups/{group}',
  operationId: 'getFundingGroup',
  tag: TAG,
  summary: 'Get one funding group',
  description:
    'One funding group: how it decides, and the steps, dates and governance actions of each of its cycles.',
  params: z.object({ group: slug.describe('Slug from the list.') }),
  query: noInput,
  output: recordAnswer(record),
  cacheSeconds: 300,
  hidesContacts: true,
  example: {
    params: { group: 'intersect' },
    query: {},
    answer: {
      data: {
        ...example,
        process: {
          title: 'DRep poll',
          how: 'DReps vote on each proposal off chain.',
          passed: 'At least 67% Yes by voting power.',
        },
        cycles: [
          {
            ...exampleCycle,
            dateMeaning: 'Submission opens, and the DRep poll closes.',
            steps: [
              {
                key: 'phase-3',
                label: 'Phase 3: Selection & Voting',
                detail: 'DReps vote on every proposal.',
              },
            ],
            pollThreshold: { percent: 67, comparison: 'gte' },
            governanceActionIds: [
              'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
            ],
            sources: [exampleSource],
          },
        ],
        sources: [exampleSource],
      },
      freshness,
    },
  },
});
