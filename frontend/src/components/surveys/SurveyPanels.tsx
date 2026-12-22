import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import type {
  Survey,
  SurveyPresentation,
  SurveyQuestion,
} from '@/services/requests/surveyDetail';
import { Badge } from '@/components/ui/Badge';
import { methodUrns } from './surveyPresentation';

function methodUrl(question: SurveyQuestion) {
  const method = question.spec?.method;
  if (
    !method ||
    typeof method !== 'object' ||
    !('url' in method) ||
    typeof method.url !== 'string'
  )
    return null;
  return method.url;
}

function safeMethodLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function QuestionRule({ question }: { question: SurveyQuestion }) {
  const t = useTranslations('surveyDetail');
  const spec = question.spec ?? {};
  const exact = (value: unknown) =>
    (typeof value === 'number' && Number.isSafeInteger(value)) ||
    (typeof value === 'string' && /^-?\d+$/.test(value))
      ? String(value)
      : '—';
  switch (question.type_tag) {
    case 0: {
      const method = methodUrl(question);
      const href = method && safeMethodLink(method);
      return (
        <>
          {t('custom')}
          {method && (
            <>
              {' '}
              {href ? (
                <a
                  href={href}
                  className="text-action-primary underline"
                  rel="noreferrer"
                  target="_blank"
                >
                  {method}
                </a>
              ) : (
                <code>{method}</code>
              )}
            </>
          )}
        </>
      );
    }
    case 1:
      return t('single');
    case 2:
      return spec.minSelections === 0
        ? t('multiOptional', { max: exact(spec.maxSelections) })
        : t('multi', {
            min: exact(spec.minSelections),
            max: exact(spec.maxSelections),
          });
    case 3:
      return t('ranking', {
        min: exact(spec.minRanked),
        max: exact(spec.maxRanked),
      });
    case 4:
      return t('numeric', {
        min: exact(spec.min),
        max: exact(spec.max),
        step: exact(spec.step ?? 1),
      });
    case 5:
      return t('points', { budget: exact(spec.budget) });
    case 6: {
      const scale = spec.scale;
      if (!scale || typeof scale !== 'object' || !('kind' in scale))
        return t('ratingGeneric');
      const rule =
        scale.kind === 'labels' &&
        'labels' in scale &&
        Array.isArray(scale.labels) &&
        scale.labels.every(
          (label): label is string => typeof label === 'string',
        ) &&
        scale.labels.length > 0
          ? t('ratingLabels', {
              low: scale.labels[0]!,
              high: scale.labels.at(-1)!,
            })
          : scale.kind === 'count' &&
              'count' in scale &&
              typeof scale.count === 'number' &&
              Number.isSafeInteger(scale.count) &&
              scale.count >= 2
            ? t('ratingNumber', { low: '0', high: exact(scale.count - 1) })
            : 'min' in scale && 'max' in scale
              ? t('ratingNumber', {
                  low: exact(scale.min),
                  high: exact(scale.max),
                })
              : t('ratingGeneric');
      return (
        <>
          {rule}
          {spec.requireAll === true ? ` ${t('ratingAll')}` : ''}
        </>
      );
    }
    default:
      return t('unknownRule');
  }
}

function SurveyOptions({
  options,
  count,
}: {
  options: string[] | null | undefined;
  count: number;
}) {
  const t = useTranslations('surveyDetail');
  const [offset, setOffset] = useState(0);
  const pageSize = 100;
  const start = Math.min(
    offset,
    Math.max(0, Math.floor((count - 1) / pageSize) * pageSize),
  );
  const end = Math.min(start + pageSize, count);
  return (
    <>
      <ol start={start + 1} className="mt-3 list-decimal ps-6">
        {Array.from({ length: end - start }, (_, position) => {
          const index = start + position;
          return (
            <li key={index}>
              {options?.[index] || (
                <em>{t('optionNumber', { number: index + 1 })}</em>
              )}
            </li>
          );
        })}
      </ol>
      {count > pageSize && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            disabled={start === 0}
            onClick={() => setOffset(start - pageSize)}
          >
            {t('previousOptions')}
          </Button>
          <span aria-live="polite">
            {t('optionRange', { first: start + 1, last: end, count })}
          </span>
          <Button
            variant="secondary"
            disabled={end === count}
            onClick={() => setOffset(end)}
          >
            {t('nextOptions')}
          </Button>
        </div>
      )}
    </>
  );
}

