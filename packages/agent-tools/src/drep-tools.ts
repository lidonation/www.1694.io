import { z } from 'zod';
import {
  adaAmountSchema,
  adaDecimal,
  cutText,
  cutTextSchema,
  drepName,
  drepNameShape,
  drepNameSource,
  oneLine,
  pageUrlSchema,
} from './fields';
import type { PublicFetcher } from './public-fetcher';
import { defineTool } from './tool';
import { ToolError } from './tool-error';

/** Rows per page: as many as always fit in a result. */
const PAGE_SIZE = 5;

const annotations = { readOnly: true, untrustedContent: true } as const;
const count = z.int().nonnegative();
const registeredId = /^drep(_script)?1[02-9ac-hj-np-z]{51,53}$/;
const automaticId = /^drep_always_(abstain|no_confidence)$/;

const pageInput = z.int().min(1).max(10_000).default(1);
const pageShape = {
  total: count.describe('Rows on all pages.'),
  page: count,
  pages: count,
  epoch: count.optional().describe('The current Cardano epoch.'),
  updatedAt: z.string().optional(),
};
const pageSource = {
  totalItems: count,
  currentPage: count,
  totalPages: count,
  chainEpoch: count.nullish(),
  updatedAt: z.string().nullish(),
};
const pageFields = (raw: z.output<z.ZodObject<typeof pageSource>>) => ({
  total: raw.totalItems,
  page: raw.currentPage,
  pages: raw.totalPages,
  epoch: raw.chainEpoch ?? undefined,
  updatedAt: raw.updatedAt ?? undefined,
});

const nameFields = (
  row: Parameters<typeof drepName>[0],
): ReturnType<typeof drepName> => {
  const { name, ...rest } = drepName(row);
  return { name: name && oneLine(name, 40), ...rest };
};

const figureShape = {
  votingPowerAda: adaAmountSchema
    .nullable()
    .describe('Counted at the last epoch boundary.'),
  liveStakeAda: adaAmountSchema
    .nullable()
    .describe('Delegated at the last refresh.'),
  delegators: count.nullable().describe('Null when not known.'),
};

const listResponse = z.object({
  ...pageSource,
  data: z.array(
    z.object({
      view: z.string(),
      ...drepNameSource,
      active: z.boolean(),
      votingPower: adaDecimal.nullable(),
      liveStake: adaDecimal.nullable(),
      delegatorsCount: count.nullable(),
    }),
  ),
});

