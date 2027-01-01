import { z } from 'zod';
import { automaticId, drepIdInput } from './drep-tools';
import {
  adaAmountSchema,
  adaDecimal,
  lovelaceAsAda,
  oneLine,
  pageUrlSchema,
} from './fields';
import { actionIdInput } from './governance-action-tools';
import type { PublicFetcher } from './public-fetcher';
import { defineTool, MAX_RESULT_CHARACTERS } from './tool';
import { ToolError } from './tool-error';

const count = z.int().nonnegative();

/** Most events in a result; long ones leave room for fewer. */
const MAX_EVENTS = 7;

/** The API's name for each kind an agent can ask for. */
const categories = {
  votes: 'va',
  delegations: 'd',
  notes: 'n',
  surveys: 'p',
  budget_ballots: 'b',
} as const;

const kinds = {
  vote: 'vote',
  note: 'note',
  delegation: 'delegation',
  poll_published: 'survey_published',
  poll_response: 'survey_response',
  treasury_donation: 'treasury_donation',
  budget_ballot_vote: 'budget_ballot',
  treasury_movement: 'treasury_movement',
  treasury_before_governance: 'before_governance',
} as const;

/** What a treasury contract can do in the feed. */
const treasuryEvents = [
  'paid',
  'paused',
  'resumed',
  'returned',
  'sent_out',
] as const;

const second = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/)
  .transform((time) => time.replace(/\.\d+/, ''));

const activityResponse = z.object({
  chainEpoch: count.nullish(),
  nextCursor: z.string().nullable(),
  unavailable: z.array(z.literal('delegations')).nullish(),
  epochs: z.array(z.object({ epoch: count, count })).nullish(),
  items: z.array(
    z.object({
      kind: z.enum(Object.keys(kinds) as (keyof typeof kinds)[]),
      id: z.string(),
      cursor: z.string(),
      timestamp: second,
      drep: z
        .object({ id: z.string(), name: z.string().nullable() })
        .nullable(),
      vote: z.enum(['yes', 'no', 'abstain']).optional(),
      action: z
        .object({ id: z.string(), title: z.string().nullable() })
        .optional(),
      // The address behind it is never passed on, only that there is one.
      rationale: z.looseObject({}).nullish(),
      poll: z
        .object({
          txHash: z.string().regex(/^[0-9a-f]{64}$/),
          index: count,
          title: z.string(),
        })
        .optional(),
      ballot: z
        .object({ title: z.string(), voted: count, total: count })
        .optional(),
      title: z.string().optional(),
      amountAda: adaDecimal.nullish(),
      donationLovelace: lovelaceAsAda.optional(),
      treasury: z
        .object({
          event: z.enum(treasuryEvents),
          txHash: z.string().regex(/^[0-9a-f]{64}$/),
          amounts: z
            .array(z.object({ asset: z.string(), amount: z.string() }))
            .nullable(),
          unknownTokens: z.int().positive().optional(),
          sources: z.array(z.object({ name: z.string().nullable() })),
        })
        .optional(),
      beforeGovernance: z
        .discriminatedUnion('event', [
          z.object({
            event: z.literal('transfer'),
            lovelace: lovelaceAsAda,
            purpose: z.string().nullable(),
            transactions: z.array(z.string().regex(/^[0-9a-f]{64}$/)).min(1),
          }),
          z.object({ event: z.literal('certificates_ended') }),
        ])
        .optional(),
    }),
  ),
});
type Event = z.output<typeof activityResponse>['items'][number];

const described = (title: string | null | undefined) =>
  title?.trim() ? oneLine(title, 80) : undefined;

/** The projects or contracts the money came from. */
const treasuryNames = ({ treasury }: Event) =>
  treasury?.sources.flatMap(({ name }) => name ?? []).join(', ') || undefined;

/** The time before governance: nine transfers, and the end of the certificates that made them. */
function beforeGovernanceFields({ beforeGovernance: item }: Event) {
  if (!item) return {};
  if (item.event === 'certificates_ended')
    return { title: 'End of MIR certificates' };
  return {
    title:
      described(item.purpose) ??
      'Treasury transfer approved by genesis keys, purpose not confirmed',
    amountAda: item.lovelace,
    transactionId: item.transactions[0],
  };
}

