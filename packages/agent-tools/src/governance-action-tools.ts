import { z } from 'zod';
import {
  governanceActionsQuerySchema,
  governanceActionStatusSchema,
  governanceActionTypeSchema,
} from '../../governance-core/src/governance-actions/governance-actions.schemas';
import {
  adaAmountSchema,
  cutTextSchema,
  inOneLine,
  lovelaceAsAda,
  oneLine,
  pageUrlSchema,
} from './fields';
import {
  freshFields,
  freshShape,
  freshSource,
  pageFields,
  pageInput,
  pageShape,
  pageSource,
  queryInput,
} from './paging';
import type { PublicFetcher } from './public-fetcher';
import { rationaleText } from './rationale-text';
import { cutTextSlot, defineTool, fillWithText } from './tool';
import { ToolError } from './tool-error';

/** Rows per page: as many as always fit in a result. */
const LIST_PAGE_SIZE = 5;
/** Fewer, so that each vote has room for some of its rationale. */
const VOTES_PAGE_SIZE = 3;

const PAGES = 'cardano-governance-actions';
const annotations = { readOnly: true, untrustedContent: true } as const;
const count = z.int().nonnegative();
const epoch = count.nullable();
const optionalText = z.string().nullable();

export const actionId =
  /^(gov_action1([02-9ac-hj-np-z]{59}|[02-9ac-hj-np-z]{61})|[0-9a-fA-F]{64}(#\d{1,5})?)$/;
export const actionIdInput = z
  .string()
  .trim()
  .regex(
    actionId,
    'Expected an ID that starts with gov_action1, or a transaction hash, with #index when it is not 0.',
  )
  .describe(
    'Governance action ID, starting with gov_action1. The address of its page ends in it.',
  );

const { type, status, sort } = governanceActionsQuerySchema.shape;

const titleField = (title: string | null, limit: number) =>
  title?.trim() ? oneLine(title, limit) : null;

const listResponse = z.object({
  ...pageSource,
  ...freshSource,
  data: z.array(
    z.object({
      id: z.string(),
      title: optionalText,
      type: governanceActionTypeSchema.nullable(),
      status: governanceActionStatusSchema,
      statusEpoch: epoch,
      submissionEpoch: epoch,
      withdrawalTotalLovelace: lovelaceAsAda.nullable(),
    }),
  ),
});

export const listGovernanceActions = defineTool({
  name: 'list_governance_actions',
  description:
    'Lists Cardano on-chain governance actions, newest first, five per page: title, type, status and, for a treasury withdrawal, the amount. Filter by type, status or words in the title. For actions open for voting, use status voting. An action has its page at /cardano-governance-actions/{id}, after the language in the address.',
  annotations,
  input: z.object({
    query: queryInput
      .optional()
      .describe(
        'Words in the title, or an action ID. Some titles cannot be searched, so no match does not prove that there is no such action.',
      ),
    type,
    status: status.describe(
      'Pending: voting has closed, the outcome is not on the chain yet. Expired: only until the chain removes the action, about one epoch later. Dropped: removed without being enacted, which covers most expired actions.',
    ),
    sort: sort.describe(
      'Ending: voting closes soonest. Withdrawal: largest treasury withdrawal.',
    ),
    page: pageInput,
  }),
  output: z.object({
    url: pageUrlSchema,
    ...pageShape,
    ...freshShape,
    actions: z.array(
      z.object({
        id: z.string(),
        title: z.string().nullable().describe('Null when it is not known.'),
        type: governanceActionTypeSchema
          .nullable()
          .describe('Null when 1694.io does not know the type.'),
        status: governanceActionStatusSchema.describe(
          'An action listed as dropped has often expired; get_governance_action tells which.',
        ),
        statusEpoch: epoch.describe(
          'When it got this status. While voting or pending: the epoch it expires in.',
        ),
        submittedEpoch: epoch,
        withdrawalAda: adaAmountSchema
          .nullable()
          .optional()
          .describe('Treasury withdrawals only. Null when not known now.'),
      }),
    ),
  }),
  read: ({ query, ...filters }, api) =>
    api.get(['governance-actions'], listResponse, {
      q: query,
      ...filters,
      pageSize: LIST_PAGE_SIZE,
    }),
  project: (raw, { pageUrl }) => ({
    url: pageUrl(PAGES),
    ...pageFields(raw),
    ...freshFields(raw),
    actions: raw.data.map((row) => ({
      id: row.id,
      title: titleField(row.title, 40),
      type: row.type,
      status: row.status,
      statusEpoch: row.statusEpoch,
      submittedEpoch: row.submissionEpoch,
      ...(row.type === 'treasury-withdrawal' && {
        withdrawalAda: row.withdrawalTotalLovelace,
      }),
    })),
  }),
});

/** Voting bodies by their name in a tally; the values are how tools name them. */
const bodies = {
  drep: 'dreps',
  spo: 'pools',
  committee: 'committee',
} as const;
const votingBody = z.enum(['drep', 'spo', 'committee']);

const epochPoint = z.object({ epoch, date: z.string().nullish() }).nullable();
const recordResponse = z.object({
  ...freshSource,
  id: z.string(),
  title: optionalText,
  type: governanceActionTypeSchema.nullable(),
  status: governanceActionStatusSchema,
  submissionEpoch: epoch,
  expirationEpoch: epoch,
  lifecycle: z.object({
    ratification: epochPoint,
    enactment: epochPoint,
    expiry: epochPoint,
    drop: epochPoint,
    votingDeadline: epochPoint,
    expectedEnactment: epochPoint,
  }),
  votes: z.object({
    bootstrapPhase: z.boolean().nullable(),
    cast: z.array(
      z.object({
        body: votingBody,
        yes: count,
        no: count,
        abstain: count,
        didNotVote: count.nullable(),
      }),
    ),
    tallies: z.array(
      z.object({
        body: votingBody,
        yesPercentage: z.number().nullable(),
        threshold: z.number().nullable(),
      }),
    ),
  }),
  treasury: z
    .object({
      withdrawals: z.array(
        z.object({ amountLovelace: z.string().regex(/^\d+$/) }),
      ),
      withdrawalsAvailability: z.string(),
    })
    .nullable(),
  anchor: z.object({
    url: optionalText,
    state: optionalText,
    abstract: optionalText,
    motivation: optionalText,
    rationale: optionalText,
  }),
});
type ActionRecord = z.output<typeof recordResponse>;

const percent = (value: number | null) =>
  value === null ? null : Math.round(value * 100) / 100;

/**
 * What the action asks for. The API's `awarded` is 0 for one that was not
 * enacted, and its withdrawals name payment addresses, so only the sum is read.
 */
function withdrawal({ type, treasury }: ActionRecord) {
  if (type !== 'treasury-withdrawal') return undefined;
  if (treasury?.withdrawalsAvailability !== 'measured') return null;
  const lovelace = treasury.withdrawals.reduce(
    (sum, { amountLovelace }) => sum + BigInt(amountLovelace),
    BigInt(0),
  );
  return lovelaceAsAda.parse(lovelace.toString());
}

/**
 * Ballots of each body next to its result. The API's `cast` leaves out
 * committee members who no longer had a seat, as the site and
 * `get_action_votes` do; its `tallies` count them.
 */
function votesOfBodies({
  bootstrapPhase,
  cast,
  tallies,
}: ActionRecord['votes']) {
  return cast.map(({ body, yes, no, abstain, didNotVote }) => {
    const result = tallies.find((tally) => tally.body === body);
    return {
      body: bodies[body],
      yes,
      no,
      abstain,
      ...(body === 'committee' && { didNotVote: didNotVote ?? undefined }),
      yesPercent: percent(result?.yesPercentage ?? null),
      thresholdPercent: percent(result?.threshold ?? null),
      ...(body === 'drep' && bootstrapPhase && { notCounted: true }),
    };
  });
}

function documentState({ url, state }: ActionRecord['anchor']) {
  if (state === 'match') return 'published' as const;
  if (state === 'mismatch') return 'unverified' as const;
  return url ? ('unavailable' as const) : ('none' as const);
}

export const getGovernanceAction = defineTool({
  name: 'get_governance_action',
  description:
    'Describes one Cardano governance action: title, type, status, the epochs of its life, the votes of each voting body against its threshold, and the start of the abstract, motivation and rationale its author wrote. Use search or list_governance_actions to find the ID.',
  annotations,
  input: z.object({ id: actionIdInput }),
  output: z.object({
    url: pageUrlSchema,
    id: z.string(),
    title: z.string().nullable().describe('Null when it is not known.'),
    type: governanceActionTypeSchema
      .nullable()
      .describe('Null when 1694.io does not know the type.'),
    status: governanceActionStatusSchema.describe(
      'Voting: open for votes. Dropped: removed because another action made it impossible.',
    ),
    ...freshShape,
    submittedEpoch: epoch,
    expirationEpoch: epoch.describe(
      'When it expires if it is not ratified by then.',
    ),
    votingEndsOn: z
      .string()
      .optional()
      .describe('Date voting closes, while it is open.'),
    ratifiedEpoch: count.optional(),
    expectedEnactmentEpoch: count.optional(),
    enactedEpoch: count.optional(),
    expiredEpoch: count.optional(),
    droppedEpoch: count.optional(),
    withdrawalAda: adaAmountSchema
      .optional()
      .describe('Requested from the treasury.'),
    votes: z
      .array(
        z.object({
          body: z.enum(bodies),
          yes: count,
          no: count,
          abstain: count,
          didNotVote: count.optional().describe('Committee only.'),
          yesPercent: z
            .number()
            .nullable()
            .describe(
              'Yes as a share of voting stake, or of committee seats, as the chain counts it: not of votes cast. Null when not known.',
            ),
          thresholdPercent: z
            .number()
            .nullable()
            .describe('Needed to pass. Null when there is none, or not known.'),
          notCounted: z
            .boolean()
            .optional()
            .describe(
              'True for DReps on an early action, when the chain did not count their votes yet. Their numbers say nothing about the outcome then.',
            ),
        }),
      )
      .optional()
      .describe(
        'Votes the chain counts. get_action_votes also has those of voters that retired since, so its numbers can be higher.',
      ),
    document: z
      .enum(['published', 'none', 'unverified', 'unavailable'])
      .describe(
        "The author's text. Unverified: it does not match the chain, so it is not given. Unavailable: it could not be read now.",
      ),
    abstract: cutTextSchema.optional(),
    motivation: cutTextSchema.optional(),
    rationale: cutTextSchema.optional(),
    unavailable: z
      .array(z.enum(['votes', 'withdrawalAda']))
      .optional()
      .describe('Figures that could not be read now. They may exist.'),
  }),
  read: ({ id }, api) => api.get(['governance-actions', id], recordResponse),
  project(raw, { pageUrl }) {
    const { lifecycle, anchor } = raw;
    const votes = votesOfBodies(raw.votes);
    const withdrawalAda = withdrawal(raw);
    const unavailable = [
      ...(votes.length ? [] : (['votes'] as const)),
      ...(withdrawalAda === null ? (['withdrawalAda'] as const) : []),
    ];
    const texts = (['abstract', 'motivation', 'rationale'] as const).flatMap(
      (part) => {
        const text = inOneLine(anchor[part] ?? '');
        return text ? [{ part, text, slot: cutTextSlot() }] : [];
      },
    );
    const result = {
      url: pageUrl(PAGES, raw.id),
      id: raw.id,
      title: titleField(raw.title, 120),
      type: raw.type,
      status: raw.status,
      ...freshFields(raw),
      submittedEpoch: raw.submissionEpoch,
      expirationEpoch: raw.expirationEpoch,
      votingEndsOn: lifecycle.votingDeadline?.date?.slice(0, 10),
      ratifiedEpoch: lifecycle.ratification?.epoch ?? undefined,
      expectedEnactmentEpoch: lifecycle.expectedEnactment?.epoch ?? undefined,
      enactedEpoch: lifecycle.enactment?.epoch ?? undefined,
      expiredEpoch: lifecycle.expiry?.epoch ?? undefined,
      droppedEpoch: lifecycle.drop?.epoch ?? undefined,
      withdrawalAda: withdrawalAda ?? undefined,
      ...(votes.length > 0 && { votes }),
      document: documentState(anchor),
      ...Object.fromEntries(texts.map(({ part, slot }) => [part, slot])),
      ...(unavailable.length > 0 && { unavailable }),
    };
    return fillWithText(result, texts);
  },
});

const voteSchema = z.enum(['yes', 'no', 'abstain']);
const countsSource = z.object({
  yes: count,
  no: count,
  abstain: count,
  didNotVote: count,
});
const votesResponse = z.object({
  canonicalId: z.string(),
  meta: z.object(pageSource),
  counts: z.object({
    dreps: countsSource,
    pools: countsSource,
    committee: countsSource.nullable(),
  }),
  items: z.array(
    z.object({
      voterId: z.string(),
      name: optionalText,
      ticker: optionalText,
      vote: voteSchema.nullable(),
      votingPowerLovelace: lovelaceAsAda.nullable(),
      date: optionalText,
      rationale: z.object({ url: z.string(), hash: optionalText }).nullable(),
    }),
  ),
});
type VoteRationale = z.output<
  typeof votesResponse
>['items'][number]['rationale'];

const rationaleStates = ['none', 'published', 'linked', 'unavailable'] as const;
type Rationale = { state: (typeof rationaleStates)[number]; text?: string };

/** What a vote says about its reasons, with the text when it can be read. */
async function readRationale(
  rationale: VoteRationale,
  api: PublicFetcher,
): Promise<Rationale> {
  if (!rationale) return { state: 'none' };
  const { url, hash } = rationale;
  // Without a hash there is nothing to check the file against.
  if (!hash) return { state: 'unavailable' };
  try {
    const text = rationaleText(
      await api.get(['dreps', 'vote-rationale'], z.unknown(), { url, hash }),
    );
    return text
      ? { state: 'published', text: inOneLine(text) }
      : { state: 'unavailable' };
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    // The route knows only files that a DRep's vote links to, so this is the
    // usual answer for a pool or a committee member, and not a failure.
    return { state: error.code === 'not_found' ? 'linked' : 'unavailable' };
  }
}

export const getActionVotes = defineTool({
  name: 'get_action_votes',
  description:
    'Lists who voted on one Cardano governance action, how, with how much voting power, and the start of the rationale they published, three per page. Covers one voting body at a time; most rationales it can read are of DReps. Name one voter in query to get more of their rationale.',
  annotations,
  input: z.object({
    id: actionIdInput,
    body: z
      .enum(bodies)
      .default('dreps')
      .describe('Pools are stake pools; committee is the constitutional one.'),
    vote: voteSchema.optional(),
    query: z
      .string()
      .trim()
      .min(1)
      .max(100)
      // The API refuses these.
      .refine((query) => !/\p{Cc}/u.test(query), 'Expected one line of text.')
      .optional()
      .describe("Part of a voter's name, or a voter ID."),
    sort: z
      .enum(['power', 'newest', 'oldest'])
      .default('power')
      .describe('Power: highest voting power first.'),
    page: pageInput,
  }),
  output: z.object({
    url: pageUrlSchema,
    ...pageShape,
    body: z.enum(bodies),
    counts: z
      .object({
        yes: count,
        no: count,
        abstain: count,
        didNotVote: count.optional().describe('Committee only.'),
      })
      .describe(
        'All voters of this body, without the other filters. Includes votes the chain does not count, such as those of a DRep that retired since, so it can be higher than in get_governance_action.',
      ),
    votes: z.array(
      z.object({
        voterId: z.string(),
        name: z.string().nullable().describe('Null when it is not known.'),
        vote: z.enum([...voteSchema.options, 'did_not_vote']),
        votingPowerAda: adaAmountSchema
          .nullable()
          .describe('Null for the committee, or when not known.'),
        votedOn: z.string().nullable(),
        rationale: z
          .enum(rationaleStates)
          .describe(
            'Linked: the vote links to one, but 1694.io reads only those of DReps. Unavailable: the vote links to one that could not be read, holds no text or does not match the chain.',
          ),
        rationaleText: cutTextSchema.optional(),
      }),
    ),
  }),
  async read({ id, query, ...filters }, api) {
    const found = await api.get(['proposals', id, 'votes'], votesResponse, {
      ...filters,
      q: query,
      pageSize: VOTES_PAGE_SIZE,
    });
    const counts = found.counts[filters.body];
    // The API does not know who had a seat. It lists no votes then, which is
    // not the same as no votes cast.
    if (!counts)
      throw new ToolError(
        'unavailable',
        undefined,
        '1694.io could not read who sat on the committee, so it cannot list their votes. This does not mean that there are none. get_governance_action gives the totals.',
      );
    const rationales = await Promise.all(
      found.items.map(({ rationale }) => readRationale(rationale, api)),
    );
    return { found, counts, rationales };
  },
  project({ found, counts, rationales }, { input, pageUrl }) {
    const { didNotVote, ...cast } = counts;
    const rows = found.items.map((row, index) => {
      const { state, text } = rationales[index];
      return { row, state, text, slot: text ? cutTextSlot() : undefined };
    });
    const result = {
      url: pageUrl(PAGES, found.canonicalId, 'votes'),
      ...pageFields(found.meta),
      body: input.body,
      counts: {
        ...cast,
        // The API sends 0 for the other bodies, where nobody counts them.
        ...(input.body === 'committee' && { didNotVote }),
      },
      votes: rows.map(({ row, state, slot }) => ({
        voterId: row.voterId,
        name: titleField(row.name ?? row.ticker, 40),
        vote: row.vote ?? ('did_not_vote' as const),
        votingPowerAda: row.votingPowerLovelace,
        votedOn: row.date?.slice(0, 10) ?? null,
        rationale: state,
        rationaleText: slot,
      })),
    };
    return fillWithText(
      result,
      rows.flatMap(({ text, slot }) => (slot && text ? [{ text, slot }] : [])),
    );
  },
});
