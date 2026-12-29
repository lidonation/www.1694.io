import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { SingleChoiceQuestion } from './SingleChoiceQuestion';
import {
  exactInteger,
  pointTotal,
  type AnswerRule,
  type QuestionDraft,
} from './surveyAnswerDraft';
import { useRankDrag } from './useRankDrag';
import { SurveySlider } from './SurveySlider';

const pageSize = BigInt(24);
const one = BigInt(1);
const zero = BigInt(0);

function OptionsPage({
  count,
  children,
  renderPage,
}: {
  count: bigint;
  children?: (index: bigint) => ReactNode;
  renderPage?: (page: bigint[]) => ReactNode;
}) {
  const t = useTranslations('surveyDetail');
  const [offset, setOffset] = useState(zero);
  const lastPage = count > zero ? ((count - one) / pageSize) * pageSize : zero;
  const start = offset < count ? offset : lastPage;
  const end = start + pageSize < count ? start + pageSize : count;
  const page = Array.from(
    { length: Number(end - start) },
    (_, index) => start + BigInt(index),
  );
  return (
    <>
      {renderPage ? renderPage(page) : page.map((index) => children?.(index))}
      {count > pageSize && (
        <div className="gap-space-2 flex flex-wrap items-center">
          <Button
            type="button"
            variant="secondary"
            disabled={start === zero}
            onClick={() => setOffset(start - pageSize)}
          >
            {t('previousOptions')}
          </Button>
          <span aria-live="polite">
            {t('optionRange', {
              first: String(start + one),
              last: String(end),
              count: String(count),
            })}
          </span>
          <Button
            type="button"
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

function Ranking({
  labels,
  choices,
  onChange,
}: {
  labels: string[];
  choices: number[];
  onChange: (items: number[]) => void;
}) {
  const t = useTranslations('surveyDetail.answerForm');
  const list = useRef<HTMLDivElement>(null);
  const nextFocus = useRef<string>(null);
  const [announcement, setAnnouncement] = useState('');
  useLayoutEffect(() => {
    if (!nextFocus.current) return;
    (
      list.current?.querySelector<HTMLElement>(
        `[data-rank-focus="${nextFocus.current}"]`,
      ) ?? list.current?.querySelector<HTMLElement>('h4[tabindex]')
    )?.focus();
    nextFocus.current = null;
  }, [choices]);
  function update(items: number[], option: number, action: string) {
    nextFocus.current = `${option}-${action}`;
    const position = items.indexOf(option) + 1;
    setAnnouncement(
      position
        ? t('rankedPosition', { option: labels[option]!, position })
        : t('notRankedOption', { option: labels[option]! }),
    );
    onChange(items);
  }
  function move(position: number, direction: -1 | 1) {
    const items = [...choices];
    const target = position + direction;
    const option = items[position]!;
    items[position] = items[target]!;
    items[target] = option;
    const action = direction === -1 ? 'up' : 'down';
    const atEdge = target === 0 || target === items.length - 1;
    update(items, option, atEdge ? 'remove' : action);
  }
  const { handleProps, preview, rowStyle, placeholder, extraSpace } =
    useRankDrag(choices, labels, (items, option) =>
      update(items, option, 'remove'),
    );
  function handle(option: number) {
    return (
      <span
        aria-hidden="true"
        className="text-text-secondary type-title-md grid size-11 shrink-0 cursor-grab touch-none place-items-center select-none"
        {...handleProps(option)}
      >
        ⠿
      </span>
    );
  }
  const ranked = new Set(choices);
  const unranked = labels.flatMap((_, index) =>
    ranked.has(index) ? [] : [index],
  );
  return (
    <div data-ranking-root ref={list} className="gap-space-3 grid">
      <h4 className="type-label">{t('yourRanking')}</h4>
      {preview}
      <ol
        className="gap-space-2 relative grid motion-safe:transition-[padding-bottom] motion-safe:duration-200"
        style={{ paddingBottom: extraSpace }}
        data-ranking
      >
        {placeholder}
        {choices.map((option, position) => (
          <li
            data-ranked
            data-rank-item={option}
            key={option}
            style={rowStyle(option)}
            className={`bg-surface-sunken border-border-subtle p-space-1 rounded-medium flex flex-wrap items-center border ${preview ? 'motion-safe:transition-transform motion-safe:duration-200' : ''}`}
          >
            {handle(option)}
            <span className="text-action-primary me-space-3 font-semibold">
              {position + 1}
            </span>
            <span className="min-w-32 flex-1">{labels[option]}</span>
            <div className="gap-space-1 flex flex-wrap">
              <Button
                type="button"
                variant="text"
                data-rank-focus={`${option}-up`}
                disabled={position === 0}
                aria-label={t('moveUpOption', { option: labels[option]! })}
                onClick={() => move(position, -1)}
              >
                {t('moveUp')}
              </Button>
              <Button
                type="button"
                variant="text"
                data-rank-focus={`${option}-down`}
                disabled={position === choices.length - 1}
                aria-label={t('moveDownOption', { option: labels[option]! })}
                onClick={() => move(position, 1)}
              >
                {t('moveDown')}
              </Button>
              <Button
                type="button"
                variant="text"
                data-rank-focus={`${option}-remove`}
                aria-label={t('removeOption', { option: labels[option]! })}
                onClick={() =>
                  update(
                    choices.filter((item) => item !== option),
                    option,
                    'add',
                  )
                }
              >
                {t('remove')}
              </Button>
            </div>
          </li>
        ))}
      </ol>
      <h4 className="type-label" tabIndex={-1}>
        {t('notRanked')}
      </h4>
      <OptionsPage
        count={BigInt(unranked.length)}
        renderPage={(page) => (
          <ul>
            {page.map((position) => {
              const option = unranked[Number(position)]!;
              return (
                <li
                  key={option}
                  data-rank-item={option}
                  style={rowStyle(option)}
                  className="border-border-subtle hover:border-action-primary mb-space-2 rounded-medium flex items-center border"
                >
                  {handle(option)}
                  {/* Long options wrap beside the handle instead of running off a phone. */}
                  <div className="[&_button]:py-space-2 min-w-0 flex-1 [&_button]:h-auto [&_button]:min-h-10 [&_button]:wrap-anywhere [&_button]:whitespace-normal">
                    <Button
                      type="button"
                      variant="text"
                      fullWidth
                      data-rank-focus={`${option}-add`}
                      aria-label={t('addOption', { option: labels[option]! })}
                      onClick={() =>
                        update([...choices, option], option, 'remove')
                      }
                    >
                      {labels[option]} <span aria-hidden="true">＋</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      />
      <p className="sr-only" role="status">
        {announcement}
      </p>
    </div>
  );
}

export function SurveyAnswerControls({
  rule,
  draft,
  label,
  labels,
  error,
  onChange,
}: {
  rule: AnswerRule;
  draft: QuestionDraft;
  label: string;
  labels: string[];
  error?: string;
  onChange: (next: QuestionDraft) => void;
}) {
  const t = useTranslations('surveyDetail.answerForm');
  const choices = draft.choices ?? [];
  const values = draft.values ?? {};
  const changeValue = (index: number, value: string) =>
    onChange({ ...draft, values: { ...values, [index]: value } });
  switch (rule.tag) {
    case 0:
      return null;
    case 1:
      return (
        <OptionsPage
          count={BigInt(rule.count)}
          renderPage={(page) => (
            <SingleChoiceQuestion
              label={label}
              value={choices[0]?.toString() ?? ''}
              options={page.map((index) => ({
                value: String(index),
                label: labels[Number(index)]!,
              }))}
              error={error}
              onValueChange={(value) =>
                onChange({ ...draft, choices: [Number(value)] })
              }
            />
          )}
        />
      );
    case 2:
      return (
        <div className="grid">
          <OptionsPage count={BigInt(rule.count)}>
            {(position) => {
              const option = Number(position);
              return (
                <Checkbox
                  key={option}
                  label={labels[option]!}
                  checked={choices.includes(option)}
                  onCheckedChange={(checked) => {
                    const next = checked
                      ? [...choices, option]
                      : choices.filter((item) => item !== option);
                    onChange({
                      ...draft,
                      choices: next.length || rule.min > 0 ? next : undefined,
                    });
                  }}
                />
              );
            }}
          </OptionsPage>
          {rule.min === 0 && (
            <Checkbox
              label={t('none')}
              checked={draft.choices?.length === 0}
              onCheckedChange={(checked) =>
                onChange({ ...draft, choices: checked ? [] : undefined })
              }
            />
          )}
        </div>
      );
    case 3:
      return (
        <Ranking
          labels={labels}
          choices={choices}
          onChange={(items) => onChange({ ...draft, choices: items })}
        />
      );
    case 4: {
      const { min, max: last, step: increment } = rule;
      const current = exactInteger(draft.number);
      function step(direction: -1 | 1) {
        if (current === null) return min;
        if (current < min) return min;
        if (current > last) return last;
        const remainder = (current - min) % increment;
        const lower = current - remainder;
        if (direction === 1) return lower < last ? lower + increment : last;
        return remainder === zero && lower > min ? lower - increment : lower;
      }
      return (
        <div className="gap-space-2 flex flex-wrap items-start">
          <SurveySlider
            label={label}
            min={min}
            max={last}
            step={increment}
            value={draft.number}
            onChange={(number) => onChange({ ...draft, number })}
          />
          <Field
            label={label}
            error={error}
            type="number"
            min={String(min)}
            max={String(last)}
            step={String(increment)}
            value={draft.number ?? ''}
            onChange={(event) =>
              onChange({ ...draft, number: event.currentTarget.value })
            }
          />
          <Button
            type="button"
            variant="secondary"
            aria-label={t('decrease', { question: label })}
            disabled={current === min}
            onClick={() => onChange({ ...draft, number: String(step(-1)) })}
          >
            −
          </Button>
          <Button
            type="button"
            variant="secondary"
            aria-label={t('increase', { question: label })}
            disabled={current === last}
            onClick={() => onChange({ ...draft, number: String(step(1)) })}
          >
            +
          </Button>
        </div>
      );
    }
    case 5: {
      const total = pointTotal(values);
      const left = rule.budget - total;
      return (
        <div className="gap-space-2 grid">
          <OptionsPage count={BigInt(rule.count)}>
            {(position) => {
              const index = Number(position);
              const value = values[index] ?? '';
              const parsed = exactInteger(value);
              return (
                <div
                  key={index}
                  className="border-border-subtle p-space-3 rounded-medium border"
                >
                  <Field
                    label={labels[index]}
                    type="number"
                    min="0"
                    step="1"
                    error={
                      value && (parsed === null || parsed < 0)
                        ? t('positivePoints')
                        : undefined
                    }
                    value={value}
                    onChange={(event) =>
                      changeValue(index, event.currentTarget.value)
                    }
                  />
                  <SurveySlider
                    label={labels[index]!}
                    max={rule.budget}
                    value={value}
                    onChange={(next) => changeValue(index, next)}
                  />
                </div>
              );
            }}
          </OptionsPage>
          <p aria-live="polite" aria-atomic="true">
            {t(left >= 0 ? 'allocatedLeft' : 'allocatedOver', {
              total: String(total),
              budget: String(rule.budget),
              count: String(left >= 0 ? left : -left),
            })}
          </p>
        </div>
      );
    }
    case 6: {
      const { min, max, step } = rule.scale;
      return (
        <div className="gap-space-3 grid">
          <OptionsPage count={BigInt(rule.count)}>
            {(position) => {
              const index = Number(position);
              return (
                <div
                  key={index}
                  className="border-border-subtle p-space-3 rounded-medium border"
                >
                  <OptionsPage
                    count={(max - min) / step + one}
                    renderPage={(page) => (
                      <RadioGroup
                        label={labels[index]!}
                        horizontal
                        value={values[index] ?? ''}
                        options={page.map((item) => ({
                          value: String(min + item * step),
                          label:
                            rule.labels?.[Number(item)] ??
                            String(min + item * step),
                        }))}
                        onValueChange={(value) => changeValue(index, value)}
                      />
                    )}
                  />
                  {!rule.requireAll &&
                    values[index] !== undefined &&
                    values[index] !== '' && (
                      <Button
                        type="button"
                        variant="text"
                        onClick={() => changeValue(index, '')}
                      >
                        {t('clearRating', { option: labels[index]! })}
                      </Button>
                    )}
                </div>
              );
            }}
          </OptionsPage>
        </div>
      );
    }
  }
}