export const listDReps = defineTool({
  name: 'list_dreps',
  description:
    'Lists registered Cardano DReps (delegated representatives), highest voting power first, five per page. Filter by name, ID or on-chain status. Retired DReps are left out.',
  annotations,
  input: z.object({
    query: z
      .string()
      .trim()
      .max(100)
      // The API refuses less, without saying why in a way the agent hears.
      .refine(
        (query) => (query.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 2,
        'Expected at least two letters or numbers.',
      )
      .optional()
      .describe(
        'Part of a name, or a DRep ID. At least two letters or numbers.',
      ),
    status: z.enum(['active', 'inactive']).optional(),
    sort: z
      .enum(['voting_power', 'live_stake'])
      .default('voting_power')
      .describe('Highest first.'),
    page: pageInput,
  }),
  output: z.object({
    url: pageUrlSchema,
    ...pageShape,
    dreps: z.array(
      z.object({
        id: z.string(),
        ...drepNameShape,
        status: z.enum(['active', 'inactive']),
        ...figureShape,
      }),
    ),
  }),
  read: ({ query, status, sort, page }, api) =>
    api.get(['dreps'], listResponse, {
      s: query,
      onChainStatus: status,
      sort,
      page,
      perPage: PAGE_SIZE,
    }),
  project: (raw, { pageUrl }) => ({
    url: pageUrl('dreps', 'list'),
    ...pageFields(raw),
    dreps: raw.data.map((row) => ({
      id: row.view,
      ...nameFields(row),
      status: row.active ? ('active' as const) : ('inactive' as const),
      votingPowerAda: row.votingPower,
      liveStakeAda: row.liveStake,
      delegators: row.delegatorsCount,
    })),
  }),
});

const statement = z.string().nullish();
const profileResponse = z.object({
  ...drepNameSource,
  type: z.enum(['drep', 'scripted', 'voting_option']),
  active: z.boolean(),
  retired: z.boolean(),
  voting_power: adaDecimal.nullable(),
  live_stake: adaDecimal.nullable(),
  delegation_vote_count: count.nullable(),
  profile_metrics: z.object({ current_epoch: count.nullish() }).nullish(),
  metadata_status: z
    .enum(['loaded', 'none', 'missing', 'invalid', 'unavailable'])
    .optional()
    .catch(undefined),
  objectives: statement,
  motivations: statement,
  qualifications: statement,
});
const participationResponse = z.object({
  participation: count.nullable(),
  total_actions: count.nullable(),
  rate: z.number().nullable(),
  reason: z.string().nullable(),
  window: z.object({ registration_epoch: count.nullable() }),
});
const rationaleResponse = z.object({
  snapshotEpoch: count,
  verified: count,
  votes: count,
});

const types = {
  drep: 'key',
  scripted: 'script',
  voting_option: 'automatic_option',
} as const;
const profileStates = {
  loaded: 'published',
  none: 'none',
  missing: 'none',
  invalid: 'unverified',
  unavailable: 'unavailable',
} as const;

const ratePercent = z.number().describe('From 0 to 100.');
const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const statementField = (text: string | null | undefined) =>
  text?.trim() ? cutText(text.replace(/\s+/g, ' ').trim(), 170) : undefined;

/** A figure next to the record: its failure is reported, not the whole call's. */
const readFigure = <Value>(figure: Promise<Value>): Promise<Value | null> =>
  figure.catch((error: unknown) => {
    if (error instanceof ToolError) return null;
    throw error;
  });

const drepRecord = (id: string, api: PublicFetcher) =>
  api.get(['dreps', id, 'voter'], profileResponse);

export const getDRep = defineTool({
  name: 'get_drep',
  description:
    "Describes one Cardano DRep: name, on-chain status, voting power, delegators, the DRep's own statements, how often it voted, and how often it published a rationale. Use search or list_dreps to find the ID.",
  annotations,
  input: z.object({
    id: z
      .string()
      .trim()
      .regex(
        new RegExp(`${registeredId.source}|${automaticId.source}`),
        'Expected a DRep ID that starts with drep1 or drep_script1, drep_always_abstain or drep_always_no_confidence.',
      )
      .describe('DRep ID. The address of its page ends in it.'),
  }),
  output: z.object({
    url: pageUrlSchema,
    id: z.string(),
    ...drepNameShape,
    type: z.enum(types),
    status: z.enum(['active', 'inactive', 'retired']),
    ...figureShape,
    epoch: count.optional().describe('The current Cardano epoch.'),
    profile: z
      .enum(['published', 'none', 'unverified', 'unavailable'])
      .optional()
      .describe(
        'Unverified: it does not match the chain, so only the name is given. Unavailable: it could not be read now.',
      ),
    objectives: cutTextSchema.optional(),
    motivations: cutTextSchema.optional(),
    qualifications: cutTextSchema.optional(),
    participation: z
      .object({
        voted: count,
        actions: count,
        ratePercent,
        sinceEpoch: count.optional(),
      })
      .optional()
      .describe('Closed governance actions since it registered.'),
    participationReason: z
      .string()
      .optional()
      .describe('Why there is no participation figure.'),
    rationales: z
      .object({
        votes: count.describe('Votes cast, counting each changed vote again.'),
        withRationale: count.describe(
          'Votes whose rationale could be read and matches the chain. A rationale that get_drep_votes shows may not count here.',
        ),
        ratePercent: ratePercent.optional(),
        throughEpoch: count,
      })
      .optional(),
    unavailable: z
      .array(z.enum(['participation', 'rationales']))
      .optional()
      .describe('Figures that could not be read now. They may exist.'),
  }),
  async read({ id }, api) {
    // An automatic option casts no votes, so it has no figures to read.
    if (automaticId.test(id))
      return {
        record: await drepRecord(id, api),
        participation: null,
        rationales: null,
      };
    const [record, participation, rationales] = await Promise.all([
      drepRecord(id, api),
      readFigure(
        api.get(
          ['dreps', id, 'governance-participation'],
          participationResponse,
        ),
      ),
      readFigure(api.get(['dreps', id, 'rationale-rate'], rationaleResponse)),
    ]);
    return { record, participation, rationales };
  },
  project({ record, participation, rationales }, { input, pageUrl }) {
    const automatic = record.type === 'voting_option';
    const unavailable = automatic
      ? []
      : [
          ...(participation ? [] : (['participation'] as const)),
          ...(rationales ? [] : (['rationales'] as const)),
        ];
    const voted = participation?.participation ?? null;
    const actions = participation?.total_actions ?? null;
    const rate = participation?.rate ?? null;
    const registered = record.active
      ? ('active' as const)
      : ('inactive' as const);
    return {
      url: pageUrl('dreps', input.id),
      id: input.id,
      ...nameFields(record),
      type: types[record.type],
      status: record.retired ? ('retired' as const) : registered,
      votingPowerAda: record.voting_power,
      liveStakeAda: record.live_stake,
      delegators: record.delegation_vote_count,
      epoch: record.profile_metrics?.current_epoch ?? undefined,
      profile:
        record.metadata_status && !automatic
          ? profileStates[record.metadata_status]
          : undefined,
      objectives: statementField(record.objectives),
      motivations: statementField(record.motivations),
      qualifications: statementField(record.qualifications),
      ...(voted !== null &&
        actions !== null &&
        rate !== null && {
          participation: {
            voted,
            actions,
            ratePercent: oneDecimal(rate),
            sinceEpoch: participation?.window.registration_epoch ?? undefined,
          },
        }),
      participationReason: automatic
        ? undefined
        : (participation?.reason ?? undefined),
      ...(rationales && {
        rationales: {
          votes: rationales.votes,
          withRationale: rationales.verified,
          ratePercent: rationales.votes
            ? oneDecimal((rationales.verified / rationales.votes) * 100)
            : undefined,
          throughEpoch: rationales.snapshotEpoch,
        },
      }),
      ...(unavailable.length > 0 && { unavailable }),
    };
  },
});

const votes = {
  Yes: 'yes',
  No: 'no',
  Abstain: 'abstain',
  'Did not vote': 'did_not_vote',
} as const;
const voteSchema = z.enum(votes);
const actionStatus = z.enum([
  'voting_open',
  'ratified',
  'enacted',
  'expired',
  'dropped',
  'unknown',
]);
const votesResponse = z.object({
  ...pageSource,
  data: z.array(
    z.object({
      proposal_id: z.string(),
      proposal: z.object({ title: z.string().nullish() }),
      status: actionStatus,
      vote: z.enum(['Yes', 'No', 'Abstain', 'Did not vote']),
      time_voted: z.string().nullable(),
      rationale: z.object({ url: z.string().nullish() }).nullable(),
    }),
  ),
  totals: z
    .object({ yes: count, no: count, abstain: count, didNotVote: count })
    .nullable(),
  history: z.enum(['verified', 'unverified']).optional(),
});

export const getDRepVotes = defineTool({
  name: 'get_drep_votes',
  description:
    'Lists how one Cardano DRep voted on governance actions, newest action first, five per page, including actions it did not vote on. Filter by vote, action type or action status. Totals ignore the filters and count closed actions only, so open ones are not in them, voted on or not. An action has its page at /cardano-governance-actions/{actionId}, after the language in the address.',
  annotations,
  input: z.object({
    id: z
      .string()
      .trim()
      .regex(
        registeredId,
        'Expected a DRep ID that starts with drep1 or drep_script1.',
      )
      .describe('DRep ID. The address of its page ends in it.'),
    vote: voteSchema.optional(),
    actionType: z
      .enum([
        'hard_fork_initiation',
        'new_committee',
        'new_constitution',
        'info_action',
        'no_confidence',
        'parameter_change',
        'treasury_withdrawals',
      ])
      .optional(),
    status: actionStatus.optional().describe('Status of the action.'),
    page: pageInput,
  }),
  output: z.object({
    url: pageUrlSchema,
    ...pageShape,
    totals: z
      .object({ yes: count, no: count, abstain: count, didNotVote: count })
      .optional()
      .describe('Closed actions since the DRep registered, without filters.'),
    historyUnverified: z
      .boolean()
      .optional()
      .describe('True when votes may be missing from this record.'),
    votes: z.array(
      z.object({
        actionId: z.string(),
        title: z.string().nullable(),
        actionStatus,
        vote: voteSchema,
        votedOn: z.string().nullable(),
        hasRationale: z
          .boolean()
          .describe('The vote links to a rationale. The link is not checked.'),
      }),
    ),
  }),
  async read({ id, ...filters }, api) {
    try {
      return await api.get(['dreps', id, 'gov-actions-votes'], votesResponse, {
        ...filters,
        perPage: PAGE_SIZE,
      });
    } catch (error) {
      // This route answers 503 for a DRep that does not exist, too. The record
      // says 404 then. Any other failure of the record says nothing about the
      // votes, so the first error stands.
      if (error instanceof ToolError && error.code === 'unavailable')
        await drepRecord(id, api).catch((reason: unknown) => {
          if (!(reason instanceof ToolError) || reason.code === 'not_found')
            throw reason;
        });
      throw error;
    }
  },
  project: (raw, { input, pageUrl }) => ({
    url: pageUrl('dreps', input.id, 'votes'),
    ...pageFields(raw),
    totals: raw.totals ?? undefined,
    ...(raw.history === 'unverified' && { historyUnverified: true }),
    votes: raw.data.map((row) => ({
      actionId: row.proposal_id,
      title: row.proposal.title?.trim()
        ? oneLine(row.proposal.title, 45)
        : null,
      actionStatus: row.status,
      vote: votes[row.vote],
      votedOn: row.time_voted?.slice(0, 10) ?? null,
      hasRationale: Boolean(row.rationale?.url),
    })),
  }),
});
