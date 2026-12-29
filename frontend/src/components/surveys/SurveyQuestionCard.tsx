'use client';

import { useId, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { cx, focusRing } from '@/components/ui/classes';
import type { TallyQuestion } from '@/services/requests/getSurveyTally';
import {
  fractionNumber,
  leaders,
  levelName,
  optionIds,
  tryFigures,
  type ResultDefinition,
} from './surveyResultFigures';
import { useResultFormat } from './useResultFormat';

type Group = {
  role: number;
  name: string;
  question: TallyQuestion;
  weighting?: TallyQuestion['weighting'];
  // A weighted count is chosen, but these answers can only be counted plainly.
  unweighted?: boolean;
};

// One line per role, so a folded question still says what people answered.
function useFinding(definition: ResultDefinition) {
  const t = useTranslations('surveyResults');
  const { num, percent, label } = useResultFormat(definition);
  function leader(
    scores: Record<string, number>,
    text: (score: number) => string,
  ) {
    const top = leaders(scores);
    if (!top.length) return null;
    return top.length > 1
      ? t('findingTied', { n: top.length })
      : t('findingLead', {
          option: top[0] === 'none' ? t('none') : label(Number(top[0])),
          value: text(scores[top[0]]),
        });
  }
  return ({ question, weighting }: Group) => {
    if (!question.answered) return null;
    if (weighting) {
      const { shares, averages, median, mean } = weighting;
      if (median != null)
        return t('weightedNumbers', {
          median: num(median),
          mean: num(fractionNumber(mean) ?? median),
        });
      const scores: Record<string, number> = {};
      for (const { option, share } of shares ?? [])
        if (share) scores[option] = fractionNumber(share) ?? 0;
      for (const { option, average } of averages ?? [])
        if (average) scores[option] = fractionNumber(average) ?? 0;
      return averages || Object.values(scores).some(Boolean)
        ? leader(scores, averages ? num : percent)
        : null;
    }
    const data = tryFigures(question);
    if (!data) return null;
    const share = (n: number) => percent(n / question.answered);
    switch (data.tag) {
      case 1:
      case 2: {
        const scores: Record<string, number> = { ...data.option_counts };
        if (data.tag === 2 && data.none_selected)
          scores.none = data.none_selected;
        return Object.values(scores).some(Boolean)
          ? leader(scores, share)
          : null;
      }
      case 3:
        return leader(data.first_preferences, share);
      case 4:
        return data.median === null
          ? null
          : t('medianRating', { value: num(data.median) });
      case 5: {
        const totals = Object.fromEntries(
          Object.entries(data.points_total).map(([id, n]) => [id, Number(n)]),
        );
        const sum = Object.values(totals).reduce((a, b) => a + b, 0);
        return sum ? leader(totals, (n) => percent(n / sum)) : null;
      }
      case 6: {
        const { options } = data;
        const scores: Record<string, number> = {};
        for (const id of optionIds(definition, options)) {
          const item = options[id];
          if (!item?.count) continue;
          const { summary } = item;
          scores[id] = Number(
            'mean' in summary ? summary.mean : summary.median_level,
          );
        }
        return leader(scores, (n) => levelName(definition, n) ?? num(n));
      }
      default:
        return null;
    }
  };
}

export function SurveyQuestionCard({
  definition,
  groups,
  rule,
  lead,
  single,
  open,
  onToggle,
  children,
}: {
  definition: ResultDefinition;
  groups: Group[];
  rule?: ReactNode;
  // The result in one sentence, for a question that has one.
  lead?: ReactNode;
  // The survey's only question: always open, with its result as the headline.
  single?: boolean;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('surveyResults');
  const id = useId();
  const finding = useFinding(definition);
  const number = definition.question_index + 1;
  const findings = groups.flatMap((group) => {
    const { name, role } = group;
    const text = finding(group);
    if (!text) return [];
    return [
      {
        role,
        name,
        text: group.unweighted ? `${text} · ${t('credential')}` : text,
      },
    ];
  });
  if (single)
    return (
      <article className="border-border-subtle bg-surface-raised space-y-space-5 p-space-4 md:p-space-5 rounded-medium border">
        <div>
          <h2 className="text-text-secondary wrap-anywhere">
            {definition.prompt || t('question', { n: number })}
          </h2>
          {lead && (
            <p className="type-title-lg mt-space-1 text-balance wrap-anywhere empty:hidden">
              {lead}
            </p>
          )}
        </div>
        {rule && <div className="text-text-secondary">{rule}</div>}
        {children}
      </article>
    );
  return (
    <article className="border-border-subtle bg-surface-raised rounded-medium border">
      <h3 className="type-title-sm wrap-anywhere">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={onToggle}
          className={cx(
            'gap-space-4 p-space-4 md:p-space-5 rounded-medium flex w-full cursor-pointer items-start text-start',
            focusRing,
          )}
        >
          <span className="min-w-0 flex-1">
            {definition.prompt
              ? `${number}. ${definition.prompt}`
              : t('question', { n: number })}
          </span>
          <span aria-hidden="true" className="text-action-primary">
            {open ? '−' : '+'}
          </span>
        </button>
      </h3>
      {!open && findings.length > 0 && (
        <ul className="text-text-secondary -mt-space-2 space-y-space-1 px-space-4 pb-space-4 md:px-space-5 md:pb-space-5 wrap-anywhere">
          {findings.map(({ role, name, text }) => (
            <li key={role}>{t('findingByRole', { role: name, text })}</li>
          ))}
        </ul>
      )}
      <div
        id={id}
        hidden={!open}
        className="space-y-space-5 px-space-4 pb-space-5 md:px-space-5 md:pb-space-5"
      >
        {open && (
          <>
            {rule && (
              <div className="text-text-secondary -mt-space-2">{rule}</div>
            )}
            {lead && (
              <p className="type-body-large wrap-anywhere empty:hidden">
                {lead}
              </p>
            )}
            {children}
          </>
        )}
      </div>
    </article>
  );
}
