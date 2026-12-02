export const actionTypes = [
  'treasury-withdrawal',
  'parameter-change',
  'hard-fork',
  'committee-update',
  'new-constitution',
  'no-confidence',
  'info',
] as const;
export const actionStatuses = [
  'voting',
  'ratified',
  'enacted',
  'expired',
  'dropped',
] as const;
export const actionListSorts = [
  'newest',
  'oldest',
  'ending',
  'withdrawal',
] as const;
export const actionBodies = ['dreps', 'pools', 'committee'] as const;
export const actionVotes = ['yes', 'no', 'abstain'] as const;
export const actionVoteSorts = ['power', 'newest', 'oldest'] as const;

export type ActionListState = {
  q: string;
  type?: (typeof actionTypes)[number];
  status?: (typeof actionStatuses)[number];
  sort: (typeof actionListSorts)[number];
  page: number;
};
export type ActionVotesState = {
  q: string;
  body: (typeof actionBodies)[number];
  vote?: (typeof actionVotes)[number];
  sort: (typeof actionVoteSorts)[number];
  page: number;
};
export type ActionSearchParams = Record<string, string | string[] | undefined>;
export type ActionParamsInput = ActionSearchParams | URLSearchParams;
export type ParsedActionParams<T> = { state: T; dropped: string[] };
