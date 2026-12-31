import { z } from 'zod';
import {
  adaAmountSchema,
  adaDecimal,
  cutText,
  cutTextSchema,
  inOneLine,
  lovelaceAsAda,
  oneLine,
  pageUrlSchema,
  slugInput,
} from './fields';
import { pageInput, pageShape } from './paging';
import type { PublicFetcher } from './public-fetcher';
import { directoryRows } from './search';
import { defineTool, roomIn } from './tool';
import { readOrNull, ToolError } from './tool-error';

/** The API always sends this many rows; a result has room for a third of them. */
const API_PAGE_SIZE = 12;
const PAGE_SIZE = 4;
const PAGES_PER_READ = API_PAGE_SIZE / PAGE_SIZE;

const LIST = 'actions-proposals';
const PAGES = 'cardano-governance-proposals';

const annotations = { readOnly: true, untrustedContent: true } as const;
const count = z.int().nonnegative();
const text = z.string().nullish();
const percent = z.number().min(0).max(100);

/** A figure the API knows, or null with the reason it does not. */
const figure = z.union([
  z.object({ value: adaDecimal }).transform(({ value }) => value),
  z
    .object({
      availability: z.enum(['not published', 'not imported', 'not applicable']),
    })
    .transform(() => null),
]);

const kindSource = z.enum(['proposal', 'award', 'programme', 'grant']);
const kindShape = kindSource
  .exclude(['proposal'])
  .optional()
  .describe('Absent for an ordinary proposal.');
const kindOf = (kind: z.output<typeof kindSource>) =>
  kind === 'proposal' ? undefined : kind;

const roundState = z.enum(['not-started', 'open', 'closed', 'ongoing']);

const freshnessSource = z.object({
  basis: z.enum(['upstream-sync', 'final-snapshot', 'manual-cycle-flag']),
  readAt: text,
  final: z.boolean(),
  stale: z.boolean().nullish(),
});
const freshnessShape = z
  .object({
    source: z.string(),
    readAt: z.string().nullable(),
    final: z.boolean().describe('True when the copy no longer changes.'),
    stale: z.boolean().optional().describe('True when the copy is overdue.'),
  })
  .describe(
    'Where 1694.io copied this round from, and when. It is not read from the chain and can be older than chain data.',
  );
const freshnessFields = (
  raw: z.output<typeof freshnessSource>,
): z.output<typeof freshnessShape> => ({
  source:
    raw.basis === 'upstream-sync'
      ? 'Intersect and Ekklesia'
      : 'Records kept by 1694.io',
  readAt: raw.readAt ?? null,
  final: raw.final,
  stale: raw.stale ?? undefined,
});
const readFreshness = (
  api: PublicFetcher,
  round: { group?: string; cycle?: string },
) => api.get([LIST, 'freshness'], freshnessSource, round);

const listResponse = z.object({
  group: z.string(),
  cycle: text,
  corrections: z.object({ group: text, cycle: text }),
  cardContext: z.object({ cycleState: roundState.nullish() }),
  total: count,
  per_page: z.literal(API_PAGE_SIZE),
  data: z.array(
    z.object({
      id: z.string(),
      kind: kindSource,
      title: z.string(),
      vendor: z.object({ value: z.string() }).nullable(),
      requested: figure,
      awarded: figure,
      action: z.object({ status: z.string() }).nullable(),
      upstream: z.object({ withdrawn: z.boolean() }).optional(),
      upstreamPoll: z
        .object({ yesShare: percent.nullable(), responses: count })
        .nullish(),
      poll: z.object({ yesShare: percent, responses: count }).nullable(),
      commentsCount: count.nullish(),
    }),
  ),
});

const groupsResponse = directoryRows(
  z.object({
    slug: z.string(),
    fundingModel: text,
    cycles: z.array(z.object({ slug: z.string() })),
  }),
);

/** The funding model of a group without a process of its own. */
const NO_FUNDING = 'not-applicable';

