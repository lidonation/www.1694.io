import { z } from 'zod';
import {
  comparedKeys,
  projectFilters,
} from '../treasury-contracts/tracked-projects.contract';
import {
  count,
  defineRoute,
  entityLink,
  epochPoint,
  lovelace,
  money,
  noInput,
  pageAnswer,
  pageQuery,
  recordAnswer,
  utcDate,
} from './contract';
import { bodyVotes } from './governance-actions.routes';

const TAG = 'Treasury';

const decimal = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .describe('Exact decimal number in `unit`, as a string.');
const reason = (when: string) =>
  z.string().nullable().describe(`In English. Null unless ${when}.`);

const contract = z
  .object({
    key: z
      .string()
      .describe('The first 8 characters of `instanceId`, for the filter.'),
    instanceId: z
      .string()
      .describe('ID of the treasury contract that holds the money.'),
    name: z.string().nullable().describe('Null when it has published none.'),
  })
  .meta({ id: 'TreasuryContract' });

const reading = z
  .object({
    state: z
      .enum(['current', 'stale', 'unbalanced', 'not-read', 'off'])
      .describe(
        '`stale`: read over an hour ago. `unbalanced`: the last check found that the contract does not add up, so nothing is shown. `not-read`: not read yet. `off`: 1694.io does not track contracts here.',
      ),
    readAt: utcDate
      .nullable()
      .describe('The last good reading. Null before the first.'),
    block: count.nullable().describe('Height of the block it read up to.'),
  })
  .meta({ id: 'TreasuryReading' });

const figures = z
  .object({
    paysIn: z
      .array(z.string())
      .describe(
        'What its milestones are paid in. A payment in a stablecoin also carries a little ada, which is in `totals` and not here.',
      ),
    totals: z
      .array(
        z.object({
          unit: z.string().describe('`ADA`, `USDM` or `USDCx`.'),
          setAside: decimal.describe(
            'Set aside for the project: the other four together.',
          ),
          paid: decimal.describe(
            'Released by the contract. It does not say whether the work was delivered.',
          ),
          scheduled: decimal.describe('Planned, also when it can be claimed.'),
          paused: decimal.describe('On hold, and can be resumed.'),
          cancelled: decimal.describe(
            'Taken out of the project and returned to the contract.',
          ),
        }),
      )
      .describe('One entry for each currency. Never add them up.'),
    milestones: z
      .object({
        paid: count,
        scheduled: count,
        ready: count.describe(
          'Scheduled, and its date has passed. Also in `scheduled`.',
        ),
        paused: count,
        cancelled: count,
        replaced: count.describe(
          'A change to the project put other milestones in its place.',
        ),
      })
      .describe('How many milestones are in each state.'),
    dates: z.object({
      first: utcDate
        .nullable()
        .describe('The earliest date a milestone can be claimed from.'),
      next: utcDate
        .nullable()
        .describe(
          'The earliest of a scheduled milestone, which can have passed. Null when none is left.',
        ),
      last: utcDate
        .nullable()
        .describe('The latest that is not cancelled or replaced.'),
    }),
  })
  .meta({ id: 'TreasuryProjectFigures' });

const summary = {
  key: z
    .string()
    .nullable()
    .describe(
      'Names the project in a comparison: the start of its contract ID, a colon and its project ID. Null when it has no ID of its own.',
    ),
  projectId: z.string().nullable().describe('As written in the contract.'),
  title: z.string().nullable().describe('As written in the contract.'),
  contract,
  vendor: entityLink
    .nullable()
    .describe('Who received the money. Null when nobody has confirmed it yet.'),
  kindOfWork: z
    .string()
    .nullable()
    .describe(
      'What most of the money pays for, such as `developer-tools`. Null when nobody has confirmed it yet.',
    ),
  reading,
  figures: figures
    .nullable()
    .describe('Null while they cannot be shown. `reason` says why.'),
  reason: reason('the figures cannot be shown'),
};