export function surveyQuestionText(
  survey: Pick<Survey, 'content_anchor'>,
  presentation: SurveyPresentation,
  question: SurveyQuestion,
) {
  if (!survey.content_anchor)
    return { prompt: question.prompt, options: question.options };
  const external =
    presentation.status === 'verified'
      ? presentation.document.questions[question.question_index]
      : undefined;
  return { prompt: external?.prompt, options: external?.options };
}

export function QuestionOptions({
  survey,
  presentation,
  question,
}: {
  survey: Pick<Survey, 'content_anchor'>;
  presentation: SurveyPresentation;
  question: SurveyQuestion;
}) {
  const count = question.option_count ?? 0;
  if (count <= 0) return null;
  const { options } = surveyQuestionText(survey, presentation, question);
  return <SurveyOptions options={options} count={count} />;
}

export function SurveyQuestions({
  survey,
  presentation,
}: {
  survey: Pick<Survey, 'questions' | 'content_anchor'>;
  presentation: SurveyPresentation;
}) {
  const t = useTranslations('surveyDetail');
  return (
    <ol className="grid list-none gap-4">
      {survey.questions.map((question) => {
        const number = question.question_index + 1;
        const numbered = t('questionNumber', { number });
        const { prompt } = surveyQuestionText(survey, presentation, question);
        return (
          <li
            key={question.question_index}
            className="border-border-subtle bg-surface-raised rounded-lg border p-5 wrap-anywhere"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="type-title-sm">
                {prompt ? (
                  <>
                    {number}. {prompt}
                  </>
                ) : (
                  <em>{numbered}</em>
                )}
              </h3>
              {question.required && (
                <Badge kind="neutral">{t('required')}</Badge>
              )}
            </div>
            <p className="text-text-secondary mt-2">
              <QuestionRule question={question} />
            </p>
            <QuestionOptions
              survey={survey}
              presentation={presentation}
              question={question}
            />
          </li>
        );
      })}
    </ol>
  );
}

export function SurveyDefinition({
  survey,
  presentation,
  children,
}: {
  survey: Survey;
  presentation: SurveyPresentation;
  children?: ReactNode;
}) {
  const definition = survey.spec_version === 5 ? survey : survey.raw_payload;
  const t = useTranslations('surveyDetail');
  const cbor = survey.raw_payload?.payload_cbor ?? survey.payload_cbor;
  return (
    <div className="grid min-w-0 gap-4 wrap-anywhere">
      <dl className="grid gap-3">
        <div>
          <dt className="text-text-secondary">{t('version')}</dt>
          <dd>{survey.spec_version ?? t('unknown')}</dd>
        </div>
        <div>
          <dt className="text-text-secondary">{t('owner')}</dt>
          <dd>
            {survey.owner_name && <p>{survey.owner_name}</p>}
            <code>{survey.owner?.hash ?? t('unknown')}</code>
          </dd>
        </div>
        <div>
          <dt className="text-text-secondary">{t('recorded')}</dt>
          <dd>
            <code>
              {survey.tx_hash}#{survey.survey_index}
            </code>
          </dd>
        </div>
        {survey.content_anchor && (
          <div>
            <dt className="text-text-secondary">{t('anchor')}</dt>
            <dd>
              {survey.content_anchor.url}
              <br />
              <code>{survey.content_anchor.hash}</code>
              <br />
              {t(`presentationStatus.${presentation.status}`)}
            </dd>
          </div>
        )}
      </dl>
      {children}
      {survey.spec_version === 5 && survey.questions.length > 0 && (
        <details>
          <summary className="type-label text-action-primary cursor-pointer py-2">
            {t('methods')}
          </summary>
          <ul>
            {survey.questions.map((q) => (
              <li key={q.question_index}>
                {t('questionNumber', { number: q.question_index + 1 })}:{' '}
                <code>
                  {methodUrns[q.type_tag] ?? methodUrl(q) ?? t('unknown')}
                </code>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details>
        <summary className="type-label text-action-primary cursor-pointer py-2">
          {t('json')}
        </summary>
        <pre className="bg-surface-sunken p-3 wrap-anywhere whitespace-pre-wrap">
          {definition ? JSON.stringify(definition, null, 2) : t('unknown')}
        </pre>
      </details>
      <details>
        <summary className="type-label text-action-primary cursor-pointer py-2">
          {t('cbor')}
        </summary>
        <p className="bg-surface-sunken p-3 font-mono wrap-anywhere">
          {cbor ?? t('unknown')}
        </p>
      </details>
    </div>
  );
}