const eventFields = (event: Event) => ({
  at: event.timestamp,
  kind: kinds[event.kind],
  // The API gives a name only when it matches the chain.
  drep: event.drep
    ? {
        id: event.drep.id,
        ...(event.drep.name?.trim()
          ? { name: oneLine(event.drep.name, 40), verified: true }
          : { name: null }),
      }
    : undefined,
  vote: event.vote,
  hasRationale: event.kind === 'vote' ? !!event.rationale : undefined,
  actionId: event.action?.id,
  surveyId: event.poll && `${event.poll.txHash}/${event.poll.index}`,
  noteId: event.kind === 'note' ? Number(event.id) : undefined,
  title: described(
    event.action?.title ??
      event.poll?.title ??
      event.ballot?.title ??
      treasuryNames(event) ??
      event.title,
  ),
  proposalsVoted: event.ballot?.voted,
  proposals: event.ballot?.total,
  amountAda: event.donationLovelace ?? event.amountAda ?? undefined,
  treasuryEvent: event.treasury?.event,
  amounts: event.treasury?.amounts?.length ? event.treasury.amounts : undefined,
  unknownTokens: event.treasury?.unknownTokens,
  transactionId: event.treasury?.txHash,
  ...beforeGovernanceFields(event),
});

type Filters = {
  kind?: keyof typeof categories;
  drepId?: string;
  actionId?: string;
};

/** The kind asked for, or the only one an action or automatic option has. */
function categoryOf({ kind, drepId, actionId }: Filters) {
  if (actionId) return categories.votes;
  if (drepId && automaticId.test(drepId)) return categories.delegations;
  return kind && categories[kind];
}

/** The feed answers an ID that does not exist with an empty list. */
const confirmExists = ({ drepId, actionId }: Filters, api: PublicFetcher) =>
  Promise.all(
    [
      ...(drepId ? [['dreps', drepId, 'voter']] : []),
      ...(actionId ? [['governance-actions', actionId]] : []),
    ].map((path) => api.get(path, z.object({}))),
  );

export const getActivity = defineTool({
  name: 'get_activity',
  description:
    'Lists recent Cardano governance events, newest first: DRep votes, delegations, notes, surveys, budget ballots, and treasury donations, movements and transfers before governance. Most are delegations: name a kind to see others. Treasury events have no kind; get_governance_stats has the donation total. Filter by DRep or action. Delegators and survey voters are not named. An action has its page at /cardano-governance-actions/{actionId} and a DRep at /dreps/{id}, after the language in the address.',
  annotations: { readOnly: true, untrustedContent: true },
  input: z.object({
    kind: z
      .enum(Object.keys(categories) as (keyof typeof categories)[])
      .optional()
      .describe('Leave out for all kinds.'),
    drepId: drepIdInput
      .optional()
      .describe('An automatic option has delegations only.'),
    actionId: actionIdInput
      .optional()
      .describe('Lists the votes on this action.'),
    cursor: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,768}$/, 'Expected nextCursor from a result.')
      .optional()
      .describe('nextCursor of a result with the same filters.'),
  }),
  output: z.object({
    url: pageUrlSchema,
    epoch: count.optional().describe('The current Cardano epoch.'),
    eventsThisEpoch: count.optional().describe('With the same filters.'),
    unavailable: z
      .array(z.literal('delegations'))
      .optional()
      .describe('Events that could not be read now. They may exist.'),
    events: z.array(
      z.object({
        at: z.string(),
        kind: z.enum(kinds),
        drep: z
          .object({
            id: z.string(),
            name: z.string().nullable(),
            verified: z.boolean().optional(),
          })
          .optional(),
        vote: z.enum(['yes', 'no', 'abstain']).optional(),
        hasRationale: z.boolean().optional(),
        actionId: z.string().optional(),
        surveyId: z.string().optional().describe('For get_survey.'),
        noteId: count.optional().describe('For get_note.'),
        title: z
          .string()
          .optional()
          .describe(
            'Of the action, survey, note, ballot or funded project, or what a transfer before governance was for.',
          ),
        proposalsVoted: count.optional(),
        proposals: count.optional().describe('Proposals on the ballot.'),
        amountAda: adaAmountSchema.optional().describe('Left out if unknown.'),
        treasuryEvent: z
          .enum(treasuryEvents)
          .optional()
          .describe(
            'What a treasury contract did. sent_out is not a vendor payment.',
          ),
        amounts: z
          .array(z.object({ asset: z.string(), amount: z.string() }))
          .optional()
          .describe('Of a treasury event, by asset. Left out if unknown.'),
        unknownTokens: count
          .optional()
          .describe('More tokens moved, which amounts does not name.'),
        transactionId: z.string().optional(),
      }),
    ),
    nextCursor: z.string().optional().describe('Give it to get older events.'),
  }),
  async read({ cursor, ...filters }, api) {
    const { kind, drepId, actionId } = filters;
    if (actionId && kind && kind !== 'votes')
      throw new ToolError(
        'invalid_input',
        undefined,
        'actionId: Only votes belong to an action. Leave out kind.',
      );
    if (
      drepId &&
      automaticId.test(drepId) &&
      (actionId || (kind && kind !== 'delegations'))
    )
      throw new ToolError(
        'invalid_input',
        undefined,
        'drepId: An automatic option has delegations only.',
      );
    const answer = await api.get(['misc', 'activity'], activityResponse, {
      category: categoryOf(filters),
      drep: drepId,
      action: actionId,
      cursor,
      limit: MAX_EVENTS,
    });
    // An empty list would say that there were no events.
    if (!answer.items.length && answer.unavailable?.length)
      throw new ToolError('unavailable');
    if (!answer.items.length && !cursor) await confirmExists(filters, api);
    return answer;
  },
  project(raw, { input, pageUrl }) {
    const filters = Object.entries({
      category: categoryOf(input),
      drep: input.drepId,
      action: input.actionId,
    }).flatMap(([key, value]) =>
      value ? [`${key}=${encodeURIComponent(value)}`] : [],
    );
    const result = (events: Event[], nextCursor: string | null) => ({
      url:
        pageUrl('cardano-governance-pulse') +
        (filters.length ? `?${filters.join('&')}` : ''),
      epoch: raw.chainEpoch ?? undefined,
      eventsThisEpoch: raw.epochs?.find(({ epoch }) => epoch === raw.chainEpoch)
        ?.count,
      unavailable: raw.unavailable?.length ? raw.unavailable : undefined,
      events: events.map(eventFields),
      nextCursor: nextCursor ?? undefined,
    });
    let shown = result(raw.items, raw.nextCursor);
    // The next page starts after the last event that fits.
    for (
      let kept = raw.items.length - 1;
      kept > 0 && JSON.stringify(shown).length > MAX_RESULT_CHARACTERS;
      kept -= 1
    )
      shown = result(raw.items.slice(0, kept), raw.items[kept - 1].cursor);
    return shown;
  },
});

