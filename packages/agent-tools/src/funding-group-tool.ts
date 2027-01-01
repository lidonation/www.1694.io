import { z } from 'zod';
import {
  adaAmountSchema,
  cutText,
  cutTextSchema,
  inOneLine,
  lovelaceAsAda,
  oneLine,
  pageUrlSchema,
  slugInput,
} from './fields';
import type { PublicFetcher } from './public-fetcher';
import { directoryRows } from './search';
import { defineTool, roomIn } from './tool';
import { readOrNull, ToolError } from './tool-error';

const GROUPS = 'funding-groups';
const PAGES = 'cardano-mbos-groups';
const PAGE_SIZE = 6;

const count = z.int().nonnegative();
const roundState = z.enum(['not-started', 'open', 'closed', 'ongoing']);
const fundingModel = z.enum(['per-proposal', 'lump-sum', 'not-applicable']);

const groupRow = z.object({
  slug: z.string(),
  name: z.string(),
  aliases: z.array(z.string()),
  kindLabel: z.string(),
  description: z.string(),
  officialUrl: z.string().nullable(),
  fundingModel,
  fundingRole: z.object({ label: z.string() }),
  cycles: z.array(z.object({ slug: z.string() })),
  defaultCycle: z.string().nullable(),
});
type Group = z.output<typeof groupRow>;

const detailResponse = z.object({
  identity: z.object({ entity: z.object({ slug: z.string() }).optional() }),
  correction: z.object({ corrected: z.boolean() }),
  process: z.discriminatedUnion('status', [
    z.object({ status: z.literal('no-process'), reason: z.string() }),
    z.object({ status: z.literal('read-failed') }),
    z.object({
      status: z.enum(['published', 'dates-unconfirmed']),
      mechanism: z.object({ kind: z.string() }).nullable(),
      cycles: z.array(
        z.object({
          slug: z.string(),
          label: z.string(),
          round: z.enum(['vote', 'grant', 'record']),
          state: roundState,
          startDate: z.string(),
          endDate: z.string(),
          stale: z.boolean(),
        }),
      ),
      selectedCycle: z.string().nullable(),
    }),
  ]),
});
type Detail = z.output<typeof detailResponse>;

/** A figure of a round: known, not known, or not readable now. */
const cycleFigure = <Value extends z.ZodType>(value: Value) =>
  z.union([
    z.object({
      state: z.enum(['measured', 'reported']),
      source: z.object({ name: z.string(), readAt: z.string() }),
      value,
    }),
    z.object({ state: z.enum(['not published', 'not imported', 'failed']) }),
  ]);
type CycleFigure =
  | {
      state: 'measured' | 'reported';
      source: { name: string; readAt: string };
      value: unknown;
    }
  | { state: 'not published' | 'not imported' | 'failed' };

const amount = cycleFigure(lovelaceAsAda);
const number = cycleFigure(count);
const returned = cycleFigure(
  z.object({ amount: lovelaceAsAda }).transform((one) => one.amount),
);

