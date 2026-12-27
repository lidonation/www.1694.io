import type { SurveyListRow } from '@/services/requests/surveys.contract';

/** Surveys still taking answers: valid, open, not final, and not past their close. */
export function openSurveyRows(rows: SurveyListRow[], now = Date.now()) {
  return rows.filter(
    (row) =>
      row.valid &&
      row.status === 'open' &&
      !row.final &&
      (row.closes_at == null || row.closes_at * 1000 > now),
  );
}

/** Drand quicknet (D9): a round every 3 seconds from its genesis. */
export const QUICKNET_CHAIN_HASH =
  '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
const QUICKNET_GENESIS_SECONDS = 1692803367;
const QUICKNET_PERIOD_SECONDS = 3;

export const surveyRoleKeys = {
  0: 'drep',
  1: 'pool',
  2: 'committee',
  3: 'stakeholder',
  4: 'keyholder',
} as const;
export const surveyTypeKeys = {
  0: 'custom',
  1: 'singleChoice',
  2: 'multiSelect',
  3: 'ranking',
  4: 'numericRange',
  5: 'points',
  6: 'rating',
} as const;
/** The six `invalid_reason` values the gateway gives (spec 26 §16.3). */
export const surveyInvalidReasons = [
  'invalid_roles',
  'invalid_question',
  'end_epoch_not_future',
  'owner_not_proven',
  'malformed',
  'unsupported_version',
] as const;

export const surveyPath = (
  row: Pick<SurveyListRow, 'tx_hash' | 'survey_index'>,
) => `/cardano-governance-surveys/${row.tx_hash}/${row.survey_index}` as const;

/** Known roles in CIP order, once each; unknown codes are left out. */
export function surveyRoles(row: SurveyListRow) {
  return [0, 1, 2, 3, 4].filter((role) =>
    row.eligible_roles?.includes(role),
  ) as Array<keyof typeof surveyRoleKeys>;
}

/** Question types in first-seen order, once each. */
export function surveyQuestionTypes(row: SurveyListRow) {
  return [...new Set(row.question_types ?? [])].filter(
    (type): type is keyof typeof surveyTypeKeys => type in surveyTypeKeys,
  );
}

export const surveySealed = (row: SurveyListRow) => row.submission_mode === 1;

/** When a quicknet round is published, in ms; null for any other chain. */
export function surveySealedUntil(row: SurveyListRow) {
  if (
    !surveySealed(row) ||
    row.drand_chain_hash !== QUICKNET_CHAIN_HASH ||
    !row.drand_round
  )
    return null;
  return (
    (QUICKNET_GENESIS_SECONDS +
      (row.drand_round - 1) * QUICKNET_PERIOD_SECONDS) *
    1000
  );
}

/** Actions that name the survey, plus the action a platform poll names itself. */
export const surveyLinkCount = (row: SurveyListRow) =>
  new Set([
    ...row.linked_actions
      .filter((link) => link.valid)
      .map((link) => `${link.tx_hash}#${link.index}`),
    ...(row.action_ref ? [row.action_ref] : []),
  ]).size;

export const surveyRowKey = (row: SurveyListRow) =>
  `${row.tx_hash}#${row.survey_index}`;
