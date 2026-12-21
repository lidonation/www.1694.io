import { z } from 'zod';
import {
  displayThreshold,
  epochValue,
  ogFrame,
  row,
  spacer,
  statusChip,
  thresholdBar,
  title,
  type OgTone,
} from '../kit';
import { defineOgType } from '../og-type';
import { GOVERNANCE_ACTION_OG_THROTTLE_MS } from '../queue';

/**
 * Governance action preview images (#794), drawn to the Penpot boards
 * "OG — Governance action" and "OG — Governance action — long title" (#790):
 * status chip, title with a type and epoch kicker, and one threshold bar per
 * voting body. Figures come from the same public record the page reads.
 */

export const GOVERNANCE_ACTION_OG = 'governance-action';

const BODIES = ['drep', 'spo', 'committee'] as const;
type Body = (typeof BODIES)[number];
const BODY_LABEL: Record<Body, string> = {
  drep: 'DReps',
  spo: 'SPOs',
  committee: 'Constitutional Committee',
};

/** The site's labels (`governanceReference.type` and `.status` in en.json). */
const TYPE_LABEL: Record<string, string> = {
  'treasury-withdrawal': 'Treasury withdrawal',
  'parameter-change': 'Parameter change',
  'hard-fork': 'Hard fork',
  'committee-update': 'Committee update',
  'new-constitution': 'New constitution',
  'no-confidence': 'No confidence',
  info: 'Info action',
};
const STATUS: Record<
  ActionStatus,
  { label: string; tone: OgTone; epoch: string }
> = {
  voting: { label: 'Voting open', tone: 'info', epoch: 'expires epoch' },
  ratified: { label: 'Ratified', tone: 'ok', epoch: 'ratified epoch' },
  enacted: { label: 'Enacted', tone: 'ok', epoch: 'enacted epoch' },
  expired: { label: 'Expired', tone: 'bad', epoch: 'expired epoch' },
  dropped: { label: 'Dropped', tone: 'bad', epoch: 'dropped epoch' },
};

/** Enacted, expired and dropped never change again: rendered once, then frozen. */
const TERMINAL: ReadonlySet<ActionStatus> = new Set([
  'enacted',
  'expired',
  'dropped',
]);
/**
 * List statuses still refreshed by the hourly sweep. Ratified is not final:
 * enactment still changes the image, and the backend watch forgets it on restart.
 */
export const LIVE_LIST_STATUSES = ['voting', 'pending', 'ratified'] as const;

const percentage = z.number().nullable().optional();
const count = z.number().int().nonnegative().nullable().optional();
export const actionStatus = z.enum([
  'voting',
  'ratified',
  'enacted',
  'expired',
  'dropped',
]);
export type ActionStatus = z.infer<typeof actionStatus>;
const point = z.object({ epoch: z.number().int().nullable() }).nullable();

/** The slice of `GET /governance-actions/:id` the image shows. */
export const governanceActionSource = z.object({
  id: z.string(),
  title: z.string().nullable(),
  type: z.string().nullable(),
  status: actionStatus,
  expirationEpoch: z.number().int().nullable().optional(),
  anchor: z
    .object({ state: z.string().nullable().optional() })
    .partial()
    .optional(),
  lifecycle: z.object({
    ratification: point,
    enactment: point,
    expiry: point,
    drop: point,
  }),
  votes: z.object({
    tallyState: z.string().optional(),
    votingBodies: z.array(z.string()),
    tallies: z.array(
      z.object({
        body: z.string(),
        yesPercentage: percentage,
        threshold: percentage,
        fallbackThreshold: percentage,
        membersSeated: count,
        seatedYes: count,
      }),
    ),
  }),
});
export type GovernanceActionSource = z.infer<typeof governanceActionSource>;

export type GovernanceActionBar = {
  body: Body;
  doesNotVote: boolean;
  /** Rounded to the one decimal the image prints. */
  yesPercentage: number | null;
  /** Shown threshold, rounded to the two decimals the image prints. */
  threshold: number | null;
  /** Exact ledger threshold met; a fallback threshold never decides it. */
  passing: boolean;
  /** Committee: `5 of 7 Yes` when seats are known. */
  figure: string | null;
};

