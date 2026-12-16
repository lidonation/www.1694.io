'use client';

import { useFormatter, useTranslations } from 'next-intl';
import type { TallyQuestion } from '@/services/requests/getSurveyTally';
import {
  optionIds,
  resultFigures,
  type ResultDefinition,
} from './surveyResultFigures';

export function Metrics({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid grid-cols-3 gap-3 wrap-anywhere tabular-nums">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="type-body-small text-text-secondary">{label}</dt>
          <dd className="type-title-sm mt-1">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Group = { role: number; name: string; question: TallyQuestion };

function parse(question: TallyQuestion) {
  try {
    return resultFigures(question);
  } catch {
    return null;
  }
}

export function QuestionAnalytics({
  groups,
  definition,
}: {
  groups: Group[];
  definition: ResultDefinition;
}) {
  const t = useTranslations('surveyResults');
  const fmt = useFormatter();
  const percent = (n: number) =>
    fmt.number(n, { style: 'percent', maximumFractionDigits: 1 });
  const answered = groups.reduce((sum, g) => sum + g.question.answered, 0);
  const skipped = groups.reduce((sum, g) => sum + g.question.abstain, 0);
  if (!answered && !skipped) return null;
  const rate = answered / (answered + skipped);
  const rows = groups
    .filter((g) => g.question.answered > 0)
    .map((g) => ({ ...g, data: parse(g.question) }));
  const boxes = rows.flatMap(({ role, name, data }) => {
    if (data?.tag !== 4 || !data.count) return [];
    const values = [data.lowest, data.q1, data.median, data.q3, data.highest];
    const points = values.map(Number);
    if (
      values.includes(null) ||
      points.some(
        (v, i) =>
          !Number.isFinite(v) ||
          Math.abs(v) > Number.MAX_SAFE_INTEGER ||
          (i > 0 && v < points[i - 1]),
      )
    )
      return [];
    return [{ role, name, points }];
  });
  const min = Math.min(...boxes.map((b) => b.points[0]));
  const max = Math.max(...boxes.map((b) => b.points[4]));
  const x = (value: number) =>
    max === min ? 50 : 2 + (96 * (value - min)) / (max - min);
  const choices = rows.flatMap(({ role, name, data, question }) => {
    if (data?.tag !== 1 && data?.tag !== 3) return [];
    const counts = data.tag === 1 ? data.option_counts : data.first_preferences;
    // A stacked bar needs exactly one choice or first preference per answer.
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    if (total !== question.answered) return [];
    return [{ role, name, counts, total, tag: data.tag }];
  });
  const ids = optionIds(
    definition,
    Object.assign({}, ...choices.map((c) => c.counts)),
  );
  return (
    <div className="bg-surface-sunken rounded-medium space-y-4 p-4">
      <div className="flex items-center gap-4">
        <svg
          aria-hidden="true"
          viewBox="0 0 40 40"
          className="size-14 shrink-0 -rotate-90"
        >
          <circle
            cx="20"
            cy="20"
            r="16"
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth="6"
          />
          <circle
            cx="20"
            cy="20"
            r="16"
            fill="none"
            stroke="var(--data-1)"
            strokeWidth="6"
            pathLength="100"
            strokeDasharray={`${rate * 100} 100`}
          />
        </svg>
        <div className="min-w-0 flex-1">
          <Metrics
            items={[
              [t('answerRate'), percent(rate)],
              [t('responses'), fmt.number(answered)],
              [t('skipped'), fmt.number(skipped)],
            ]}
          />
        </div>
      </div>
      {choices.length > 0 && ids.length > 0 && ids.length <= 5 && (
        <figure className="space-y-3">
          <figcaption className="type-label">
            {t('mix')} ·{' '}
            {choices[0].tag === 3 ? t('firstPreferences') : t('choices')} ·{' '}
            {t('credential')}
          </figcaption>
          {choices.map(({ name, role, counts, total }) => {
            let start = 0;
            const segments = ids.map((id, i) => {
              const width = (100 * (counts[id] ?? 0)) / total;
              const segment = {
                id,
                start,
                width,
                color: `var(--data-${i + 1})`,
              };
              start += width;
              return segment;
            });
            return (
              <div key={role} className="type-body-small space-y-1.5">
                <div className="flex justify-between gap-2">
                  <strong>{name}</strong>
                  {t('answered', { n: total })}
                </div>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 100 10"
                  preserveAspectRatio="none"
                  className="block h-5 w-full rounded-sm"
                >
                  {segments.map((s) => (
                    <rect
                      key={s.id}
                      x={s.start}
                      width={s.width}
                      height="10"
                      fill={s.color}
                    />
                  ))}
                </svg>
                <ul className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
                  {segments.map((s) => (
                    <li
                      key={s.id}
                      className="flex min-w-0 items-center gap-1.5 wrap-anywhere"
                    >
                      <svg aria-hidden="true" className="size-2.5 shrink-0">
                        <rect width="100%" height="100%" fill={s.color} />
                      </svg>
                      {definition.options?.[s.id] ||
                        t('option', { n: s.id + 1 })}{' '}
                      {percent(s.width / 100)}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </figure>
      )}
      {boxes.length > 0 && (
        <figure className="space-y-3">
          <figcaption className="type-label">
            {t('spread')} · {t('credential')}
          </figcaption>
          {boxes.map(({ role, name, points }) => {
            const [low, q1, median, q3, high] = points.map(x);
            const labels = points.map((n) =>
              fmt.number(n, { maximumFractionDigits: 6 }),
            );
            return (
              <div
                key={role}
                className="type-body-small wrap-anywhere tabular-nums"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{name}</strong>
                  <span>
                    {t('median')} {labels[2]}
                  </span>
                </div>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 100 32"
                  preserveAspectRatio="none"
                  className="block h-9 w-full"
                >
                  <path
                    d={`M${low} 16H${high} M${low} 10v12 M${high} 10v12`}
                    stroke="currentColor"
                    vectorEffect="non-scaling-stroke"
                  />
                  <rect
                    x={q1}
                    width={q3 - q1}
                    y="6"
                    height="20"
                    fill="var(--data-1)"
                    opacity="0.55"
                  />
                  <line
                    x1={median}
                    x2={median}
                    y1="2"
                    y2="30"
                    stroke="currentColor"
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <p className="text-text-secondary">
                  {t('numericSummary', {
                    low: labels[0],
                    q1: labels[1],
                    median: labels[2],
                    q3: labels[3],
                    high: labels[4],
                  })}
                </p>
              </div>
            );
          })}
          <div className="type-body-small flex justify-between">
            <span>{fmt.number(min)}</span>
            <span>{fmt.number(max)}</span>
          </div>
        </figure>
      )}
    </div>
  );
}
