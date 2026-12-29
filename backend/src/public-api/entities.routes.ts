import { z } from 'zod';
import {
  exampleProposal,
  fundingGroupLink,
  proposalSummary,
  slug,
} from './budget-proposals.routes';
import {
  count,
  defineRoute,
  exampleFreshness,
  figure,
  money,
  noInput,
  pageAnswer,
  pageQuery,
  recordAnswer,
  sourceFreshness,
  typedText,
} from './contract';

const TAG = 'Entities';

const KINDS = [
  'organisation',
  'company',
  'open_source_project',
  'dao',
  'member_based_organisation',
  'community_group',
  'person',
] as const;

const summary = {
  slug: z.string().describe('Name of the entity in its address.'),
  name: z.string(),
  kind: z.string().describe('A value of the `kind` filter. More can be added.'),
  logo: z
    .object({
      lightUrl: z.string().describe('For a light background.'),
      darkUrl: z.string().describe('For a dark background.'),
      iconUrl: z.string().nullable().describe('Square version.'),
    })
    .meta({ id: 'Logo' })
    .nullable()
    .describe(
      'You may show it next to the name of the entity, unaltered. Null when none is published.',
    ),
  url: z.string().describe('Its page on 1694.io.'),
};

const entitySummary = z.object(summary).meta({ id: 'EntitySummary' });

const program = z
  .string()
  .describe(
    '`cardano-treasury`: a treasury withdrawal enacted on chain. `intersect-grants`, `alphagrowth`, `cardano-builder-dao`, `amaru`: a round of that group. More can be added.',
  );
const meaning = z
  .enum(['withdrawn', 'awarded', 'paid', 'received'])
  .describe(
    'What the amount is. `withdrawn`: left the treasury for it. `awarded`: promised to it. `paid`: paid out to it so far. `received`: reached it.',
  );

const award = z
  .object({
    program,
    id: z.string().describe('Unique within its program.'),
    title: z.string().nullable(),
    status: z
      .string()
      .describe(
        '`enacted`, `paid`, or the state of a grant: `awarded`, `in-progress`, `complete`, `closed`, `unknown`. More can be added.',
      ),
    date: z.iso
      .date()
      .nullable()
      .describe(
        'Day it was enacted, or last paid. Null when that is not published.',
      ),
    meaning,
    amount: figure.nullable().describe('Null when it is not published.'),
    shared: z
      .boolean()
      .describe(
        'True when another entity received it too. The amount is for all of them, so it is in no total.',
      ),
    round: z
      .object({
        label: z.string(),
        group: z.string().describe('Slug of the funding group.'),
        cycle: z.string().describe('Slug of its cycle.'),
      })
      .meta({ id: 'FundingRound' })
      .nullable()
      .describe('Null for a withdrawal outside any funding round.'),
    governanceActionId: z
      .string()
      .nullable()
      .describe('CIP-129 ID, for a treasury withdrawal.'),
    budgetProposalId: z
      .string()
      .nullable()
      .describe('For an award of a funding group.'),
  })
  .meta({ id: 'EntityAward' });

const programTotals = z
  .object({
    program,
    readAt: z.iso.date().describe('Day the oldest of its figures was read.'),
    awards: count,
    totals: z
      .array(money.extend({ meaning }).meta({ id: 'AwardTotal' }))
      .describe('One total for each unit and meaning.'),
    notPublished: count.describe('Awards without an amount, in no total.'),
    shared: count.describe('Awards another entity received too, in no total.'),
  })
  .meta({ id: 'ProgramTotals' });

