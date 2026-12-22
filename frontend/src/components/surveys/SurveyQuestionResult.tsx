'use client';

import { useId, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { SelectButton } from '@/components/ui/SelectButton';
import { Button } from '@/components/ui/Button';
import { ChartDataTable } from '@/components/charts/ChartDataTable';
import type { TallyQuestion } from '@/services/requests/getSurveyTally';
import { SurveyResultChart, type ResultBar } from './SurveyResultChart';
import {
  fractionNumber,
  levelName,
  optionIds,
  ratingRatio,
  resultFigures,
  type ResultDefinition,
} from './surveyResultFigures';

export function SurveyQuestionResult({
  question,
  definition,
  weighting,
}: {
  question: TallyQuestion;
  definition: ResultDefinition;
  weighting?: TallyQuestion['weighting'];
}) {
  const t = useTranslations('surveyResults');
  const fmt = useFormatter();
  const pairId = useId();
  const ratingsId = useId();
  const [headToHead, setHeadToHead] = useState(false);
  const [ratings, setRatings] = useState(false);
  const [pairOption, setPairOption] = useState<string>();
  const parsed = tryFigures(question);
  if (!parsed) return <p>{t('figuresUnavailable')}</p>;

  const num = (value: number | string | bigint | null | undefined) => {
    if (value == null) return t('notAvailable');
    if (typeof value !== 'string')
      return fmt.number(value, { maximumFractionDigits: 2 });
    return value.includes('.') ? value : fmt.number(BigInt(value));
  };
  const percent = (ratio: number) =>
    fmt.number(ratio, { style: 'percent', maximumFractionDigits: 1 });
  const label = (id: number) =>
    definition.options?.[id] || t('option', { n: id + 1 });
  const levelLabel = (level: number | string) =>
    levelName(definition, level) ?? num(level);
  const shares = new Map(
    weighting?.shares?.map(({ option, share }) => [option, share]),
  );
  const averages = new Map(
    weighting?.averages?.map(({ option, average }) => [option, average]),
  );
  const weightedShare = (id: number) =>
    t('weightedShare', { value: ratioText(fractionNumber(shares.get(id))) });
  const ratioText = (value: number | null) =>
    value === null ? t('notAvailable') : percent(value);
  const answers = (n: number, share: string) =>
    weighting
      ? t('answersOf', { n, total: question.answered, share })
      : t('countAndShare', { count: num(n), share });
  // The bar and the first figure follow the chosen count; the plain count stays beside it.
  const bar = (id: number, ratio: number, text: (share: string) => string) => ({
    ratio: weighting ? (fractionNumber(shares.get(id)) ?? 0) : ratio,
    value: weighting
      ? `${weightedShare(id)} · ${text(percent(ratio))}`
      : text(percent(ratio)),
  });
  const choiceRows = (
    counts: Record<string, number>,
    ranked?: Record<string, number>,
  ): ResultBar[] =>
    optionIds(definition, ranked ?? counts).map((id) => {
      const n = counts[id] ?? 0;
      return {
        key: String(id),
        label: label(id),
        ...bar(id, question.answered ? n / question.answered : 0, (share) =>
          [answers(n, share), ranked && t('rankedBy', { n: ranked[id] ?? 0 })]
            .filter(Boolean)
            .join(' · '),
        ),
      };
    });

  let figures;
  switch (parsed.tag) {
    case 0:
      break;
    case 1:
    case 2: {
      const rows = choiceRows(parsed.option_counts);
      if (
        parsed.tag === 2 &&
        (parsed.none_selected > 0 || definition.spec?.minSelections === 0)
      ) {
        const ratio = question.answered
          ? parsed.none_selected / question.answered
          : 0;
        rows.push({
          key: 'none',
          label: t('none'),
          // The gateway gives no weight for choosing none, so it gets no bar by stake.
          ratio: weighting ? 0 : ratio,
          value: answers(parsed.none_selected, percent(ratio)),
        });
      }
      figures = <SurveyResultChart rows={rows} caption={t('choices')} />;
      break;
    }
    case 3: {
      const ids = optionIds(definition, parsed.ranked_by);
      const rows = choiceRows(parsed.first_preferences, parsed.ranked_by);
      const active =
        pairOption !== undefined && ids.includes(Number(pairOption))
          ? Number(pairOption)
          : ids[0];
      // For large definitions, compare one option at a time instead of building a square matrix.
      const compared = ids.length > 20 ? [active] : ids;
      const pairs = headToHead
        ? compared.flatMap((a) =>
            ids
              .filter((b) => a !== b)
              .map((b) => ({
                a,
                b,
                count: parsed.pairwise[a]?.[b] ?? parsed.ranked_by[a] ?? 0,
              })),
          )
        : [];
      figures = (
        <>
          <SurveyResultChart rows={rows} caption={t('firstPreferences')} />
          {ids.length > 1 && (
            <Button
              variant="text"
              aria-controls={pairId}
              aria-expanded={headToHead}
              onClick={() => setHeadToHead(!headToHead)}
            >
              {t(headToHead ? 'hidePairwise' : 'showPairwise')}
            </Button>
          )}
          <div id={pairId} hidden={!headToHead}>
            {headToHead && (
              <>
                {ids.length > 20 && (
                  <SelectButton
                    label={t('compareOption')}
                    showLabel
                    value={String(active)}
                    onValueChange={setPairOption}
                    options={ids.map((id) => ({
                      value: String(id),
                      label: label(id),
                    }))}
                  />
                )}
                <ChartDataTable
                  caption={t('pairwise')}
                  rows={pairs}
                  rowKey={({ a, b }) => `${a}:${b}`}
                  columns={[
                    {
                      key: 'comparison',
                      header: t('pairwise'),
                      cell: ({ a, b }) =>
                        t('rankedAbove', { a: label(a), b: label(b) }),
                    },
                    {
                      key: 'answers',
                      header: t('value'),
                      cell: ({ count }) =>
                        t('outOf', { n: count, total: question.answered }),
                    },
                  ]}
                  preview={{ rows: 12, showAllLabel: t('showAllPairs') }}
                />
              </>
            )}
          </div>
        </>
      );
      break;
    }
    case 4: {
      const max = parsed.histogram.reduce(
        (max, bin) => Math.max(max, bin.count),
        1,
      );
      const rows = parsed.histogram.map(({ lowest, highest, count }) => ({
        key: String(lowest),
        label:
          String(lowest) === String(highest)
            ? num(lowest)
            : t('range', { low: num(lowest), high: num(highest) }),
        value: num(count),
        ratio: count / max,
      }));
      figures = (
        <>
          {weighting && (
            <p>
              {t('weightedNumbers', {
                median: num(weighting.median),
                mean: num(fractionNumber(weighting.mean)),
              })}
            </p>
          )}
          {parsed.count > 0 && (
            <p>
              {t('numericSummary', {
                median: num(parsed.median),
                low: num(parsed.lowest),
                high: num(parsed.highest),
                q1: num(parsed.q1),
                q3: num(parsed.q3),
              })}
            </p>
          )}
          <SurveyResultChart rows={rows} caption={t('histogram')} />
        </>
      );
      break;
    }
    case 5: {
      const total = Object.values(parsed.points_total).reduce(
        (sum, n) => sum + BigInt(n),
        BigInt(0),
      );
      const rows = optionIds(definition, parsed.points_total).map((id) => {
        const n = parsed.points_total[id] ?? 0;
        const ratio =
          fractionNumber(
            total === BigInt(0)
              ? null
              : { numerator: String(n), denominator: String(total) },
          ) ?? 0;
        return {
          key: String(id),
          label: label(id),
          ...bar(id, ratio, (share) =>
            t('pointsSummary', {
              points: num(n),
              share,
              givers: parsed.givers[id] ?? 0,
            }),
          ),
        };
      });
      figures = <SurveyResultChart rows={rows} caption={t('points')} />;
      break;
    }
    case 6: {
      const ids = optionIds(definition, parsed.options);
      const levels = new Map(
        ids.flatMap((id) => {
          const item = parsed.options[id];
          if (!item?.count) return [];
          const { summary } = item;
          const level = weighting
            ? fractionNumber(averages.get(id))
            : Number('mean' in summary ? summary.mean : summary.median_level);
          return level === null ? [] : [[id, level] as const];
        }),
      );
      const highest = Math.max(0, ...levels.values());
      const rows = ids.map((id) => {
        const item = parsed.options[id];
        const level = levels.get(id);
        return {
          key: String(id),
          label: label(id),
          ratio:
            level === undefined ? 0 : ratingRatio(definition, level, highest),
          value: [
            averages.has(id) &&
              t('weightedAverage', {
                value: num(fractionNumber(averages.get(id))),
              }),
            t('rated', { n: item?.count ?? 0 }),
            item?.count &&
              ('mean' in item.summary
                ? t('average', { value: num(item.summary.mean) })
                : t('medianRating', {
                    value: levelLabel(item.summary.median_level),
                  })),
          ]
            .filter(Boolean)
            .join(' · '),
        };
      });
      figures = (
        <>
          <SurveyResultChart rows={rows} caption={t('ratings')} />
          <Button
            variant="text"
            aria-controls={ratingsId}
            aria-expanded={ratings}
            onClick={() => setRatings(!ratings)}
          >
            {t(ratings ? 'hideRatings' : 'showRatings')}
          </Button>
          <div id={ratingsId} hidden={!ratings} className="space-y-5">
            {ratings &&
              ids.map((id) => {
                const item = parsed.options[id];
                return (
                  <div key={id} className="space-y-2">
                    <h5 className="type-label wrap-anywhere">{label(id)}</h5>
                    <SurveyResultChart
                      rows={Object.entries(item?.distribution ?? {})
                        .sort(([a], [b]) => (BigInt(a) < BigInt(b) ? -1 : 1))
                        .map(([level, count]) => ({
                          key: level,
                          label: levelLabel(level),
                          value: num(count),
                          ratio: count / (item?.count || 1),
                        }))}
                      caption={t('distribution', { option: label(id) })}
                    />
                  </div>
                );
              })}
          </div>
        </>
      );
      break;
    }
  }
  return (
    <div className="space-y-3">
      <p className="type-body-small text-text-secondary">
        {t('answered', { n: question.answered })} ·{' '}
        {t('abstained', { n: question.abstain })}
      </p>
      {figures}
    </div>
  );
}

function tryFigures(question: TallyQuestion) {
  try {
    return resultFigures(question);
  } catch {
    return null;
  }
}