/** The figures of a round, by the names the result gives them. */
const summaryResponse = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('open-per-proposal'),
    cards: z
      .object({
        submissions: z.object({ count: number, requested: amount }),
        currentStep: cycleFigure(
          z.object({ key: z.string(), endsAt: z.string() }),
        ),
        poll: cycleFigure(
          z.object({ aboveThreshold: count, threshold: z.number() }),
        ),
        requestLimit: z.object({ limit: amount }),
      })
      .transform(({ submissions, currentStep, poll, requestLimit }) => ({
        submitted: submissions.count,
        requestedAda: submissions.requested,
        requestLimitAda: requestLimit.limit,
        currentStep,
        poll,
      })),
  }),
  z.object({
    kind: z.literal('closed-per-proposal'),
    cards: z
      .object({
        reachedChain: z.object({ linked: number, submitted: number }),
        governanceOutcome: cycleFigure(
          z.object({ enacted: count, notRatified: count, inVoting: count }),
        ),
        awardedAndDistributed: z.object({ awarded: amount, paid: amount }),
        returnedToTreasury: returned,
      })
      .transform((cards) => ({
        submitted: cards.reachedChain.submitted,
        onChain: cards.reachedChain.linked,
        outcome: cards.governanceOutcome,
        awardedAda: cards.awardedAndDistributed.awarded,
        distributedAda: cards.awardedAndDistributed.paid,
        returnedAda: cards.returnedToTreasury,
      })),
  }),
  z.object({
    kind: z.literal('lump-sum'),
    cards: z
      .object({
        lumpSum: z.object({
          received: amount,
          action: cycleFigure(z.object({ id: z.string() })),
        }),
        awards: z.object({ made: number, applications: number }),
        distribution: z.object({ distributed: amount }),
        returnedToTreasury: returned,
      })
      .transform((cards) => ({
        receivedAda: cards.lumpSum.received,
        action: cards.lumpSum.action,
        applications: cards.awards.applications,
        awardsMade: cards.awards.made,
        distributedAda: cards.distribution.distributed,
        returnedAda: cards.returnedToTreasury,
      })),
  }),
  z.object({
    kind: z.literal('historical-record'),
    cards: z
      .object({
        pot: z.enum(['treasury', 'reserves']),
        paid: amount,
        withdrawals: number,
      })
      // The reserves are not the treasury, so the two never share a name.
      .transform(({ pot, paid, withdrawals }) => ({
        [pot === 'treasury' ? 'withdrawnAda' : 'paidFromReservesAda']: paid,
        withdrawals,
      })),
  }),
]);
type Summary = z.output<typeof summaryResponse>;

const figuresShape = z.object({
  submitted: count.optional().describe('Proposals submitted.'),
  requestedAda: adaAmountSchema.optional(),
  requestLimitAda: adaAmountSchema.optional(),
  currentStep: z.object({ key: z.string(), endsAt: z.string() }).optional(),
  poll: z
    .object({ aboveThreshold: count, threshold: z.number() })
    .optional()
    .describe('Proposals that reached the Yes share asked for, in percent.'),
  onChain: count
    .optional()
    .describe('Proposals that became governance actions.'),
  outcome: z
    .object({ enacted: count, notRatified: count, inVoting: count })
    .optional(),
  receivedAda: adaAmountSchema
    .optional()
    .describe('The lump sum the group received from the treasury.'),
  action: z
    .object({ id: z.string() })
    .optional()
    .describe('The governance action that paid the lump sum.'),
  applications: count.optional(),
  awardsMade: count.optional(),
  awardedAda: adaAmountSchema.optional(),
  distributedAda: adaAmountSchema.optional().describe('Paid out so far.'),
  returnedAda: adaAmountSchema
    .optional()
    .describe('Given back to the treasury.'),
  withdrawnAda: adaAmountSchema
    .optional()
    .describe('Paid from the treasury before governance, with no vote.'),
  paidFromReservesAda: adaAmountSchema
    .optional()
    .describe('Paid from the reserves, not from the treasury.'),
  withdrawals: count.optional().describe('Payments made before governance.'),
});
const figureName = figuresShape.keyof();
type FigureName = z.output<typeof figureName>;

/** Sorts a round's figures by what is known about each. */
function sortFigures(summary: Summary) {
  const figures: Partial<Record<FigureName, unknown>> = {};
  const unknown: FigureName[] = [];
  const failed: FigureName[] = [];
  const sources = new Map<
    string,
    { name: string; readAt: string; basis: 'measured' | 'reported' }
  >();
  for (const [name, figure] of Object.entries(summary.cards) as [
    FigureName,
    CycleFigure,
  ][]) {
    if (!('value' in figure)) {
      (figure.state === 'failed' ? failed : unknown).push(name);
      continue;
    }
    figures[name] = figure.value;
    const source = {
      name: oneLine(figure.source.name, 60),
      readAt: figure.source.readAt.slice(0, 10),
      basis: figure.state,
    };
    sources.set(JSON.stringify(source), source);
  }
  return {
    figures: figures as z.input<typeof figuresShape>,
    unknown,
    failed,
    sources: [...sources.values()],
  };
}

const named = (known: string, given: string) =>
  known.toLowerCase() === given.toLowerCase();