/** Exactly what the image draws; the content hash covers this and nothing else. */
export type GovernanceActionOg = {
  title: string | null;
  type: string | null;
  status: ActionStatus;
  epoch: number | null;
  bars: GovernanceActionBar[];
};

const round = (value: number | null | undefined, digits: number) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? null
    : Math.round(value * 10 ** digits) / 10 ** digits;

function statusEpoch(record: GovernanceActionSource): number | null {
  const { lifecycle } = record;
  switch (record.status) {
    case 'ratified':
      return lifecycle.ratification?.epoch ?? null;
    case 'enacted':
      return lifecycle.enactment?.epoch ?? null;
    case 'expired':
      return lifecycle.expiry?.epoch ?? record.expirationEpoch ?? null;
    case 'dropped':
      return lifecycle.drop?.epoch ?? null;
    default:
      return record.expirationEpoch ?? null;
  }
}

/** The figure model from the public action record. */
export function governanceActionOg(
  record: GovernanceActionSource,
): GovernanceActionOg {
  const voting = new Set(record.votes.votingBodies);
  const bars = BODIES.map((body): GovernanceActionBar => {
    const tally = record.votes.tallies.find((entry) => entry.body === body);
    if (!voting.has(body))
      return {
        body,
        doesNotVote: true,
        yesPercentage: null,
        threshold: null,
        passing: false,
        figure: null,
      };
    const yes = tally?.yesPercentage ?? null;
    const exact = tally?.threshold ?? null;
    const seats =
      body === 'committee' &&
      tally?.seatedYes !== null &&
      tally?.seatedYes !== undefined &&
      tally.membersSeated
        ? `${tally.seatedYes} of ${tally.membersSeated} Yes`
        : null;
    return {
      body,
      doesNotVote: false,
      yesPercentage: round(yes, 1),
      threshold: round(displayThreshold(tally), 2),
      passing: yes !== null && exact !== null && yes >= exact,
      figure: seats,
    };
  });
  return {
    // An unreachable anchor's title is not shown on the page either.
    title: record.anchor?.state === 'unreachable' ? null : record.title,
    type: record.type,
    status: record.status,
    epoch: statusEpoch(record),
    bars,
  };
}

