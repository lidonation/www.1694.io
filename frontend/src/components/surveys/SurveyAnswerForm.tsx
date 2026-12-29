import { useEffect, useId, useRef, useState } from 'react';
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
import { QuestionRule } from './SurveyPanels';
import { surveyQuestionText } from './surveyPresentation';
import { SurveyAnswerControls } from './SurveyAnswerControls';
import { SurveyOrbit } from './SurveyOrbit';
import {
  surveyProgressStore,
  type SurveyAnswerProgress,
} from '@/services/requests/surveyAnswerProgress';
import {
  checkAnswer,
  parseAnswerRule,
  SURVEY_RATIONALE_LIMIT,
  type SurveyAnswerDraft,
  type QuestionDraft,
} from './surveyAnswerDraft';

const empty: QuestionDraft = {};
// Pause after a pointer selection completes a question before moving on.
const AUTO_ADVANCE_MS = 1100;
// Pause after the last edit before saving progress.
const SAVE_PROGRESS_MS = 800;
const filled = (draft: QuestionDraft) =>
  Object.values(draft.values ?? {}).filter(Boolean).length;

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
  const [position, setPosition] = useState(0);
  const sealed = survey.submission_mode === 1;
  const store = surveyProgressStore(survey, identity);
  const [loaded, setLoaded] = useState(false);
  const [progressNote, setProgressNote] = useState<
    'restored' | 'saved' | 'failed'
  >();
  const touched = useRef(false);
  const lastSaved = useRef<string | undefined>(undefined);
  const pending = useRef<{
    value: string;
    write: (value: SurveyAnswerProgress) => Promise<unknown>;
  }>(undefined);
  const serialized = JSON.stringify({
    drafts,
    position,
    rationale: !sealed && rationaleOpen && rationale ? rationale : null,
  });
  useEffect(() => {
    const controller = new AbortController();
    store
      .read(controller.signal)
      .then((saved) => {
        if (!saved || touched.current) return;
        const restored: Partial<Record<number, QuestionDraft>> = {};
        for (const question of survey.questions) {
          const draft = saved.drafts[question.question_index];
          const rule = parseAnswerRule(question);
          if (!draft || !rule) continue;
          restored[question.question_index] = {
            ...draft,
            ...(draft.choices && {
              choices: draft.choices.filter((choice) => choice < rule.count),
            }),
          };
        }
        const note = sealed ? null : saved.rationale;
        const at = Math.min(
          Math.max(saved.position, 0),
          Math.max(survey.questions.length - 1, 0),
        );
        setDrafts(restored);
        setPosition(at);
        if (note) {
          setRationale(note);
          setRationaleOpen(true);
        }
        // Match the form's own serialization so restoring does not save again.
        lastSaved.current = JSON.stringify({
          drafts: restored,
          position: at,
          rationale: note || null,
        });
        setProgressNote('restored');
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoaded(true);
      });
    return () => controller.abort();
    // Read once per survey and identity; a new attempt remounts the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [survey.tx_hash, survey.survey_index, identity.role, identity.credential]);
  useEffect(() => {
    if (!loaded) return;
    if (lastSaved.current === undefined && !touched.current) {
      lastSaved.current = serialized;
      return;
    }
    if (lastSaved.current === serialized) return;
    pending.current = { value: serialized, write: store.write };
    const timeout = window.setTimeout(() => {
      pending.current = undefined;
      store
        .write(JSON.parse(serialized) as SurveyAnswerProgress)
        .then(() => {
          lastSaved.current = serialized;
          setProgressNote('saved');
        })
        .catch(() => setProgressNote('failed'));
    }, SAVE_PROGRESS_MS);
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized, loaded]);
  // Leaving the form (Review, another tab) inside the save delay still keeps
  // the last edit.
  useEffect(
    () => () => {
      const last = pending.current;
      if (last && last.value !== lastSaved.current)
        last
          .write(JSON.parse(last.value) as SurveyAnswerProgress)
          .catch(() => undefined);
    },
    [],
  );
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
  const [all, setAll] = useState(false);
  const [auto, setAuto] = useState(true);
  const [attempted, setAttempted] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  // Keyboard selection never changes question (WCAG 3.2.2): arrowing through
  // radios must not move focus away mid-choice.
  const keyed = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const guided = !all && rows.length > 1;
  const last = !guided || position === rows.length - 1;
  const complete = rows.filter((row) => row.check && !row.check.error).length;
  const cancel = () => window.clearTimeout(timer.current);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function navigate(target: number) {
    cancel();
    setAttempted(false);
    setPosition(target);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView?.({ block: 'center' });
    });
  }
  function startOver() {
    cancel();
    touched.current = true;
    pending.current = undefined;
    setDrafts({});
    setPosition(0);
    setRationale('');
    setRationaleOpen(false);
    setSubmitted(false);
    setAttempted(false);
    lastSaved.current = JSON.stringify({
      drafts: {},
      position: 0,
      rationale: null,
    });
    setProgressNote(undefined);
    store.clear().catch(() => setProgressNote('failed'));
  }
  function nextQuestion() {
    cancel();
    if (rows[position]?.check && !rows[position]?.check?.error)
      navigate(position + 1);
    else setAttempted(true);
  }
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
      onChangeCapture={() => {
        touched.current = true;
      }}
      onPointerDownCapture={() => {
        keyed.current = false;
        cancel();
      }}
      onKeyDownCapture={() => {
        keyed.current = true;
        cancel();
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) cancel();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        cancel();
        if (!last) {
          nextQuestion();
          return;
        }
        setSubmitted(true);
        if (guided && invalid) {
          navigate(rows.findIndex((row) => !row.check || row.check.error));
          return;
        }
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
      {store.where !== 'page' && (
        <div className="mb-space-4 gap-space-2 flex flex-wrap items-center justify-between">
          <p aria-live="polite" className="text-text-secondary">
            {progressNote === 'restored'
              ? a('progressRestored')
              : progressNote === 'saved'
                ? a('progressSaved')
                : progressNote === 'failed'
                  ? a('progressSaveFailed')
                  : loaded
                    ? a(
                        store.where === 'browser'
                          ? 'progressAutosaveBrowser'
                          : 'progressAutosave',
                      )
                    : a('progressLoading')}
          </p>
          {progressNote && progressNote !== 'failed' && (
            <Button type="button" variant="text" onClick={startOver}>
              {a('startOver')}
            </Button>
          )}
        </div>
      )}
      {rows.length > 1 && (
        <div className="mb-space-4 gap-space-2 grid">
          <div className="gap-space-2 flex flex-wrap items-center justify-between">
            <span>
              {a('progress', { count: complete, total: rows.length })}
            </span>
            {guided && (
              <Checkbox
                label={a('autoAdvance')}
                checked={auto}
                onCheckedChange={setAuto}
              />
            )}
            <Button
              type="button"
              variant="text"
              onClick={() => {
                cancel();
                setAll(!all);
              }}
            >
              {all ? a('guided') : a('showAll')}
            </Button>
          </div>
          <progress
            className="accent-action-primary h-2 w-full"
            value={complete}
            max={rows.length}
            aria-label={t('questions')}
          />
        </div>
      )}
      <ol className="gap-space-4 grid list-none">
        {rows.map(({ question, rule, draft, check, index }, i) => {
          if (guided && i !== position) return null;
          const { prompt, options } = surveyQuestionText(
            survey,
            presentation,
            question,
          );
          const numbered = t('questionNumber', { number: index + 1 });
          const title = prompt ? `${index + 1}. ${prompt}` : numbered;
          const error = !rule
            ? a('invalidDefinition')
            : check?.error &&
                (submitted || attempted || draft !== empty || rule.tag === 0)
              ? a(check.error[0], check.error[1])
              : undefined;
          const errorId = `${id}-${index}-error`;
          const ruleId = `${id}-${index}-rule`;
          const questionId = `${id}-${index}-title`;
          const fieldError = rule?.tag === 1 || rule?.tag === 4;
          const update = (next: QuestionDraft) => {
            cancel();
            touched.current = true;
            setDrafts((existing) => ({ ...existing, [index]: next }));
            if (
              !rule ||
              last ||
              !auto ||
              keyed.current ||
              next.skipped ||
              !checkAnswer(rule, next).answer
            )
              return;
            const full =
              rule.tag === 1 ||
              ((rule.tag === 2 || rule.tag === 3) &&
                next.choices?.length === rule.max &&
                draft.choices?.length !== rule.max) ||
              (rule.tag === 6 &&
                filled(next) === rule.count &&
                filled(draft) !== rule.count);
            if (full)
              timer.current = window.setTimeout(
                () => navigate(position + 1),
                AUTO_ADVANCE_MS,
              );
          };
          return (
            <li
              key={index}
              className="border-border-subtle bg-surface-raised p-space-5 rounded-medium border wrap-anywhere"
            >
              <fieldset
                className="gap-space-5 lg:gap-space-7 grid min-w-0 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                aria-labelledby={questionId}
                aria-describedby={`${ruleId}${error && !fieldError ? ` ${errorId}` : ''}`}
              >
                <div className="gap-space-3 grid min-w-0 content-start lg:sticky lg:top-24 lg:self-start">
                  <div className="gap-space-2 flex flex-wrap items-center">
                    <h3
                      ref={guided ? heading : undefined}
                      tabIndex={-1}
                      id={questionId}
                      className="text-text-primary type-title-lg font-serif"
                    >
                      {prompt ? title : <em>{title}</em>}
                    </h3>
                    {question.required && (
                      <Badge kind="neutral">{t('required')}</Badge>
                    )}
                  </div>
                  <p id={ruleId} className="text-text-secondary">
                    <QuestionRule question={question} />
                  </p>
                  {rule && !draft.skipped && !all && (
                    <SurveyOrbit rule={rule} draft={draft} />
                  )}
                </div>
                <div className="gap-space-3 grid min-w-0 content-start">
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
                      onCheckedChange={(skipped) =>
                        update({ ...draft, skipped })
                      }
                    />
                  )}
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>
      <div className="mt-space-5 gap-space-3 grid justify-items-start">
        {!sealed && (
          <>
            <Checkbox
              label={a('addRationale')}
              checked={rationaleOpen}
              onCheckedChange={setRationaleOpen}
            />
            {rationaleOpen && (
              <div className="gap-space-2 grid w-full">
                <label htmlFor={`${id}-rationale`}>{a('rationale')}</label>
                <Textarea
                  id={`${id}-rationale`}
                  aria-describedby={`${id}-rationale-note ${id}-rationale-count`}
                  aria-invalid={rationaleTooLong || undefined}
                  rows={4}
                  maxLength={SURVEY_RATIONALE_LIMIT}
                  value={rationale}
                  onValueChange={setRationale}
                  className={`${inputBase} rounded-medium p-space-3 h-auto`}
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
        <div className="gap-space-3 flex w-full flex-wrap justify-between">
          {guided && (
            <Button
              type="button"
              variant="secondary"
              disabled={position === 0}
              onClick={() => navigate(position - 1)}
            >
              {a('previousQuestion')}
            </Button>
          )}
          {last ? (
            <Button key="review" type="submit">
              {a('review')}
            </Button>
          ) : (
            <Button key="next" type="button" onClick={nextQuestion}>
              {a('nextQuestion')}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