function findGroup(groups: readonly Group[], given: string): Group {
  const found = groups.find(({ slug, name, aliases }) =>
    [slug, name, ...aliases].some((known) => named(known, given)),
  );
  if (found) return found;
  const known = groups.map(({ slug }) => slug).join(', ');
  throw new ToolError(
    'invalid_input',
    undefined,
    oneLine(`No such group. Known: ${known}.`, 400),
  );
}

/** The API answers an unknown round with the default one, so it is refused. */
function refuseUnknownRound({ correction, process }: Detail, group: Group) {
  // It does not say so when it could not read the rounds.
  if (process.status === 'read-failed') throw new ToolError('unavailable');
  if (!correction.corrected) return;
  const known =
    'cycles' in process ? process.cycles.map(({ slug }) => slug) : [];
  throw new ToolError(
    'invalid_input',
    undefined,
    oneLine(
      known.length
        ? `No such round of ${group.slug}. Known: ${known.join(', ')}.`
        : `1694.io has no confirmed rounds of ${group.slug}.`,
      400,
    ),
  );
}

async function readGroup(group: Group, round: string, api: PublicFetcher) {
  const detail = await api.get([GROUPS, group.slug], detailResponse, {
    cycle: round || undefined,
  });
  if (round) refuseUnknownRound(detail, group);
  const { process } = detail;
  const selected =
    'cycles' in process
      ? process.cycles.find(({ slug }) => slug === process.selectedCycle)
      : undefined;
  const summary =
    selected &&
    (await readOrNull(
      api.get(
        [GROUPS, group.slug, 'cycles', selected.slug, 'summary'],
        summaryResponse,
      ),
    ));
  return { group, detail, selected, summary };
}

