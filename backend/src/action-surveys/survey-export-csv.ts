import { ServiceUnavailableException } from '@nestjs/common';
import type { GatewaySurveys, SurveyDetail } from './gateway-surveys';
import { publicResponse, questionAnswer } from './survey-response-record';
import { csvLine } from '../voting-center/record-csv';

export async function* surveyResponseRows(
  gateway: Pick<GatewaySurveys, 'responsePage'>,
  survey: SurveyDetail,
  first: Awaited<ReturnType<GatewaySurveys['responsePage']>>,
  questions: SurveyDetail['questions'],
) {
  const { tx_hash: tx, survey_index: index } = survey;
  const seen = new Set<string>();
  let page = first;
  while (true) {
    if (page.slot !== first.slot || page.epoch !== first.epoch)
      throw new ServiceUnavailableException(
        'The survey snapshot changed during export',
      );
    for (const raw of page.data) {
      const row = publicResponse(raw, survey);
      yield [
        `${tx}#${index}`,
        row.role,
        row.credential?.kind === 1 ? 'script' : row.credential ? 'key' : null,
        row.credential?.hash ?? null,
        row.tx_hash,
        row.slot,
        row.tx_index,
        row.response_index,
        row.epoch,
        row.counted,
        row.status,
        row.reason,
        row.reason_text,
        row.latest,
        row.phase,
        row.ciphertext_hash,
        ...questions.map((q) => {
          const recorded = row.answers?.filter(
            (answer) => answer.question === q.question_index,
          );
          if (!recorded?.length) return null;
          return JSON.stringify(
            recorded.map((answer) => ({
              tag: answer.tag,
              value: questionAnswer(
                answer,
                answer.tag === q.type_tag ? q.options : null,
              ),
            })),
          );
        }),
        // Preserve invalid answers addressed to an index outside the definition.
        row.answers?.some(
          (answer) =>
            !questions.some((q) => q.question_index === answer.question),
        )
          ? JSON.stringify(
              row.answers.filter(
                (answer) =>
                  !questions.some((q) => q.question_index === answer.question),
              ),
            )
          : null,
      ];
    }
    const after = page.next_cursor;
    if (after === null) return;
    if (!page.data.length || seen.has(after))
      throw new ServiceUnavailableException(
        'The survey response cursor did not advance',
      );
    seen.add(after);
    page = await gateway.responsePage(tx, index, { after });
  }
}

export function surveyResponseHeader(questions: SurveyDetail['questions']) {
  return [
    'survey',
    'role',
    'credential_type',
    'credential',
    'response_tx',
    'slot',
    'tx_index',
    'response_index',
    'epoch',
    'counted',
    'status',
    'exclusion_reason',
    'exclusion_reason_text',
    'latest',
    'phase',
    'ciphertext_hash',
    ...questions.map(
      ({ question_index, prompt }) =>
        prompt || `Question ${question_index + 1}`,
    ),
    'unmatched_answers',
  ];
}

type Tally = {
  phase: 'provisional' | 'final' | 'sealed';
  answers_received: number;
  answers_counted: number;
  replaced: number;
  exclusion_counts: Record<string, number>;
  roles: readonly {
    role: number;
    answered: number;
    sealed_answers_received: number;
    weighted?: boolean;
    questions: readonly {
      question_index: number;
      type_tag: number;
      answered: number;
      abstain: number;
      figures: Record<string, unknown>;
      weighting?: { measure: 'stake' | 'sqrt'; epoch: number } & Record<
        string,
        unknown
      >;
    }[];
  }[];
};

export function* surveyTallyCsv(
  tally: Tally,
  ref: string,
  measure?: 'stake' | 'sqrt',
) {
  const snapshots = new Set<number>();
  for (const role of tally.roles)
    for (const question of role.questions) {
      if (question.weighting && question.weighting.measure === measure)
        snapshots.add(question.weighting.epoch);
    }
  const weighted = measure && snapshots.size > 0;
  const epochHeader = [...snapshots].sort((a, b) => a - b).join('/');
  yield csvLine([
    'survey',
    'phase',
    'answers_received',
    'answers_counted',
    'replaced',
    'exclusion_counts',
    'role',
    'role_answered',
    'sealed_answers_received',
    'question_index',
    'type_tag',
    'question_answered',
    'abstain',
    'figures',
    ...(weighted
      ? [`1694.io ${measure} weighted figures (epoch ${epochHeader})`]
      : []),
  ]);
  const shared = [
    ref,
    tally.phase,
    tally.answers_received,
    tally.answers_counted,
    tally.replaced,
    JSON.stringify(tally.exclusion_counts),
  ];
  const roles = tally.roles.length ? tally.roles : [null];
  for (const role of roles) {
    const participation = [
      ...shared,
      role?.role ?? null,
      role?.answered ?? null,
      role?.sealed_answers_received ?? null,
    ];
    const questions =
      tally.phase !== 'sealed' && role?.questions.length
        ? role.questions
        : [null];
    for (const question of questions) {
      const weighting =
        question?.weighting && question.weighting.measure === measure
          ? question.weighting
          : null;
      yield csvLine([
        ...participation,
        question?.question_index ?? null,
        question?.type_tag ?? null,
        question?.answered ?? null,
        question?.abstain ?? null,
        question ? JSON.stringify(question.figures) : null,
        ...(weighted ? [weighting ? JSON.stringify(weighting) : null] : []),
      ]);
    }
  }
}