const listed = z
  .object({
    ...summary,
    approved: epochPoint
      .nullable()
      .describe(
        'When the first governance action that approved it was enacted. Null when that is not known.',
      ),
    approvalReason: reason('`approved` is null'),
  })
  .meta({ id: 'TreasuryProjectSummary' });

const amounts = z.array(money);

const compared = z
  .object({
    ...summary,
    milestones: z
      .array(
        z.object({
          position: count.describe('Counted from 1, and never used again.'),
          label: z.string().nullable(),
          state: z.enum([
            'scheduled',
            'paused',
            'paid',
            'cancelled',
            'replaced',
          ]),
          payableFrom: utcDate.describe('When it can be claimed from.'),
          changedAt: utcDate.describe('When it got its state.'),
          txHash: z.string().describe('The transaction that gave it.'),
          amounts,
        }),
      )
      .nullable()
      .describe('Null while the figures cannot be shown.'),
    history: z
      .array(
        z.object({
          event: z.enum(['paused', 'resumed', 'changed', 'cancelled']),
          at: utcDate,
          txHash: z.string(),
          amounts: amounts
            .nullable()
            .describe('What it was about. Null when there is no amount.'),
        }),
      )
      .nullable()
      .describe('Oldest first. Null while the figures cannot be shown.'),
    approvals: z
      .array(
        z.object({
          id: z.string().describe('CIP-129 governance action ID.'),
          url: z.string().describe('Its page on 1694.io.'),
          title: z
            .string()
            .nullable()
            .describe(
              "Written by the action's author. Null when there is no document that matches the chain.",
            ),
          enacted: epochPoint.nullable(),
          approvedLovelace: lovelace
            .nullable()
            .describe(
              'What the action approved, in lovelace. It is not the amount of the project: an action can pay for several, and keep money outside them.',
            ),
          otherProjects: count.describe('How many other projects it pays for.'),
          reason: reason('the facts about the action are missing'),
          votes: z.array(bodyVotes).nullable(),
          votesReason: reason('`votes` is null'),
        }),
      )
      .describe(
        'The governance actions that approved it, matched by 1694.io. The chain does not name one for the other.',
      ),
    approvalReason: reason('`approvals` is empty'),
  })
  .meta({ id: 'TreasuryProject' });

const off = reason('1694.io does not track treasury contracts here');

const txHash = 'd'.repeat(64);
const example: z.input<typeof listed> = {
  key: '51486a2f:CTW-26-0011',
  projectId: 'CTW-26-0011',
  title: 'Maintenance of an open source library',
  contract: {
    key: '51486a2f',
    instanceId: '51486a2f1496d4d3a688a9b111971aa9b731ed045d900b601345ca4e',
    name: 'Intersect 2026',
  },
  vendor: {
    slug: 'example-labs',
    name: 'Example Labs',
    url: 'https://www.1694.io/cardano-treasury-funded-entities/example-labs',
  },
  kindOfWork: 'developer-tools',
  reading: {
    state: 'current',
    readAt: '2027-01-01T10:00:00.000Z',
    block: 14390000,
  },
  figures: {
    paysIn: ['ADA'],
    totals: [
      {
        unit: 'ADA',
        setAside: '300000',
        paid: '100000',
        scheduled: '200000',
        paused: '0',
        cancelled: '0',
      },
    ],
    milestones: {
      paid: 1,
      scheduled: 1,
      ready: 0,
      paused: 0,
      cancelled: 0,
      replaced: 0,
    },
    dates: {
      first: '2026-10-01T00:00:00.000Z',
      next: '2027-03-01T00:00:00.000Z',
      last: '2027-03-01T00:00:00.000Z',
    },
  },
  reason: null,
  approved: { epoch: 640, date: '2026-06-22T21:44:51.000Z' },
  approvalReason: null,
};
const freshness = {
  updatedAt: '2027-01-01T10:00:00.000Z',
  epoch: null as number | null,
  stale: null as boolean | null,
};