export const getFundingGroup = defineTool({
  name: 'get_funding_group',
  description:
    'Describes one member-based organisation, DAO or group that runs Cardano funding, such as Intersect: how it decides, its funding rounds, and the ada awarded, paid out and returned in one round. Without a round it takes the main one. Without a group it lists the groups. Use list_budget_proposals for the proposals of a round.',
  annotations: { readOnly: true, untrustedContent: true },
  input: z.object({
    group: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional()
      .describe('Its name, or the last part of the address of its page.'),
    round: slugInput
      .optional()
      .describe('A round of this group, such as cardano-budget-2026.'),
    page: z
      .int()
      .min(1)
      .max(1000)
      .default(1)
      .describe('Page of the list of groups.'),
  }),
  output: z.object({
    url: pageUrlSchema,
    total: count.optional().describe('Groups on all pages.'),
    page: count.optional(),
    pages: count.optional(),
    groups: z
      .array(
        z.object({
          group: z
            .string()
            .describe(
              'Its page is at /cardano-mbos-groups/{group}, after the language in the address.',
            ),
          name: z.string(),
          kind: z.string(),
          role: z.string(),
          fundingModel,
          rounds: count,
          mainRound: z.string().optional(),
        }),
      )
      .optional(),
    group: z.string().optional().describe('As list_budget_proposals takes it.'),
    name: z.string().optional(),
    kind: z.string().optional(),
    role: z.string().optional().describe('Its confirmed role in funding.'),
    website: z.string().optional(),
    entity: z.string().optional().describe('The same one, for get_entity.'),
    fundingModel: fundingModel.optional(),
    decidedBy: z
      .string()
      .optional()
      .describe(
        'How it decides, such as drep-poll. A round of type grant can differ.',
      ),
    rounds: z
      .array(z.object({ round: z.string(), state: roundState }))
      .optional()
      .describe('Rounds with confirmed dates.'),
    roundsLeftOut: count
      .optional()
      .describe('Rounds there was no room for. The page has them all.'),
    noRounds: z.string().optional().describe('Why it has none.'),
    round: z
      .object({
        round: z.string(),
        label: z.string(),
        type: z.enum(['vote', 'grant', 'record']),
        start: z.string(),
        end: z.string(),
        stale: z
          .literal(true)
          .optional()
          .describe('The record of this open round is overdue for an update.'),
        figures: figuresShape.optional(),
        notKnown: z
          .array(figureName)
          .optional()
          .describe('Figures nobody published or 1694.io did not import.'),
        sources: z
          .array(
            z.object({
              name: z.string(),
              readAt: z.string(),
              basis: z.enum(['measured', 'reported']),
            }),
          )
          .optional()
          .describe(
            'Where 1694.io copied the figures from, and when. They can be older than chain data.',
          ),
      })
      .optional(),
    unavailable: z
      .array(z.enum(['rounds', 'figures', ...figureName.options]))
      .optional()
      .describe('Parts that could not be read now. They may exist.'),
    description: cutTextSchema.optional(),
  }),
  async read({ group, round }, api) {
    if (!group && round)
      throw new ToolError(
        'invalid_input',
        undefined,
        'Name the group of this round too.',
      );
    const groups = await api.get([GROUPS], directoryRows(groupRow));
    return {
      groups,
      one:
        group && (await readGroup(findGroup(groups, group), round ?? '', api)),
    };
  },
  project({ groups, one }, { input: { page }, pageUrl }) {
    const common = (group: Group, nameLimit: number) => ({
      group: group.slug,
      name: oneLine(group.name, nameLimit),
      kind: oneLine(group.kindLabel, 40),
      role: oneLine(group.fundingRole.label, 30),
      fundingModel: group.fundingModel,
    });
    if (!one) {
      const start = (page - 1) * PAGE_SIZE;
      const rows = groups.slice(start, start + PAGE_SIZE);
      const result = (nameLimit: number) => ({
        url: pageUrl(PAGES),
        total: groups.length,
        page,
        pages: Math.ceil(groups.length / PAGE_SIZE),
        groups: rows.map((group) => ({
          ...common(group, nameLimit),
          rounds: group.cycles.length,
          mainRound: group.defaultCycle ?? undefined,
        })),
      });
      // Names share the room that is left, so a full page always fits.
      const room = Math.floor(roomIn(result(0)) / Math.max(rows.length, 1));
      return result(Math.min(room, 40));
    }

    const { group, detail, selected, summary } = one;
    const { process } = detail;
    const mechanism =
      'mechanism' in process ? process.mechanism?.kind : undefined;
    const sorted = summary && sortFigures(summary);
    const unavailable = [
      ...(process.status === 'read-failed' ? (['rounds'] as const) : []),
      ...(selected && !summary ? (['figures'] as const) : []),
      ...(sorted?.failed ?? []),
    ];
    const noRounds = {
      'no-process': 'reason' in process ? oneLine(process.reason, 200) : '',
      'dates-unconfirmed': 'The dates of its rounds are not confirmed.',
      published: undefined,
      'read-failed': undefined,
    }[process.status];
    const rounds =
      'cycles' in process
        ? process.cycles.map(({ slug, state }) => ({ round: slug, state }))
        : undefined;
    const resultWith = (shown: number) => ({
      url: `${pageUrl(PAGES, group.slug)}${
        selected ? `?${new URLSearchParams({ cycle: selected.slug })}` : ''
      }`,
      ...common(group, 60),
      website: group.officialUrl ?? undefined,
      entity: detail.identity.entity?.slug,
      decidedBy: mechanism === 'none-published' ? undefined : mechanism,
      rounds: rounds?.slice(0, shown),
      roundsLeftOut: rounds && (rounds.length - shown || undefined),
      noRounds,
      round: selected && {
        round: selected.slug,
        label: oneLine(selected.label, 60),
        type: selected.round,
        start: selected.startDate,
        end: selected.endDate,
        // As on the page, which warns about an open round only.
        stale: (selected.state === 'open' && selected.stale) || undefined,
        figures: sorted?.figures,
        notKnown: sorted?.unknown.length ? sorted.unknown : undefined,
        sources: sorted?.sources.length ? sorted.sources : undefined,
      },
      unavailable: unavailable.length ? unavailable : undefined,
    });
    // The chosen round and its figures matter more than the list of the others.
    let shown = rounds?.length ?? 0;
    while (shown > 0 && roomIn(resultWith(shown)) < 0) shown -= 1;
    const result = resultWith(shown);
    const room = roomIn({ ...result, description: { text: '', cut: false } });
    return room < 40
      ? result
      : {
          ...result,
          description: cutText(inOneLine(group.description), room),
        };
  },
});