/**
 * The API answers an unknown group or round with the default one. That would
 * look like the answer to the question, so it is refused with the right names.
 */
async function refuseUnknownRound(
  raw: z.output<typeof listResponse>,
  api: PublicFetcher,
): Promise<void> {
  const { group, cycle } = raw.corrections;
  if (!group && !cycle) return;
  const groups = await readOrNull(api.get(['funding-groups'], groupsResponse));
  const known = group
    ? groups?.filter(
        // A record of past payments has rounds all the same, so the API takes it.
        ({ fundingModel, cycles }) =>
          fundingModel !== NO_FUNDING || cycles.length,
      )
    : groups?.find(({ slug }) => slug === raw.group)?.cycles;
  const refusal = group ? 'No such group.' : `No such round of ${raw.group}.`;
  const names = known?.map(({ slug }) => slug).join(', ');
  throw new ToolError(
    'invalid_input',
    undefined,
    oneLine(names ? `${refusal} Known: ${names}.` : refusal, 400),
  );
}

/**
 * The input is checked before the API sees it, so the API refuses it for one of
 * two reasons. "The input is not valid" would not say what to change.
 */
function explainRefusal(error: unknown): never {
  if (error instanceof ToolError && error.code === 'invalid_input')
    throw new ToolError(
      'invalid_input',
      undefined,
      'This group has no funding rounds, or no DRep poll to sort by. Try another group, or another sort than yes_share and responses.',
    );
  throw error;
}

const groupShape = z
  .string()
  .describe('The group, as list_budget_proposals takes it.');

const sorts = {
  updated: 'updatedAt',
  requested_ada: 'budget',
  yes_share: 'pollYesShare',
  responses: 'pollResponses',
  comments: 'conversationRate',
} as const;