export const listTreasuryProjects = defineRoute({
  path: '/v1/treasury/projects',
  operationId: 'listTreasuryProjects',
  tag: TAG,
  summary: 'List funded treasury projects',
  description:
    'Every project whose milestones are paid from a tracked treasury contract on mainnet, with what was paid, scheduled, paused and cancelled. Money sent to ordinary wallets is not tracked. `freshness.updatedAt` is when the contract that waited longest was last read.',
  params: noInput,
  query: z.object({
    ...pageQuery,
    q: projectFilters.q.describe('Part of a title, project ID or vendor.'),
    kind: projectFilters.kind.describe(
      'Only this kind of work. `unreviewed`: nobody has confirmed one yet.',
    ),
    vendor: projectFilters.vendor.describe(
      'Only projects of this entity, by its slug. `unknown`: nobody has confirmed the vendor yet.',
    ),
    contract: projectFilters.contract.describe(
      'Only projects of this contract, by the first 8 characters of its ID.',
    ),
    state: projectFilters.state.describe(
      'Only projects with a milestone in this state. `scheduled` includes those that are ready to claim.',
    ),
    sort: projectFilters.sort.describe(
      '`approved` is the first enactment. `paused` and `cancelled` count milestones. Projects without a value come last.',
    ),
    dir: projectFilters.dir.describe(
      '`asc` when left out with `name` or `next-claim`, and otherwise `desc`.',
    ),
    currency: projectFilters.currency.describe(
      'The one currency that `set-aside` and `paid` compare. Nothing is converted.',
    ),
  }),
  output: pageAnswer(listed).extend({ reason: off }),
  cacheSeconds: 300,
  example: {
    params: {},
    query: { q: 'library', sort: 'next-claim' },
    answer: {
      data: [example],
      page: { number: 1, size: 20, totalItems: 1, totalPages: 1 },
      reason: null,
      freshness,
    },
  },
});

const { approved: _, approvalReason: __, ...shared } = example;

export const compareTreasuryProjects = defineRoute({
  path: '/v1/treasury/projects/compare',
  operationId: 'compareTreasuryProjects',
  tag: TAG,
  summary: 'Compare up to four treasury projects',
  description:
    'One to four projects in the order you name them, each with its milestones, the dates of its pauses and changes, and the governance actions that approved it with their votes. There is no score, and no total over several projects or currencies. `freshness.updatedAt` is when the contract that waited longest was last read.',
  params: noInput,
  query: z.object({
    project: comparedKeys.describe(
      'The `key` of a project. Repeat the parameter for each one, up to four. One you repeat counts once.',
    ),
  }),
  output: recordAnswer(
    z.object({
      projects: z.array(compared).describe('In the order you named them.'),
      unknown: z
        .array(z.string())
        .describe('Those you named that are not in the record.'),
      reason: off,
    }),
  ),
  cacheSeconds: 300,
  example: {
    params: {},
    query: { project: ['51486a2f:CTW-26-0011', '51486a2f:NOT-THERE'] },
    answer: {
      data: {
        projects: [
          {
            ...shared,
            milestones: [
              {
                position: 1,
                label: 'm-1',
                state: 'paid',
                payableFrom: '2026-10-01T00:00:00.000Z',
                changedAt: '2026-10-05T09:12:44.000Z',
                txHash,
                amounts: [{ amount: '100000', unit: 'ADA' }],
              },
              {
                position: 2,
                label: 'm-2',
                state: 'scheduled',
                payableFrom: '2027-03-01T00:00:00.000Z',
                changedAt: '2026-07-01T12:00:00.000Z',
                txHash,
                amounts: [{ amount: '200000', unit: 'ADA' }],
              },
            ],
            history: [],
            approvals: [
              {
                id: 'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
                url: 'https://www.1694.io/cardano-governance-actions/gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
                title: 'Fund open source tooling',
                enacted: { epoch: 640, date: '2026-06-22T21:44:51.000Z' },
                approvedLovelace: '350000000000',
                otherProjects: 0,
                reason: null,
                votes: [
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
                votesReason: null,
              },
            ],
            approvalReason: null,
          },
        ],
        unknown: ['51486a2f:NOT-THERE'],
        reason: null,
      },
      freshness,
    },
  },
});
