import { useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Textarea } from '@ui-sdk/react/textarea';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { inputBase } from '@/components/ui/classes';
import type { GovernanceIdentity } from '@/auth/governanceSession';
import type {
  Survey,
  SurveyPresentation,
} from '@/services/requests/surveyDetail';
import { QuestionRule, surveyQuestionText } from './SurveyPanels';
import { SurveyAnswerControls } from './SurveyAnswerControls';
import {
  checkAnswer,
  parseAnswerRule,
  SURVEY_RATIONALE_LIMIT,
  type SurveyAnswerDraft,
  type QuestionDraft,
} from './surveyAnswerDraft';

const empty: QuestionDraft = {};

export function SurveyAnswerForm({
  survey,
  presentation,
  identity,
  onReview,
}: {
  survey: Survey;
  presentation: SurveyPresentation;
  identity: GovernanceIdentity;
  onReview: (
    draft: SurveyAnswerDraft,
    updateChoice?: (index: number, choice: number) => void,
  ) => void;
}) {
  const t = useTranslations('surveyDetail');
  const a = useTranslations('surveyDetail.answerForm');
  const id = useId();
  const firstError = useRef<HTMLParagraphElement>(null);
  const [submitted, setSubmitted] = useState(false);
  const [drafts, setDrafts] = useState<Partial<Record<number, QuestionDraft>>>(
    {},
  );
  const [rationaleOpen, setRationaleOpen] = useState(false);
  const [rationale, setRationale] = useState('');
  const rows = survey.questions.map((question) => {
    const index = question.question_index;
    const rule = parseAnswerRule(question);
    const draft = drafts[index] ?? empty;
    return {
      question,
      index,
      rule,
      draft,
      check: rule ? checkAnswer(rule, draft) : null,
    };
  });
  const answers = rows.flatMap(({ check }) =>
    check?.answer ? [check.answer] : [],
  );
  const skipped = rows.flatMap(({ rule, draft, index }) =>
    rule?.tag === 0 || draft.skipped ? [index] : [],
  );
  const invalid = rows.some(({ check }) => !check || check.error);
  const sealed = survey.submission_mode === 1;
  const rationaleTooLong =
    !sealed && rationaleOpen && rationale.length > SURVEY_RATIONALE_LIMIT;
  const formError = invalid
    ? a('checkQuestions')
    : !answers.length
      ? a('answerAtLeastOne')
      : rationaleTooLong
        ? a('rationaleTooLong')
        : null;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (formError) {
          requestAnimationFrame(() => firstError.current?.focus());
          return;
        }
        const note = !sealed && rationaleOpen ? rationale.trim() : '';
        const draft = {
          identity,
          answers,
          skipped,
          ...(note ? { rationale: note } : {}),
        };
        if (rows.length !== 1 || answers[0]?.[0] !== 1) {
          onReview(draft);
          return;
        }
        onReview(draft, (index, choice) =>
          setDrafts((current) => ({
            ...current,
            [index]: { choices: [choice] },
          })),
        );
      }}
    >
      <ol className="grid list-none gap-4">
        {rows.map(({ question, rule, draft, check, index }) => {
          const { prompt, options } = surveyQuestionText(
            survey,
            presentation,
            question,
          );
          const numbered = t('questionNumber', { number: index + 1 });
          const title = prompt ? `${index + 1}. ${prompt}` : numbered;
          const error = !rule
            ? a('invalidDefinition')
            : check?.error && (submitted || draft !== empty || rule.tag === 0)
              ? a(check.error[0], check.error[1])
              : undefined;
          const errorId = `${id}-${index}-error`;
          const ruleId = `${id}-${index}-rule`;
          const questionId = `${id}-${index}-title`;
          const fieldError = rule?.tag === 1 || rule?.tag === 4;
          const update = (next: QuestionDraft) =>
            setDrafts((existing) => ({ ...existing, [index]: next }));
          return (
            <li
              key={index}
              className="border-border-subtle bg-surface-raised rounded-lg border p-5 wrap-anywhere"
            >
              <fieldset
                className="grid min-w-0 gap-3"
                aria-labelledby={questionId}
                aria-describedby={`${ruleId}${error && !fieldError ? ` ${errorId}` : ''}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id={questionId} className="type-title-sm">
                    {prompt ? title : <em>{title}</em>}
                  </h3>
                  {question.required && (
                    <Badge kind="neutral">{t('required')}</Badge>
                  )}
                </div>
                <p id={ruleId} className="text-text-secondary">
                  <QuestionRule question={question} />
                </p>
                {rule?.tag === 0 && !rule.required && (
                  <p>{a('customSkipped')}</p>
                )}
                {rule && rule.tag !== 0 && !draft.skipped && (
                  <SurveyAnswerControls
                    rule={rule}
                    draft={draft}
                    label={title}
                    labels={Array.from(
                      { length: rule.count },
                      (_, option) =>
                        options?.[option] ||
                        t('optionNumber', { number: option + 1 }),
                    )}
                    error={fieldError ? error : undefined}
                    onChange={update}
                  />
                )}
                {!fieldError && (
                  <p
                    id={errorId}
                    aria-live="polite"
                    className={error ? 'text-status-danger' : 'sr-only'}
                  >
                    {error}
                  </p>
                )}
                {rule && rule.tag !== 0 && !question.required && (
                  <Checkbox
                    label={a('skip')}
                    checked={draft.skipped === true}
                    onCheckedChange={(skipped) => update({ ...draft, skipped })}
                  />
                )}
              </fieldset>
            </li>
          );
        })}
      </ol>
      <div className="mt-5 grid justify-items-start gap-3">
        {!sealed && (
          <>
            <Checkbox
              label={a('addRationale')}
              checked={rationaleOpen}
              onCheckedChange={setRationaleOpen}
            />
            {rationaleOpen && (
              <div className="grid w-full gap-2">
                <label htmlFor={`${id}-rationale`}>{a('rationale')}</label>
                <Textarea
                  id={`${id}-rationale`}
                  aria-describedby={`${id}-rationale-note ${id}-rationale-count`}
                  aria-invalid={rationaleTooLong || undefined}
                  rows={4}
                  maxLength={SURVEY_RATIONALE_LIMIT}
                  value={rationale}
                  onValueChange={setRationale}
                  className={`${inputBase} rounded-medium h-auto p-3`}
                />
                <p id={`${id}-rationale-note`}>{a('publicNote')}</p>
                <p id={`${id}-rationale-count`}>
                  {a('rationaleCount', {
                    count: rationale.length,
                    limit: SURVEY_RATIONALE_LIMIT,
                  })}
                </p>
              </div>
            )}
          </>
        )}
        <p
          ref={firstError}
          tabIndex={-1}
          aria-live="polite"
          className={submitted && formError ? 'text-status-danger' : 'sr-only'}
        >
          {submitted && formError}
        </p>
        <Button type="submit">{a('review')}</Button>
      </div>
    </form>
  );
}