export const listBudgetProposals = defineTool({
  name: 'list_budget_proposals',
  description:
    'Lists the off-chain budget proposals and grants of one Cardano funding round, four per page, with the requested ada, the DRep poll result and the number of comments. Without a round it lists the current round of Intersect. An unknown round is refused with the names of the known ones. Governance actions are a different list. A proposal has its page at /cardano-governance-proposals/{id}, after the language in the address, with a # in the ID written as %23.',
  annotations,
  input: z.object({
    query: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .optional()
      .describe('Part of a title or of the name of who proposed it.'),
    group: slugInput
      .default('intersect')
      .describe('The organisation that runs the round.'),
    round: slugInput
      .optional()
      .describe('Such as cardano-budget-2026 or 2025-cardano-budget.'),
    onChain: z
      .boolean()
      .optional()
      .describe('Only proposals with, or without, a governance action.'),
    sort: z
      .enum(['updated', 'requested_ada', 'yes_share', 'responses', 'comments'])
      .default('updated')
      .describe('Newest or highest first.'),
    page: pageInput,
  }),
  output: z.object({
    url: pageUrlSchema,
    group: groupShape,
    round: z
      .string()
      .nullable()
      .describe('Null when the group has no funding round.'),
    roundState: roundState.optional(),
    ...pageShape,
    freshness: freshnessShape,
    proposals: z.array(
      z.object({
        id: z.string(),
        kind: kindShape,
        title: z.string(),
        proposedBy: z.string().optional(),
        requestedAda: adaAmountSchema
          .optional()
          .describe('Absent when it is not known.'),
        awardedAda: adaAmountSchema
          .optional()
          .describe('Given when no requested amount is known.'),
        withdrawn: z.literal(true).optional(),
        actionStatus: z
          .string()
          .optional()
          .describe('Status of its governance action, when it has one.'),
        poll: z
          .object({
            yesSharePercent: percent
              .nullable()
              .describe('Yes voting power, out of Yes and No.'),
            responses: count,
          })
          .nullable()
          .describe('Null when it has no poll.'),
        comments: count
          .nullable()
          .describe('Null when 1694.io has no number for it.'),
      }),
    ),
  }),
  async read({ query, group, round, onChain, sort, page }, api) {
    const scope = { group, cycle: round };
    const [list, freshness] = await Promise.all([
      api.get([LIST], listResponse, {
        ...scope,
        search: query,
        onchain:
          onChain === undefined ? undefined : `${onChain ? '' : 'not-'}linked`,
        sort: sorts[sort],
        page: Math.ceil(page / PAGES_PER_READ),
      }),
      readFreshness(api, scope),
    ]).catch(explainRefusal);
    await refuseUnknownRound(list, api);
    return { list, freshness };
  },
  project({ list, freshness }, { input, pageUrl }) {
    const start = ((input.page - 1) % PAGES_PER_READ) * PAGE_SIZE;
    const rows = list.data.slice(start, start + PAGE_SIZE);
    const scope = new URLSearchParams({
      group: list.group,
      ...(list.cycle && { cycle: list.cycle }),
    });
    const result = (titleLimit: number, nameLimit: number) => ({
      url: `${pageUrl(PAGES)}?${scope}`,
      group: list.group,
      round: list.cycle ?? null,
      roundState: list.cardContext.cycleState ?? undefined,
      total: list.total,
      page: input.page,
      pages: Math.ceil(list.total / PAGE_SIZE),
      freshness: freshnessFields(freshness),
      proposals: rows.map((row) => {
        const poll = row.upstreamPoll ?? row.poll;
        return {
          id: row.id,
          kind: kindOf(row.kind),
          title: oneLine(row.title, titleLimit),
          proposedBy: row.vendor
            ? oneLine(row.vendor.value, nameLimit)
            : undefined,
          requestedAda: row.requested ?? undefined,
          awardedAda: row.requested ? undefined : (row.awarded ?? undefined),
          withdrawn: row.upstream?.withdrawn || undefined,
          actionStatus: row.action ? oneLine(row.action.status, 20) : undefined,
          poll: poll && {
            yesSharePercent: poll.yesShare,
            responses: poll.responses,
          },
          comments: row.commentsCount ?? null,
        };
      }),
    });
    // Titles and names share the room that is left, so a full page always fits.
    const room = Math.floor(roomIn(result(0, 0)) / Math.max(rows.length, 1));
    const nameLimit = Math.min(Math.floor(room / 3), 30);
    return result(Math.min(room - nameLimit, 100), nameLimit);
  },
});

const side = z.object({
  count,
  powerAda: adaDecimal.nullable(),
  unknownPowerCount: count,
  sharePercent: z.coerce.number().min(0).max(100).nullable(),
});
const govtoolTally = z.object({
  state: z.enum(['live', 'final', 'pending']),
  yes: side,
  no: side,
});
const ballotTally = z.object({
  source: z.literal('ekklesia'),
  state: z.enum(['live', 'certified']),
  historicalFinal: z.boolean(),
  certifiedAt: text,
  options: z.array(
    z.object({
      label: z.enum(['Yes', 'No', 'Abstain']),
      count,
      votingPower: lovelaceAsAda,
    }),
  ),
  threshold: z.object({ percent, met: z.boolean().nullable() }).nullable(),
});

const memberOutcome = z.enum([
  'paid',
  'no-funds-left',
  'not-passed',
  'not-paid',
]);

const agreementCurrency = z.enum(['ADA', 'USDM']);

