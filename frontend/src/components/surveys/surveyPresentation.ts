import {
  canInterpretSurvey,
  type Survey,
  type SurveyPresentation,
  type SurveyQuestion,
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

/** The heading and description the survey page shows; blank text is missing text. */
export function surveyText(survey: Survey, presentation: SurveyPresentation) {
  const external =
    survey.content_anchor && presentation.status === 'verified'
      ? presentation.document
      : undefined;
  return {
    // A Voting Center survey goes by the action it serves, over whatever wording
    // its published document carries.
    title:
      survey.action_title?.trim() ||
      (!survey.action_ref && external?.title?.trim()) ||
      survey.title?.trim(),
    description: external?.description?.trim() || survey.description?.trim(),
  };
}

/** With a document, only its verified text says what a question asks. */
export function surveyQuestionText(
  survey: Pick<Survey, 'content_anchor'>,
  presentation: SurveyPresentation,
  question: SurveyQuestion,
) {
  if (!survey.content_anchor)
    return { prompt: question.prompt?.trim(), options: question.options };
  const external =
    presentation.status === 'verified'
      ? presentation.document.questions[question.question_index]
      : undefined;
  return { prompt: external?.prompt.trim(), options: external?.options };
}

/** Whether the answers are still encrypted, also after a reveal that failed. */
export function answersSealed({
  status,
  submission_mode,
  reveal_status,
}: Partial<Pick<Survey, 'status' | 'submission_mode' | 'reveal_status'>>) {
  return (
    (status === 'sealed' || submission_mode === 1 || Boolean(reveal_status)) &&
    reveal_status !== 'opened'
  );
}

/** Whether the owner cancelled the survey; its page then shows no results. */
export function surveyCancelled({
  status,
  cancellation,
}: {
  status?: Survey['status'];
  cancellation?: unknown;
}) {
  return status === 'cancelled' || Boolean(cancellation);
}

export function surveyCloseDate({ closes_at }: Pick<Survey, 'closes_at'>) {
  if (closes_at === null) return null;
  const date = new Date(closes_at * 1000);
  return Number.isNaN(date.valueOf()) ? null : date;
}

export function surveyStatus(survey: Survey, epoch: number) {
  if (survey.spec_version === null || survey.invalid_reason === 'malformed')
    return 'invalid';
  if (survey.spec_version !== 5) return 'unsupported';
  if (survey.status === 'unsupported') return 'unknown';
  if (!canInterpretSurvey(survey)) return 'invalid';
  if (surveyCancelled(survey)) return 'cancelled';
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
