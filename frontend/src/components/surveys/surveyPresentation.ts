import {
  canInterpretSurvey,
  type Survey,
} from '@/services/requests/surveyDetail';

// Gateway definition_problem, judge_definitions and ItemError::reason at f99252fd.
export const definitionReasons = [
  'invalid_roles',
  'invalid_question',
  'end_epoch_not_future',
  'owner_not_proven',
  'malformed',
  'unsupported_version',
] as const;
export const roles = [
  'drep',
  'spo',
  'committee',
  'stakeholder',
  'keyholder',
] as const;

// CIP-179 v5 method registry. Tag 0 names its own method document instead.
export const methodUrns = [
  null,
  'urn:cardano:poll-method:single-choice:v2',
  'urn:cardano:poll-method:multi-select:v2',
  'urn:cardano:poll-method:ranking:v1',
  'urn:cardano:poll-method:numeric-range:v2',
  'urn:cardano:poll-method:points-allocation:v1',
  'urn:cardano:poll-method:rating:v1',
] as const;

export function surveyStatus(survey: Survey, epoch: number) {
  if (survey.spec_version === null || survey.invalid_reason === 'malformed')
    return 'invalid';
  if (survey.spec_version !== 5) return 'unsupported';
  if (survey.status === 'unsupported') return 'unknown';
  if (!canInterpretSurvey(survey)) return 'invalid';
  if (survey.cancellation || survey.status === 'cancelled') return 'cancelled';
  if (
    survey.status === 'closed' ||
    (survey.end_epoch !== null && epoch > survey.end_epoch)
  )
    return 'closed';
  if (survey.status === 'open' || survey.status === 'sealed')
    return survey.status;
  if (survey.end_epoch === null) return 'unknown';
  if (survey.submission_mode === 1) return 'sealed';
  return survey.submission_mode === 0 ? 'open' : 'unknown';
}

export function quicknetDate(survey: Survey) {
  if (
    survey.drand_chain_hash !==
      '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971' ||
    !survey.drand_round
  )
    return null;
  const date = new Date((1692803367 + 3 * (survey.drand_round - 1)) * 1000);
  return Number.isNaN(date.valueOf()) ? null : date;
}