const recordResponse = z.object({
  record: z.object({
    id: z.string(),
    kind: kindSource,
    title: z.string(),
    group: z.object({ slug: z.string() }),
    cycle: z.object({ slug: z.string(), state: roundState }),
    steps: z.array(z.object({ label: z.string(), state: z.string() })),
    // An award has a reason here instead of a name.
    vendor: z.object({ value: text }).nullable(),
    requested: figure,
    awarded: figure,
    paid: figure,
    poll: z.object({ proposalId: text }).nullable(),
    upstreamPoll: z.object({ yesShare: percent.nullable() }).nullish(),
    ekklesiaId: text,
    action: z
      .object({
        id: z.string(),
        title: text,
        status: text,
        availability: text,
      })
      .nullable(),
    upstreamText: z
      .object({ summary: text, viewUrl: z.string(), withdrawn: z.boolean() })
      .optional(),
    grant: z
      .object({ scope: text, source: z.object({ url: z.string() }) })
      .nullish(),
    memberRequest: z
      .object({
        summary: text,
        usd: z.number().positive(),
        votes: z.object({ yes: count, no: count, abstain: count }),
        outcome: memberOutcome,
        source: z.object({ url: z.string() }),
      })
      .nullish(),
    agreement: z
      .object({
        summary: text,
        currency: agreementCurrency,
        total: z.number().positive().nullable(),
        payments: z
          .array(z.object({ amount: z.number(), paidOn: z.string() }))
          .min(1),
        source: z.object({ url: z.string() }),
      })
      .nullish(),
  }),
});
type ProposalRecord = z.output<typeof recordResponse>['record'];

function agreementFields({
  currency,
  total,
  payments,
}: NonNullable<ProposalRecord['agreement']>) {
  return {
    currency,
    agreed: total ?? undefined,
    paid:
      Math.round(payments.reduce((sum, { amount }) => sum + amount, 0) * 100) /
      100,
    payments: payments.length,
    lastPaidOn: payments
      .map(({ paidOn }) => paidOn)
      .sort()
      .at(-1)!,
  };
}

const voteShape = z.object({
  votes: count,
  powerAda: adaAmountSchema
    .nullable()
    .describe('Voting power. Null when not known.'),
  unknownPower: count
    .optional()
    .describe('Votes whose power is not known and not counted.'),
});
const pollShape = z.object({
  source: z
    .enum(['ekklesia_ballot', 'govtool_poll'])
    .describe('Ekklesia holds the budget ballot of a round.'),
  state: z
    .enum(['open', 'closed', 'final', 'certified'])
    .describe(
      'Open: the numbers can change. Closed: the vote has ended and there is no final result yet. Certified: a final result that Ekklesia certified.',
    ),
  certifiedOn: z.string().optional(),
  yesSharePercent: percent
    .nullable()
    .describe('Yes voting power, out of Yes and No.'),
  thresholdPercent: percent
    .optional()
    .describe('The Yes share this round asks for.'),
  thresholdMet: z.boolean().optional(),
  yes: voteShape,
  no: voteShape,
  abstain: voteShape.optional(),
});
type Poll = z.output<typeof pollShape>;

const readListPage = (record: ProposalRecord, api: PublicFetcher) =>
  api.get([LIST], listResponse, {
    group: record.group.slug,
    cycle: record.cycle.slug,
    search: record.title,
  });

async function readBallot(
  { ekklesiaId, upstreamPoll, cycle }: ProposalRecord,
  api: PublicFetcher,
): Promise<Poll | null> {
  if (!upstreamPoll) return null;
  // The record says that there is a result, but not where to read it.
  if (!ekklesiaId) throw new ToolError('unavailable');
  const tally = await api.get([LIST, ekklesiaId, 'poll', 'tally'], ballotTally);
  const votes = (label: 'Yes' | 'No' | 'Abstain') => {
    const option = tally.options.find((one) => one.label === label);
    if (!option) throw new ToolError('malformed_response');
    return { votes: option.count, powerAda: option.votingPower };
  };
  const running = cycle.state === 'closed' ? 'closed' : 'open';
  const uncertified = tally.historicalFinal ? 'final' : running;
  return {
    source: 'ekklesia_ballot',
    state: tally.state === 'certified' ? 'certified' : uncertified,
    certifiedOn: tally.certifiedAt?.slice(0, 10),
    yesSharePercent: upstreamPoll.yesShare,
    thresholdPercent: tally.threshold?.percent,
    thresholdMet: tally.threshold?.met ?? undefined,
    yes: votes('Yes'),
    no: votes('No'),
    abstain: votes('Abstain'),
  };
}

