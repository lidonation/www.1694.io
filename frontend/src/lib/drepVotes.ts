import type { DRepVotesFilters } from '../../types/drep-votes';
import type { VotesSource, VotesState } from '../../types/votes-tab';

export const VOTES_SOURCES = ['onchain', 'offchain'] as const;
export const VOTE_FILTERS = ['yes', 'no', 'abstain', 'did_not_vote'] as const;
export const ACTION_TYPES = [
  'hard_fork_initiation',
  'new_committee',
  'new_constitution',
  'info_action',
  'no_confidence',
  'parameter_change',
  'treasury_withdrawals',
] as const;
export const ACTION_STATUSES = [
  'voting_open',
  'ratified',
  'enacted',
  'expired',
  'dropped',
  'unknown',
] as const;

const single = (params: URLSearchParams, key: string) =>
  params.getAll(key).length === 1 ? params.get(key) : null;

export function readVotesState(params: URLSearchParams): VotesState {
  const rawPage = single(params, 'page');
  const n = rawPage && /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  const filters: DRepVotesFilters = {};
  const vote = VOTE_FILTERS.find((v) => v === single(params, 'vote'));
  const actionType = ACTION_TYPES.find(
    (v) => v === single(params, 'actionType'),
  );
  const status = ACTION_STATUSES.find((v) => v === single(params, 'status'));
  if (vote) filters.vote = vote;
  if (actionType) filters.actionType = actionType;
  if (status) filters.status = status;
  const source = VOTES_SOURCES.find((v) => v === single(params, 'source'));
  return {
    page: Number.isSafeInteger(n) && n > 0 ? n : 1,
    filters,
    ...(source ? { source } : {}),
    action: single(params, 'action') || undefined,
  };
}

export function votesRequest(state: VotesState): string {
  if (state.action) return `action=${encodeURIComponent(state.action)}`;
  return new URLSearchParams({
    ...state.filters,
    ...(state.source ? { source: state.source } : {}),
    page: String(state.page),
  }).toString();
}

export function votesHref(
  path: string,
  state: VotesState,
  change: {
    page?: number;
    filters?: DRepVotesFilters;
    source?: VotesSource | null;
  } = {},
): string {
  const reset = change.filters !== undefined || change.source !== undefined;
  const source =
    change.source === undefined ? state.source : (change.source ?? undefined);
  return `${path}?${votesRequest({
    page: reset ? 1 : (change.page ?? state.page),
    filters: change.filters ?? state.filters,
    ...(source ? { source } : {}),
  })}`;
}

export const rationaleKey = (url: string, hash: string) =>
  JSON.stringify([url, hash]);
