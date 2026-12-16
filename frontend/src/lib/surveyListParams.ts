/** Filters, search and order of the surveys list, kept in the URL (spec 26 §6.1). */
export const surveyStatuses = [
  'open',
  'closed',
  'sealed',
  'cancelled',
  'invalid',
] as const;
/** CIP-179 roles: DRep, stake pool, committee member, stakeholder, keyholder. */
export const surveyRoles = [0, 1, 2, 3, 4] as const;
export const surveySources = ['voting-center', 'govtool'] as const;
export const surveyOrders = ['newest', 'closing', 'answers'] as const;
export const DEFAULT_SURVEY_ORDER = surveyOrders[0];
/** The gateway searches at most 256 UTF-8 bytes of title. */
export const SURVEY_SEARCH_MAX_BYTES = 256;

export type SurveyStatus = (typeof surveyStatuses)[number];
export type SurveyRole = (typeof surveyRoles)[number];
export type SurveySource = (typeof surveySources)[number];
export type SurveyOrder = (typeof surveyOrders)[number];
export type SurveyListState = {
  q: string;
  status?: SurveyStatus;
  role?: SurveyRole;
  source?: SurveySource;
  linked: boolean;
  mine: boolean;
  order: SurveyOrder;
};
export type SurveySearchParams = Record<string, string | string[] | undefined>;

const controlCharacter = /\p{Cc}/u;
const one = (input: SurveySearchParams | URLSearchParams, key: string) => {
  const value = input instanceof URLSearchParams ? input.get(key) : input[key];
  return typeof value === 'string' ? value : undefined;
};
const pick = <T extends string>(values: readonly T[], value?: string) =>
  values.find((item) => item === value);

/** The longest prefix of a search that fits the gateway's byte limit. */
export function surveySearchText(value: string) {
  const text = value.trim();
  if (controlCharacter.test(text)) return '';
  let out = '';
  let bytes = 0;
  for (const character of text) {
    bytes += new TextEncoder().encode(character).length;
    if (bytes > SURVEY_SEARCH_MAX_BYTES) break;
    out += character;
  }
  return out;
}

export function parseSurveyListParams(
  input: SurveySearchParams | URLSearchParams,
): SurveyListState {
  const role = Number(one(input, 'role'));
  return {
    q: surveySearchText(one(input, 'q') ?? ''),
    status: pick(surveyStatuses, one(input, 'status')),
    role: surveyRoles.find(
      (item) => item === role && one(input, 'role') !== '',
    ),
    source: pick(surveySources, one(input, 'source')),
    linked: one(input, 'linked') === '1',
    mine: one(input, 'mine') === '1',
    order: pick(surveyOrders, one(input, 'order')) ?? DEFAULT_SURVEY_ORDER,
  };
}

/** The shareable URL form: defaults are left out. */
export function writeSurveyListParams(
  state: SurveyListState,
  changes: Partial<SurveyListState> = {},
) {
  const next = { ...state, ...changes };
  const params = new URLSearchParams();
  const q = surveySearchText(next.q);
  if (q) params.set('q', q);
  if (next.status) params.set('status', next.status);
  if (next.role !== undefined) params.set('role', String(next.role));
  if (next.source) params.set('source', next.source);
  if (next.linked) params.set('linked', '1');
  if (next.mine) params.set('mine', '1');
  if (next.order !== DEFAULT_SURVEY_ORDER) params.set('order', next.order);
  return params;
}

/** The read API's query for one page of the list. */
export function surveyListRequest(state: SurveyListState, after?: string) {
  const params = new URLSearchParams();
  const q = surveySearchText(state.q);
  if (q) params.set('q', q);
  if (state.status) params.set('status', state.status);
  if (state.role !== undefined) params.set('role', String(state.role));
  if (state.source) params.set('source', state.source);
  if (state.linked) params.set('linked', 'true');
  if (state.mine) params.set('mine', 'true');
  params.set('order', state.order);
  if (after) params.set('after', after);
  return params;
}

export const surveyFiltered = (state: SurveyListState) =>
  Boolean(
    state.q ||
    state.status ||
    state.role !== undefined ||
    state.source ||
    state.linked ||
    state.mine,
  );
