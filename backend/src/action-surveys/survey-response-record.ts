import { blake2bHex } from 'blakejs';
import type { SurveyDetail, SurveyResponse } from './gateway-surveys';

// Gateway decide.rs EXCLUSION_REASONS, including the sealed reveal extension.
export const responseReasons = {
  malformed: 'Malformed answer',
  unsupported_version: 'Unsupported version',
  self_reference: 'Answer refers to its own transaction',
  survey_not_found: 'Survey not found',
  survey_invalid: 'Survey is invalid',
  survey_cancelled: 'Survey cancelled',
  after_end_epoch: 'Sent after the survey closed',
  role_not_eligible: 'Role not allowed to answer this survey',
  answer_shape_mismatch: 'The answer does not match the survey’s questions',
  duplicate_question: 'A question was answered more than once',
  unknown_question: 'The answer refers to an unknown question',
  wrong_answer_tag: 'The answer uses the wrong question type',
  invalid_option: 'The answer contains an invalid option',
  selection_count:
    'The number of selected or ranked options is outside the allowed range',
  numeric_out_of_range: 'The number is outside the allowed range',
  numeric_step: 'The number is not on an allowed step',
  points_budget: 'The points allocation exceeds the budget',
  rating_out_of_scale: 'A rating is outside the allowed scale',
  rating_incomplete: 'Not all required options were rated',
  missing_required: 'A required question was not answered',
  no_proof: 'The signer of the transaction is not the answering credential',
  role_not_held: 'The credential did not hold this role when it answered',
  sealed_not_revealed: 'Still sealed; signer and role checked',
  sealed_unreadable: 'The sealed answer could not be opened',
  role_lost_at_end_epoch:
    'The credential no longer held this role at the end of the closing epoch',
} as const;

const unreadable = new Set([
  'unsupported_version',
  'malformed',
  'self_reference',
  'survey_not_found',
  'survey_invalid',
]);

export function responseReason(reason: string) {
  return Object.hasOwn(responseReasons, reason)
    ? responseReasons[reason as keyof typeof responseReasons]
    : 'The gateway reported an unrecognized reason';
}

export function responseStatus(row: SurveyResponse) {
  if (row.exclusion_reason && unreadable.has(row.exclusion_reason))
    return 'unreadable';
  // Gateway counted means valid, even for superseded answers.
  if (row.counted) return row.is_latest === false ? 'replaced' : 'counted';
  if (row.exclusion_reason === 'role_lost_at_end_epoch')
    return 'excludedAtClose';
  if (row.exclusion_reason === 'sealed_not_revealed') return 'sealed';
  // Valid older responses have no exclusion reason of their own.
  if (
    row.exclusion_reason === 'replaced' ||
    (!row.exclusion_reason && row.is_latest === false)
  )
    return 'replaced';
  return 'notCounted';
}

export function publicResponse(row: SurveyResponse, survey: SurveyDetail) {
  const status = responseStatus(row);
  const reason = row.exclusion_reason ?? null;
  const position = {
    tx_hash: row.tx_hash ?? null,
    response_index: row.response_index,
    tx_index: row.tx_index,
    slot: row.slot,
    epoch: row.epoch ?? null,
  };
  const sealed = Boolean(row.sealed_answers) || survey.submission_mode === 1;
  const hidden =
    sealed && (survey.reveal_status !== 'opened' || row.answers === null);
  return {
    ...position,
    status,
    reason,
    reason_text: reason ? responseReason(reason) : null,
    phase: hidden ? 'sealed' : (row.phase ?? null),
    counted: status === 'counted' && !hidden,
    latest: status === 'unreadable' ? null : (row.is_latest ?? null),
    role: status === 'unreadable' ? null : (row.role ?? null),
    credential: status === 'unreadable' ? null : row.credential,
    rationale:
      status === 'unreadable' || sealed ? null : (row.rationale ?? null),
    answers: status === 'unreadable' || hidden ? null : row.answers,
    ciphertext_hash:
      status !== 'unreadable' && hidden && row.sealed_answers
        ? blake2bHex(Buffer.from(row.sealed_answers, 'hex'), undefined, 32)
        : null,
  };
}

export function questionAnswer(
  answer: NonNullable<SurveyResponse['answers']>[number],
  labels?: readonly string[] | null,
) {
  const option = (index: number) => ({ index, label: labels?.[index] ?? null });
  if (answer.option !== undefined) return option(answer.option);
  if (answer.options) return answer.options.map(option);
  if (answer.ranking) return answer.ranking.map(option);
  if (answer.points)
    return answer.points.map(([index, points]) => ({
      ...option(index),
      points,
    }));
  if (answer.ratings)
    return answer.ratings.map(([index, rating]) => ({
      ...option(index),
      rating,
    }));
  return answer.value ?? null;
}
