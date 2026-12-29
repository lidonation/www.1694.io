'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import { RadioGroup } from '@/components/ui/RadioGroup';
import {
  byteLength,
  INLINE_LABEL_BYTES,
  MAX_LABEL_BYTES,
  MAX_OPTIONS,
  MAX_TEXT_BYTES,
  questionIssue,
  type DraftQuestion,
} from '@/lib/surveyBuilder';

export function SurveyInteger({
  label,
  value,
  onChange,
  min,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
}) {
  const name = useId();
  return (
    <Field
      label={label}
      name={name}
      type="number"
      step={1}
      min={min}
      value={Number.isFinite(value) ? String(value) : ''}
      onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
    />
  );
}

function Labels({
  title,
  labels,
  onChange,
}: {
  title: string;
  labels: string[];
  onChange: (labels: string[]) => void;
}) {
  const t = useTranslations('surveyBuilder');
  const name = useId();
  return (
    <fieldset className="space-y-space-2">
      <legend className="type-label">{title}</legend>
      {labels.map((label, index) => {
        const bytes = byteLength(label);
        return (
          <div key={index} className="gap-space-2 flex flex-wrap items-center">
            <div className="min-w-0 flex-1">
              <Field
                label={`${title} ${index + 1}`}
                name={`${name}-${index}`}
                value={label}
                description={
                  bytes > INLINE_LABEL_BYTES
                    ? t('labelExternal', { bytes })
                    : t('labelBytes', { bytes })
                }
                error={bytes > MAX_LABEL_BYTES ? t('labelLimit') : undefined}
                onChange={(event) =>
                  onChange(
                    labels.map((previous, i) =>
                      i === index ? event.currentTarget.value : previous,
                    ),
                  )
                }
              />
            </div>
            <Button
              type="button"
              variant="text"
              disabled={labels.length <= 2}
              aria-label={`${t('remove')} ${title} ${index + 1}`}
              onClick={() => onChange(labels.filter((_, i) => i !== index))}
            >
              {t('remove')}
            </Button>
          </div>
        );
      })}
      <Button
        type="button"
        variant="secondary"
        disabled={labels.length >= MAX_OPTIONS}
        onClick={() => onChange([...labels, ''])}
      >
        {t('addLabel', { title })}
      </Button>
    </fieldset>
  );
}

export function SurveyQuestionEditor({
  question: q,
  index,
  length,
  onChange,
  onMove,
  onRemove,
}: {
  question: DraftQuestion;
  index: number;
  length: number;
  onChange: (question: DraftQuestion) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('surveyBuilder');
  const id = useId();
  const issue = questionIssue(q);
  return (
    <fieldset className="rounded-medium border-border-subtle bg-surface-raised space-y-space-4 p-space-4 border">
      <legend className="type-title-sm">
        {index + 1}. {t(`type.${q.type}`)}
      </legend>
      <div className="gap-space-2 flex flex-wrap">
        <Button
          type="button"
          variant="text"
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          {t('moveUp')}
        </Button>
        <Button
          type="button"
          variant="text"
          disabled={index + 1 === length}
          onClick={() => onMove(1)}
        >
          {t('moveDown')}
        </Button>
        <Button type="button" variant="text" onClick={onRemove}>
          {t('removeQuestion')}
        </Button>
      </div>
      <Field
        label={t('prompt')}
        name={`${id}-prompt`}
        value={q.prompt}
        onChange={(event) =>
          onChange({ ...q, prompt: event.currentTarget.value })
        }
        description={t('bytes', { bytes: byteLength(q.prompt) })}
        error={
          byteLength(q.prompt) > MAX_TEXT_BYTES ? t('promptLimit') : undefined
        }
      />
      {'options' in q && (
        <Labels
          title={t('option')}
          labels={q.options}
          onChange={(options) => onChange({ ...q, options })}
        />
      )}
      {(q.type === 2 || q.type === 3 || q.type === 4) && (
        <div className="gap-space-3 grid sm:grid-cols-3">
          <SurveyInteger
            label={t('minimum')}
            value={q.min}
            onChange={(min) => onChange({ ...q, min })}
          />
          <SurveyInteger
            label={t('maximum')}
            value={q.max}
            onChange={(max) => onChange({ ...q, max })}
          />
          {q.type === 4 && (
            <SurveyInteger
              label={t('increment')}
              value={q.step ?? 1}
              min={1}
              onChange={(step) => onChange({ ...q, step })}
            />
          )}
        </div>
      )}
      {q.type === 5 && (
        <SurveyInteger
          label={t('budget')}
          value={q.budget}
          min={1}
          onChange={(budget) => onChange({ ...q, budget })}
        />
      )}
      {q.type === 6 && (
        <>
          <RadioGroup
            label={t('scale')}
            name={`${id}-scale`}
            value={q.scale.kind}
            options={[
              { value: 'numeric', label: t('numericScale') },
              { value: 'labels', label: t('labelScale') },
            ]}
            onValueChange={(kind) =>
              onChange({
                ...q,
                scale:
                  kind === 'labels'
                    ? { kind, labels: ['', ''] }
                    : { kind: 'numeric', min: 1, max: 5, step: 1 },
              })
            }
          />
          {q.scale.kind === 'labels' ? (
            <Labels
              title={t('level')}
              labels={q.scale.labels}
              onChange={(labels) =>
                onChange({ ...q, scale: { kind: 'labels', labels } })
              }
            />
          ) : (
            <div className="gap-space-3 grid sm:grid-cols-3">
              {(['min', 'max', 'step'] as const).map((field) => {
                const scale = q.scale;
                if (scale.kind !== 'numeric') return null;
                return (
                  <SurveyInteger
                    key={field}
                    label={t(
                      { min: 'minimum', max: 'maximum', step: 'increment' }[
                        field
                      ],
                    )}
                    value={scale[field] ?? 1}
                    onChange={(value) =>
                      onChange({ ...q, scale: { ...scale, [field]: value } })
                    }
                  />
                );
              })}
            </div>
          )}
          <Checkbox
            label={t('requireAll')}
            name={`${id}-all`}
            checked={q.requireAll}
            onCheckedChange={(requireAll) => onChange({ ...q, requireAll })}
          />
        </>
      )}
      <Checkbox
        label={t('required')}
        name={`${id}-required`}
        checked={q.required}
        onCheckedChange={(required) => onChange({ ...q, required })}
      />
      {issue && (
        <Alert kind="danger" title={t(issue)}>
          {null}
        </Alert>
      )}
    </fieldset>
  );
}
