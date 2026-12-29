'use client';

import { useFormatter, useTranslations } from 'next-intl';
import type { TallyQuestion } from '@/services/requests/getSurveyTally';
import {
  fractionNumber,
  leaders,
  type ResultDefinition,
} from './surveyResultFigures';
import { useResultFormat } from './useResultFormat';

export type ChoiceRow = {
  role: number;
  name: string;
  // The same role as it reads in the middle of a sentence.
  inline: string;
  answered: number;
  skipped: number;
  counts: Record<string, number>;
  weighting?: TallyQuestion['weighting'];
};

// A column per option only stays readable for a few short labels. On a phone the
// longest words set the width, and about 24 letters fit beside the role.
export function fitsTable(labels: string[]) {
  const widest = labels.map((label) =>
    Math.max(...label.split(/\s+/).map((word) => word.length)),
  );
  return (
    labels.length > 0 &&
    labels.length <= 4 &&
    labels.every((label) => label.length <= 24) &&
    widest.reduce((sum, n) => sum + n, 0) <= 24
  );
}

function choiceShare({ weighting, counts, answered }: ChoiceRow, id: number) {
  if (!weighting) return answered ? (counts[id] ?? 0) / answered : 0;
  const share = weighting.shares?.find(({ option }) => option === id)?.share;
  return fractionNumber(share) ?? 0;
}

// The result in words: which option leads, and among whom.
export function SurveyLead({
  rows,
  ids,
  definition,
}: {
  rows: ChoiceRow[];
  ids: number[];
  definition: ResultDefinition;
}) {
  const t = useTranslations('surveyResults');
  const fmt = useFormatter();
  const { label } = useResultFormat(definition);
  const groups = new Map<number | 'tied', string[]>();
  for (const row of rows) {
    const shares = Object.fromEntries(
      ids.map((id) => [id, choiceShare(row, id)]),
    );
    // Skipped questions and answers that weigh nothing lead nothing.
    if (!Object.values(shares).some(Boolean)) continue;
    const top = leaders(shares);
    const key = top.length > 1 ? 'tied' : Number(top[0]);
    groups.set(key, [...(groups.get(key) ?? []), row.inline]);
  }
  const answered = rows.reduce((sum, row) => sum + row.answered, 0);
  const [only] = groups.keys();
  if (only === undefined) return null;
  if (answered === 1 && only !== 'tied')
    return t('leadOnly', { option: label(only) });
  return [...groups]
    .map(([key, names]) => {
      const roles = fmt.list(names, { type: 'conjunction' });
      return key === 'tied'
        ? t('leadTied', { roles })
        : t('leadOption', { option: label(key), roles });
    })
    .join(' ');
}

export function SurveyChoiceTable({
  rows,
  ids,
  definition,
}: {
  rows: ChoiceRow[];
  ids: number[];
  definition: ResultDefinition;
}) {
  const t = useTranslations('surveyResults');
  const { num, percent, label } = useResultFormat(definition);
  return (
    <table className="w-full tabular-nums">
      <caption className="sr-only">{t('choices')}</caption>
      <thead>
        <tr className="type-label text-text-secondary align-bottom">
          <th scope="col" className="py-space-2 text-start">
            {t('role')}
          </th>
          <td aria-hidden="true" className="hidden w-1/3 md:table-cell" />
          {ids.map((id, i) => (
            <th
              key={id}
              scope="col"
              className="py-space-2 ps-space-3 md:ps-space-5 text-end wrap-anywhere"
            >
              <svg
                aria-hidden="true"
                className="me-space-2 hidden size-2.5 md:inline"
              >
                <rect
                  width="100%"
                  height="100%"
                  fill={`var(--data-${i + 1})`}
                />
              </svg>
              {label(id)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const { role, name, answered, skipped, counts, weighting } = row;
          const shares = ids.map((id) => choiceShare(row, id));
          const best = Math.max(...shares);
          return (
            <tr key={role} className="border-border-subtle border-t">
              <th scope="row" className="py-space-3 text-start">
                <span className="type-label block">{name}</span>
                <span className="type-body-small text-text-secondary block font-normal">
                  {t('answered', { n: answered })}
                  {skipped > 0 && <> · {t('abstained', { n: skipped })}</>}
                </span>
              </th>
              <td
                aria-hidden="true"
                className="ps-space-5 hidden md:table-cell"
              >
                <svg
                  viewBox="0 0 100 10"
                  preserveAspectRatio="none"
                  className="bg-surface-sunken rounded-small block h-3 w-full"
                >
                  {shares.map((share, i) => (
                    <rect
                      key={ids[i]}
                      x={
                        100 * shares.slice(0, i).reduce((sum, n) => sum + n, 0)
                      }
                      width={100 * share}
                      height="10"
                      fill={`var(--data-${i + 1})`}
                    />
                  ))}
                </svg>
              </td>
              {ids.map((id, i) => (
                <td
                  key={id}
                  className="py-space-3 ps-space-3 md:ps-space-5 text-end"
                >
                  <span
                    className={
                      best > 0 && shares[i] === best
                        ? 'type-body-strong block'
                        : 'block'
                    }
                  >
                    {percent(shares[i])}
                  </span>{' '}
                  <span className="type-body-small text-text-secondary block">
                    {weighting
                      ? t('outOf', { n: counts[id] ?? 0, total: answered })
                      : num(counts[id] ?? 0)}
                  </span>
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