const day = z.iso.date();
const summaryResponse = z.object({
  refreshedAt: z.iso.datetime(),
  data: z.object({
    new: count,
    fixed: count,
    active: count,
    weeks: z.array(count).min(1),
    latest: z.array(
      z.object({
        kind: z.enum(['new', 'fixed']),
        title: z.string(),
        url: z
          .url()
          .startsWith('https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/'),
        on: day,
      }),
    ),
  }),
});

export const getProjectStatus = defineTool({
  name: 'get_project_status',
  description:
    'Says how the development of the 1694.io site is going: new features and fixes finished in the last 90 days, open work, and the latest changes. It is about the website, not about Cardano governance or funded projects.',
  annotations: { readOnly: true, untrustedContent: false },
  input: z.object({}),
  output: z.object({
    url: pageUrlSchema,
    updatedAt: z.string(),
    last90Days: z.object({ newFeatures: count, fixes: count }),
    openWork: count.describe('Being worked on or reviewed now.'),
    finishedPerWeek: z
      .array(count)
      .describe('Latest weeks, the current one last.'),
    latest: z.array(
      z.object({
        kind: z.enum(['new', 'fixed']),
        title: z.string(),
        finishedOn: z.string(),
        sourceUrl: z.url().describe('The change on GitLab.'),
      }),
    ),
  }),
  read: (_, api) => api.get(['project-activity', 'summary'], summaryResponse),
  project: ({ refreshedAt, data }, { pageUrl }) => ({
    url: pageUrl('roadmap'),
    updatedAt: refreshedAt,
    last90Days: { newFeatures: data.new, fixes: data.fixed },
    openWork: data.active,
    finishedPerWeek: data.weeks.slice(-4),
    latest: data.latest.slice(0, 3).map(({ kind, title, on, url }) => ({
      kind,
      title: oneLine(title, 120),
      finishedOn: on,
      sourceUrl: url,
    })),
  }),
});