export function renderGovernanceAction(data: GovernanceActionOg) {
  const status = STATUS[data.status];
  const kicker = [
    (data.type && TYPE_LABEL[data.type]) ?? null,
    data.epoch === null ? null : `${status.epoch} ${epochValue(data.epoch)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return ogFrame({
    section: 'Governance action',
    children: [
      statusChip(status.label, status.tone),
      title(data.title?.trim() || 'Governance action', kicker || null),
      spacer(),
      row(
        ...data.bars.map((bar) =>
          thresholdBar({
            label: BODY_LABEL[bar.body],
            yesPercentage: bar.yesPercentage,
            threshold: bar.threshold,
            passing: bar.passing,
            doesNotVote: bar.doesNotVote,
            figure: bar.figure ?? undefined,
            width: 331,
          }),
        ),
      ),
    ],
  });
}

/** The gateway answered with a tally; `unavailable` or `unknown` has no bodies. */
export const hasTally = (record: GovernanceActionSource) =>
  record.votes.tallyState !== 'unavailable' &&
  record.votes.tallyState !== 'unknown' &&
  record.votes.votingBodies.length > 0;

/** Where the worker reads public action records: the backend API. */
export type GovernanceActionReader = {
  record(id: string): Promise<GovernanceActionSource | null>;
  liveIds(): Promise<string[]>;
  /** Every action in any status, for the backfill. */
  allIds(): Promise<string[]>;
};

const READ_TIMEOUT_MS = 15_000;

/**
 * GET against the backend's public API at `OG_SOURCE_API_URL` (the in-cluster
 * backend Service): parsed JSON, null on 404, an error on anything else.
 */
export function sourceApi(
  base: () => string | undefined = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
) {
  return async (path: string): Promise<unknown> => {
    const root = base()?.replace(/\/$/, '');
    if (!root) throw new Error('OG_SOURCE_API_URL is not configured');
    const response = await fetcher(`${root}${path}`, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
    if (response.status === 404) return null;
    if (!response.ok)
      throw new Error(`GET ${path} answered ${response.status}`);
    return response.json() as Promise<unknown>;
  };
}
const LIST_PAGE_SIZE = 100;
/** A runaway pager stops here; there are far fewer live actions. */
const MAX_LIST_PAGES = 20;
const actionPage = z.object({
  data: z.array(z.object({ id: z.string() })),
  totalPages: z.number().int().nonnegative(),
});

/**
 * Ids of live (voting, pending, ratified) actions, paged from
 * `GET /governance-actions`; `filter` adds query terms such as
 * `&type=treasury-withdrawal`.
 */
export async function liveActionIds(
  get: (path: string) => Promise<unknown>,
  filter = '',
): Promise<string[]> {
  const ids = new Set<string>();
  for (const status of LIVE_LIST_STATUSES)
    await pageActionIds(get, `status=${status}${filter}`, MAX_LIST_PAGES, ids);
  return [...ids];
}

/** A runaway pager stops here: 100 pages is 10,000 actions of every status. */
const MAX_ALL_PAGES = 100;

/** Ids of every action in any status, for the backfill (#802). */
export async function allActionIds(
  get: (path: string) => Promise<unknown>,
  filter = '',
): Promise<string[]> {
  return [
    ...(await pageActionIds(get, filter.replace(/^&/, ''), MAX_ALL_PAGES)),
  ];
}

async function pageActionIds(
  get: (path: string) => Promise<unknown>,
  query: string,
  maxPages: number,
  ids = new Set<string>(),
) {
  const prefix = query ? `${query}&` : '';
  for (let current = 1; current <= maxPages; current++) {
    const body = await get(
      `/governance-actions?${prefix}pageSize=${LIST_PAGE_SIZE}&page=${current}`,
    );
    if (body === null) break;
    const parsed = actionPage.parse(body);
    for (const action of parsed.data) ids.add(action.id);
    if (current >= parsed.totalPages) break;
  }
  return ids;
}

/**
 * Reads the backend's public API at `OG_SOURCE_API_URL` (the in-cluster
 * backend Service), so the image shows the same figures as the page.
 */
export function backendActionReader(
  base = () => process.env.OG_SOURCE_API_URL,
  fetcher: typeof fetch = fetch,
): GovernanceActionReader {
  const get = sourceApi(base, fetcher);
  return {
    async record(id) {
      const body = await get(`/governance-actions/${encodeURIComponent(id)}`);
      if (body === null) return null;
      const record = governanceActionSource.parse(body);
      // Another spelling of the id would store a second image for one action.
      return record.id === id ? record : null;
    },
    liveIds: () => liveActionIds(get),
    allIds: () => allActionIds(get),
  };
}

export function governanceActionType(
  reader: GovernanceActionReader = backendActionReader(),
) {
  return defineOgType<GovernanceActionOg>({
    type: GOVERNANCE_ACTION_OG,
    async load(id) {
      const record = await reader.record(id);
      // Without a tally every body would read "Does not vote": keep the last image.
      if (!record || !hasTally(record)) return null;
      return governanceActionOg(record);
    },
    hashInput: (data) => data,
    cadence: {
      throttleMs: GOVERNANCE_ACTION_OG_THROTTLE_MS,
      // Live actions refresh hourly; terminal ones are not listed, and frozen.
      sweep: { pattern: '0 * * * *', ids: () => reader.liveIds() },
      frozen: (data) => TERMINAL.has(data.status),
    },
    backfillIds: () => reader.allIds(),
    render: renderGovernanceAction,
  });
}