const pollStates = { live: 'open', pending: 'closed', final: 'final' } as const;

async function readPoll(
  { poll, cycle }: ProposalRecord,
  api: PublicFetcher,
): Promise<Poll | null> {
  if (!poll) return null;
  if (!poll.proposalId) throw new ToolError('unavailable');
  const path = [LIST, poll.proposalId, 'poll', 'tally'];
  const tally = await api.get(path, govtoolTally).catch((error: unknown) => {
    if (error instanceof ToolError && error.code === 'not_found') return null;
    throw error;
  });
  if (!tally) return null;
  // The proposal's page does not trust such a tally either.
  const contradicted = cycle.state === 'closed' ? 'live' : 'final';
  if (tally.state === contradicted) throw new ToolError('malformed_response');
  const votes = ({ count, powerAda, unknownPowerCount }: typeof tally.yes) => ({
    votes: count,
    powerAda,
    unknownPower: unknownPowerCount || undefined,
  });
  return {
    source: 'govtool_poll',
    state: pollStates[tally.state],
    yesSharePercent:
      tally.yes.sharePercent === null
        ? null
        : Math.round(tally.yes.sharePercent * 100) / 100,
    yes: votes(tally.yes),
    no: votes(tally.no),
  };
}

/** The record of a proposal, as the fields that `response` names. */
export function readBudgetRecord<Schema extends z.ZodType>(
  id: string,
  response: Schema,
  api: PublicFetcher,
) {
  // An on-chain reference is written with %23 in an address.
  const reference = id.replace(/%23(?=\d+$)/, '#');
  return api
    .get([LIST, 'records', reference], response)
    .catch((error: unknown) => {
      const missing = error instanceof ToolError && error.code === 'not_found';
      if (!missing || !/^\d{1,15}$/.test(reference)) throw error;
      throw new ToolError(
        'invalid_input',
        undefined,
        'This is a GovTool number, and 1694.io has no record under it. Use search to find the proposal by name.',
      );
    });
}