const record = z
  .object({
    ...summary,
    description: z.string().nullable(),
    links: z.object({
      website: z.string().nullable(),
      x: z.string().nullable(),
      github: z.string().nullable(),
      cardanoForum: z.string().nullable(),
    }),
    fundingGroups: z
      .array(fundingGroupLink)
      .describe(
        'Funding groups this entity runs. The money of such an entity is on its groups, so `awards`, `totals` and `proposals` are null.',
      ),
    awards: z
      .array(award)
      .nullable()
      .describe('Everything it was funded for, the newest first.'),
    totals: z
      .array(programTotals)
      .nullable()
      .describe('Awards added up by program, never across units.'),
    notIncluded: z
      .array(
        z.object({
          program: z.string(),
          url: z.string().describe('Where to find these awards.'),
        }),
      )
      .describe(
        'Programs that also funded it, whose awards are in no list or total here: `project-catalyst`, for now.',
      ),
    proposals: z
      .array(proposalSummary)
      .nullable()
      .describe('Off-chain proposals linked to it, funded or not.'),
  })
  .meta({ id: 'Entity' });

const exampleSummary = {
  slug: 'example-labs',
  name: 'Example Labs',
  kind: 'company',
  logo: {
    lightUrl: 'https://www.1694.io/images/funding-groups/example-labs-0.svg',
    darkUrl: 'https://www.1694.io/images/funding-groups/example-labs-1.svg',
    iconUrl: null,
  },
  url: 'https://www.1694.io/cardano-treasury-funded-entities/example-labs',
};

export const listEntities = defineRoute({
  path: '/v1/entities',
  operationId: 'listEntities',
  tag: TAG,
  summary: 'List entities',
  description:
    'Organisations, projects and people that asked for or received public funding on Cardano, by name.',
  params: noInput,
  query: z.object({
    ...pageQuery,
    q: typedText.default('').describe('Words to find in the name.'),
    kind: z.enum(KINDS).optional().describe('Only entities of this kind.'),
  }),
  output: pageAnswer(entitySummary),
  cacheSeconds: 300,
  hidesContacts: true,
  example: {
    params: {},
    query: { q: 'example' },
    answer: {
      data: [exampleSummary],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      freshness: sourceFreshness('2026-12-28'),
    },
  },
});

export const getEntity = defineRoute({
  path: '/v1/entities/{slug}',
  operationId: 'getEntity',
  tag: TAG,
  summary: 'Get one entity',
  description:
    'One entity with everything it was awarded and the proposals linked to it. Each amount keeps its own unit.',
  params: z.object({
    slug: slug.describe('Slug from the list, or an earlier one.'),
  }),
  query: noInput,
  output: recordAnswer(record),
  cacheSeconds: 300,
  redirect: 'The entity was merged into another one, or has a new slug.',
  hidesContacts: true,
  example: {
    params: { slug: 'example-labs' },
    query: {},
    answer: {
      data: {
        ...exampleSummary,
        description: 'Builds open source tools for Cardano.',
        links: {
          website: 'https://example.org',
          x: null,
          github: 'https://github.com/example-labs',
          cardanoForum: null,
        },
        fundingGroups: [],
        awards: [
          {
            program: 'cardano-treasury',
            id: `${'0'.repeat(64)}#0`,
            title: 'Fund open source tooling',
            status: 'enacted',
            date: '2026-07-23',
            meaning: 'withdrawn',
            amount: {
              amount: '540750',
              unit: 'ADA',
              source: {
                name: 'Cardano blockchain',
                url: 'https://www.1694.io/cardano-governance-actions/gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
                readAt: '2026-12-28',
              },
            },
            shared: false,
            round: {
              label: 'Cardano Budget 2026',
              group: 'intersect',
              cycle: 'cardano-budget-2026',
            },
            governanceActionId:
              'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
            budgetProposalId: null,
          },
        ],
        totals: [
          {
            program: 'cardano-treasury',
            readAt: '2026-12-28',
            awards: 1,
            totals: [{ meaning: 'withdrawn', amount: '540750', unit: 'ADA' }],
            notPublished: 0,
            shared: 0,
          },
        ],
        notIncluded: [],
        proposals: [exampleProposal],
      },
      freshness: exampleFreshness,
    },
  },
});
