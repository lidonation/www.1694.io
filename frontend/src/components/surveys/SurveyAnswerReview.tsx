import { useState } from 'react';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import type { ModalProps } from '@/components/ui/Modal';
import { TransactionReviewDialog } from '@/components/organisms/TransactionReviewDialog';
import type {
  Survey,
  SurveyPresentation,
} from '@/services/requests/surveyDetail';
import { type SurveyAnswerDraft, parseAnswerRule } from './surveyAnswerDraft';
import { SurveyAnswerSubmit } from './SurveyAnswerSubmit';
import { surveyQuestionText } from './SurveyPanels';
import { quicknetDate, roles } from './surveyPresentation';

export function SurveyAnswerReview({
  survey,
  presentation,
  draft,
  onChoice,
  onEdit,
  finalFocus,
  onConfirmed,
}: {
  survey: Survey;
  presentation: SurveyPresentation;
  draft?: SurveyAnswerDraft;
  onChoice: (index: number, choice: number) => void;
  onEdit: () => void;
  finalFocus: ModalProps['finalFocus'];
  onConfirmed: (hash: string) => void;
}) {
  const t = useTranslations('surveyDetail');
  const a = useTranslations('surveyDetail.answerForm');
  const format = useFormatter();
  const role = roles.find((item) => item === draft?.identity.role);
  const [busy, setBusy] = useState(false);
  const canSubmit =
    survey.submission_mode === 0 &&
    draft &&
    (role === 'drep' || role === 'stakeholder' || role === 'keyholder');
  const sealed = survey.submission_mode === 1;
  const reveal = sealed ? quicknetDate(survey) : null;
  const now = useNow({ updateInterval: draft && reveal ? 1000 : undefined });
  let disclosure = a('reviewPublic');
  if (sealed) {
    disclosure = a('reviewSealedUnavailable');
    if (
      reveal &&
      reveal > now &&
      survey.drand_round &&
      Number.isSafeInteger(survey.drand_round)
    ) {
      disclosure = a('reviewSealed', {
        date: format.dateTime(reveal, {
          dateStyle: 'medium',
          timeStyle: 'medium',
          timeZone: 'UTC',
        }),
        round: format.number(survey.drand_round),
      });
    }
  }
  if (!draft) return null;
  const answers = new Map(draft.answers.map((answer) => [answer[1], answer]));
  const question = survey.questions[0];
  const item = draft.answers[0];
  const rule = question && parseAnswerRule(question);
  const single =
    survey.questions.length === 1 &&
    question &&
    rule?.tag === 1 &&
    item?.[0] === 1
      ? {
          index: item[1],
          selected: item[2],
          choices: Array.from(
            { length: rule.count },
            (_, i) =>
              surveyQuestionText(survey, presentation, question).options?.[i] ||
              t('optionNumber', { number: i + 1 }),
          ),
        }
      : undefined;
  const summary = (
    <>
      {' '}
      <ol className="grid list-none gap-3">
        {survey.questions.map((question) => {
          const index = question.question_index;
          const { prompt, options } = surveyQuestionText(
            survey,
            presentation,
            question,
          );
          const option = (position: number) =>
            options?.[position] || t('optionNumber', { number: position + 1 });
          const item = answers.get(index);
          const rule = parseAnswerRule(question);
          let values: { key: number; text: string }[] = [];
          if (item) {
            switch (item[0]) {
              case 1:
                values = [{ key: item[2], text: option(item[2]) }];
                break;
              case 2:
              case 3:
                values = item[2].map((key) => ({ key, text: option(key) }));
                break;
              case 4:
                values = [{ key: index, text: format.number(BigInt(item[2])) }];
                break;
              case 5:
              case 6:
                values = item[2].map(([key, value]) => ({
                  key,
                  text: a('reviewOptionValue', {
                    option: option(key),
                    value:
                      rule?.tag === 6 && rule.labels
                        ? (rule.labels[Number(value)] ?? value)
                        : format.number(BigInt(value)),
                  }),
                }));
                break;
            }
          }
          const List = item?.[0] === 3 ? 'ol' : 'ul';
          let answer = <p>{a('reviewSkipped')}</p>;
          if (item && values.length === 0)
            answer = <p>{a('reviewNoOptions')}</p>;
          if (values.length === 1 && List !== 'ol')
            answer = <p>{values[0].text}</p>;
          if (values.length > 1 || List === 'ol') {
            answer = (
              <List
                className={
                  List === 'ol' ? 'list-decimal ps-5' : 'list-disc ps-5'
                }
              >
                {values.map(({ key, text }) => (
                  <li key={key}>{text}</li>
                ))}
              </List>
            );
          }
          return (
            <li
              key={index}
              className="border-border-subtle rounded-medium space-y-1 border p-3"
            >
              <h3 className="type-title-sm">
                {prompt
                  ? `${index + 1}. ${prompt}`
                  : t('questionNumber', { number: index + 1 })}
              </h3>
              {answer}
            </li>
          );
        })}
      </ol>
      {!sealed && draft.rationale && (
        <div>
          <h3 className="type-title-sm">{a('rationale')}</h3>
          <p className="whitespace-pre-wrap">{draft.rationale}</p>
        </div>
      )}
    </>
  );
  return (
    <TransactionReviewDialog
      title={a('draftReady')}
      dismissible={!busy}
      onClose={() => {
        if (!busy) onEdit();
      }}
      finalFocus={finalFocus}
      actions={
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onEdit}
        >
          {a('editAnswers')}
        </Button>
      }
    >
      {draft && (
        <div className="space-y-5 wrap-anywhere">
          <div>
            <h3 className="type-title-sm">{a('answerAs')}</h3>
            <p>{role ? t(`roles.${role}`) : t('unknown')}</p>
            {draft.identity.credential.length > 32 ? (
              <details className="text-action-primary">
                <summary className="cursor-pointer">
                  {draft.identity.credential.slice(0, 14)}…
                  {draft.identity.credential.slice(-8)}
                </summary>
                {draft.identity.credential}
              </details>
            ) : (
              <p>{draft.identity.credential}</p>
            )}
          </div>
          {!canSubmit && <p>{disclosure}</p>}
          {canSubmit ? (
            <SurveyAnswerSubmit
              survey={survey}
              draft={draft}
              onBusy={setBusy}
              onConfirmed={onConfirmed}
              single={single}
              onChoice={onChoice}
              disclosure={disclosure}
            >
              {summary}
            </SurveyAnswerSubmit>
          ) : (
            <>
              {summary}
              <p>{a('nothingSent')}</p>
            </>
          )}
        </div>
      )}
    </TransactionReviewDialog>
  );
}