export const getBudgetProposal = defineTool({
  name: 'get_budget_proposal',
  description:
    'Describes one off-chain Cardano budget proposal or grant: who proposed it, the requested and awarded ada, how far it got, the DRep poll or budget ballot result with voting power, its governance action, the number of comments and its summary. Use search or list_budget_proposals to find the ID. Voters are not listed.',
  annotations,
  input: z.object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe('Proposal ID. The address of its page ends in it.'),
  }),
  output: z.object({
    url: pageUrlSchema,
    id: z.string(),
    kind: kindShape,
    title: z.string(),
    proposedBy: z.string().optional(),
    group: groupShape,
    round: z.string(),
    roundState,
    step: z.string().optional().describe('The step of the round it reached.'),
    withdrawn: z.literal(true).optional(),
    requestedAda: adaAmountSchema
      .optional()
      .describe('Any amount is absent when it is not known.'),
    awardedAda: adaAmountSchema
      .optional()
      .describe(
        'Zero when its governance action was not enacted, or its DAO did not pay it.',
      ),
    paidAda: adaAmountSchema.optional(),
    memberVote: z
      .object({
        requestedUsd: z.number(),
        yes: count,
        no: count,
        abstain: count,
        outcome: memberOutcome.describe(
          'no-funds-left: it passed, but the money of the round was used up. not-paid: it passed, but the payout left it out and no reason was found.',
        ),
      })
      .optional()
      .describe(
        'Only for a request to a DAO whose members vote on it: one member, one vote.',
      ),
    agreement: z
      .object({
        currency: agreementCurrency.describe(
          'USDM is a US dollar token. Its amounts are not in ada.',
        ),
        agreed: z
          .number()
          .optional()
          .describe('The full price. Absent when no total was found.'),
        paid: z.number(),
        payments: count,
        lastPaidOn: z.string(),
      })
      .optional()
      .describe(
        'Only for a contributor that a group pays from a treasury withdrawal it already has.',
      ),
    action: z
      .object({ id: z.string(), status: z.string().optional() })
      .optional()
      .describe(
        'Its governance action on chain. Its page is at /cardano-governance-actions/{id}, after the language in the address.',
      ),
    polls: z
      .array(pollShape)
      .describe('Empty when it has no poll and no ballot result.'),
    comments: count
      .nullable()
      .describe('Null when 1694.io has no number for it.'),
    freshness: freshnessShape,
    sourceUrl: z
      .url()
      .optional()
      .describe('Where the proposal or grant was published, on another site.'),
    summary: cutTextSchema.optional(),
    unavailable: z
      .array(z.enum(['action', 'polls', 'comments']))
      .optional()
      .describe('Parts that could not be read now. They may exist.'),
  }),
  async read({ id }, api) {
    const { record } = await readBudgetRecord(id, recordResponse, api);
    const [freshness, listed, ballot, poll] = await Promise.all([
      readFreshness(api, {
        group: record.group.slug,
        cycle: record.cycle.slug,
      }),
      readOrNull(readListPage(record, api)),
      readOrNull(readBallot(record, api).then((found) => ({ found }))),
      readOrNull(readPoll(record, api).then((found) => ({ found }))),
    ]);
    // Only the list has the number of comments.
    const row = listed?.data.find((one) => one.id === record.id);
    return { record, freshness, row, ballot, poll };
  },
  project({ record, freshness, row, ballot, poll }, { pageUrl }) {
    const { action, upstreamText, memberRequest, agreement } = record;
    const summary =
      upstreamText?.summary ??
      record.grant?.scope ??
      memberRequest?.summary ??
      agreement?.summary;
    const reached = record.steps.filter(({ state }) => state !== 'not reached');
    const unavailable = [
      ...(action?.availability === 'unavailable' ? (['action'] as const) : []),
      ...(ballot && poll ? [] : (['polls'] as const)),
      ...(row ? [] : (['comments'] as const)),
    ];
    const result = {
      url: pageUrl(PAGES, record.id),
      id: record.id,
      kind: kindOf(record.kind),
      title: oneLine(action?.title?.trim() || record.title, 120),
      proposedBy: record.vendor?.value
        ? oneLine(record.vendor.value, 60)
        : undefined,
      group: record.group.slug,
      round: record.cycle.slug,
      roundState: record.cycle.state,
      step: reached.length
        ? oneLine(reached[reached.length - 1].label, 60)
        : undefined,
      withdrawn: upstreamText?.withdrawn || undefined,
      requestedAda: record.requested ?? undefined,
      awardedAda: record.awarded ?? undefined,
      paidAda: record.paid ?? undefined,
      memberVote: memberRequest
        ? {
            requestedUsd: memberRequest.usd,
            ...memberRequest.votes,
            outcome: memberRequest.outcome,
          }
        : undefined,
      agreement: agreement ? agreementFields(agreement) : undefined,
      action: action
        ? { id: action.id, status: action.status ?? undefined }
        : undefined,
      polls: [ballot?.found, poll?.found].filter((one) => !!one),
      comments: row?.commentsCount ?? null,
      freshness: freshnessFields(freshness),
      sourceUrl:
        upstreamText?.viewUrl ??
        record.grant?.source.url ??
        memberRequest?.source.url ??
        agreement?.source.url,
      unavailable: unavailable.length ? unavailable : undefined,
    };
    if (!summary?.trim()) return result;
    const room = roomIn({ ...result, summary: { text: '', cut: false } });
    return {
      ...result,
      summary: cutText(inOneLine(summary), room),
    };
  },
});
