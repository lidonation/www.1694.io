/**
 * Everything 1694.io may keep on a person's device for reading offline (#897).
 * The rules are in docs/specs/896-offline-data-rules.md. A page, route or query
 * that is not listed here is refused. `offline-allowlist.spec.ts` guards the
 * routes. No imports: the frontend and its service worker share this file.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** `hide`: figures disappear. `warn`: the stronger warning. `remove`: deleted. */
export const offlineAges = {
  learn: { warn: 30 * DAY, remove: 90 * DAY },
  text: { warn: 7 * DAY, remove: 30 * DAY },
  live: { hide: DAY, warn: DAY, remove: 30 * DAY },
} as const;

/** Pages opened most recently that stay on the device. Chosen ones do not count. */
export const offlinePageLimit = 50;

export type OfflinePage = {
  /** After the language. `[x]` stands for one segment. */
  path: string;
  /** Any other query parameter refuses the page. */
  query: readonly string[];
  kind: 'learn' | 'figures';
  /** Neighbours that fit the pattern and are other pages. */
  except?: readonly string[];
};

const notDReps = ['list', 'notes', 'register', 'workflow'] as const;

export const offlinePages: readonly OfflinePage[] = [
  {
    path: '/cardano-governance-proposals/[id]',
    query: [],
    kind: 'figures',
  },
  { path: '/cardano-governance-actions/[id]', query: [], kind: 'figures' },
  { path: '/dreps/[drepid]', query: [], kind: 'figures', except: notDReps },
  {
    path: '/dreps/[drepid]/votes',
    query: ['page'],
    kind: 'figures',
    except: notDReps,
  },
  { path: '/learn/cip-1694', query: [], kind: 'learn' },
  {
    path: '/learn/cardano-governance-constitution',
    query: ['version', 'from', 'to'],
    kind: 'learn',
  },
  {
    path: '/learn/cardano-governance-action-types',
    query: [],
    kind: 'learn',
  },
  { path: '/learn/ai-agents', query: [], kind: 'learn' },
  // The list of chosen pages (#898). It is empty until the browser fills it in.
  { path: '/saved', query: [], kind: 'learn' },
];

/** Links to a DRep open a tab that is never saved, so the Profile tab stands in. */
export const offlineStandIn = {
  path: '/dreps/[drepid]',
  tabs: ['timeline', 'votes', 'delegators', 'notes'],
} as const;

/** What each part of a query key after its name must be. */
export type OfflineKeyPart = 'id' | 'text' | 'url' | 'page' | 'filters';

export type OfflineAnswer = {
  /** The query's name, then its other parts. A trailing `?` may be absent. */
  key: readonly [string, ...(OfflineKeyPart | `${OfflineKeyPart}?`)[]];
  routes: readonly string[];
  /** `mixed` holds text too, so it is kept when its figures are too old. */
  kind: 'text' | 'mixed' | 'live';
  /** The answer itself says that its result is final. */
  final?: { field: string; is: readonly string[] };
};

export const offlineAnswers: readonly OfflineAnswer[] = [
  {
    key: ['proposal-detail-page', 'id'],
    routes: ['/actions-proposals/:id', '/actions-proposals/records/:id'],
    kind: 'mixed',
  },
  {
    key: ['cycle-freshness', 'id', 'id'],
    routes: ['/actions-proposals/freshness'],
    kind: 'live',
  },
  {
    key: ['proposalPollTally', 'id', 'text?'],
    routes: ['/actions-proposals/:id/poll/tally'],
    kind: 'live',
    final: { field: 'state', is: ['final', 'certified'] },
  },
  {
    key: ['budgetBallotVoters', 'id', 'page'],
    routes: ['/actions-proposals/:id/budget-ballot-voters'],
    kind: 'live',
  },
  {
    key: ['cycle-summary-cards', 'id', 'id'],
    routes: ['/funding-groups/:group/cycles/:cycle/summary'],
    kind: 'live',
  },
  {
    key: ['userParticipation', 'text'],
    routes: ['/metrics/catalyst-proposals/:username'],
    kind: 'live',
  },
  {
    key: ['getVoteRationaleKey', 'url', 'id'],
    routes: ['/dreps/vote-rationale'],
    kind: 'text',
  },
  {
    key: ['getSingleDRepKey', 'id'],
    routes: ['/dreps/:voterId/voter'],
    kind: 'mixed',
  },
  {
    key: ['getDRepMetadataKey', 'id'],
    routes: ['/dreps/:voterId/metadata'],
    kind: 'text',
  },
  {
    key: ['getDRepParticipationKey', 'id'],
    routes: ['/dreps/:voterId/governance-participation'],
    kind: 'live',
  },
  {
    key: ['drepRationaleRate', 'id'],
    routes: ['/dreps/:voterId/rationale-rate'],
    kind: 'live',
  },
  {
    key: ['getDRepGovActionsVotesKey', 'id', 'page', 'page', 'filters'],
    routes: ['/dreps/:voterId/gov-actions-votes'],
    kind: 'live',
  },
  {
    key: ['drepBudgetBallots', 'id'],
    routes: ['/dreps/:drepId/budget-ballot-votes'],
    kind: 'live',
  },
];
