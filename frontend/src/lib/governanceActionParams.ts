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

type Rule = (value: string) => string | number | undefined;
const choice =
  (values: readonly string[]): Rule =>
  (value) =>
    values.includes(value) ? value : undefined;
const query =
  (limit: number, trim = false): Rule =>
  (value) => {
    const text = trim ? value.trim() : value;
    return text.length <= limit ? text : undefined;
  };
const page =
  (max: number): Rule =>
  (value) => {
    const number = Number(value);
    return /^\d+$/.test(value) &&
      Number.isSafeInteger(number) &&
      number >= 1 &&
      number <= max
      ? number
      : undefined;
  };
const listRules = {
  q: query(512),
  type: choice(actionTypes),
  status: choice(actionStatuses),
  sort: choice(actionListSorts),
  page: page(Math.floor(Number.MAX_SAFE_INTEGER / 100)),
};
const votesRules = {
  body: choice(actionBodies),
  vote: choice(actionVotes),
  q: query(200, true),
  sort: choice(actionVoteSorts),
  page: page(1000000),
};

function parse<T>(
  input: ActionParamsInput,
  rules: Record<string, Rule>,
  defaults: T,
): ParsedActionParams<T> {
  const entries =
    input instanceof URLSearchParams ? [...input] : Object.entries(input);
  const supplied = new Map<string, string[]>();
  for (const [key, value] of entries) {
    if (value === undefined) continue;
    supplied.set(key, [
      ...(supplied.get(key) ?? []),
      ...(Array.isArray(value) ? value : [value]),
    ]);
  }
  const state = { ...defaults };
  const dropped: string[] = [];
  for (const [key, values] of supplied) {
    const rule = Object.hasOwn(rules, key) ? rules[key] : undefined;
    const value = values.length === 1 ? rule?.(values[0]) : undefined;
    if (value === undefined) dropped.push(key);
    else Object.assign(state, { [key]: value });
  }
  return { state, dropped };
}

export function parseActionListParams(
  input: ActionParamsInput,
): ParsedActionParams<ActionListState> {
  return parse(input, listRules, { q: '', sort: 'newest', page: 1 });
}

export function parseActionVotesParams(
  input: ActionParamsInput,
  defaultBody: ActionVotesState['body'] = 'dreps',
): ParsedActionParams<ActionVotesState> {
  return parse(input, votesRules, {
    q: '',
    body: defaultBody,
    sort: 'power',
    page: 1,
  });
}

function write<T extends ActionListState | ActionVotesState>(
  state: T,
  changes: Partial<T>,
  defaults: T,
  keys: readonly (keyof T)[],
): URLSearchParams {
  const next = { ...state, ...changes };
  if (
    keys.some(
      (key) =>
        key !== 'page' &&
        Object.hasOwn(changes, key) &&
        next[key] !== state[key],
    )
  )
    next.page = 1;
  const params = new URLSearchParams();
  for (const key of keys) {
    const value = next[key];
    if (value !== undefined && value !== defaults[key])
      params.set(String(key), String(value));
  }
  return params;
}

export function writeActionListParams(
  state: ActionListState,
  changes: Partial<ActionListState> = {},
): URLSearchParams {
  return write(state, changes, parseActionListParams({}).state, [
    'q',
    'type',
    'status',
    'sort',
    'page',
  ]);
}

export function writeActionVotesParams(
  state: ActionVotesState,
  changes: Partial<ActionVotesState> = {},
  defaultBody: ActionVotesState['body'] = 'dreps',
): URLSearchParams {
  return write(state, changes, parseActionVotesParams({}, defaultBody).state, [
    'body',
    'vote',
    'q',
    'sort',
    'page',
  ]);
}
