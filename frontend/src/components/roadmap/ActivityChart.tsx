'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { focusRing, cx } from '@/components/ui/classes';
import type { Bucket } from './projectActivity';

const fills = ['bg-data-1', 'bg-data-2'];

/** Two counts side by side per day, week or month, with the same numbers as a table. */
export function ActivityChart({
  title,
  series,
  data,
  monthly,
}: {
  title: string;
  series: readonly [string, string];
  data: readonly Bucket[];
  monthly: boolean;
}) {
  const t = useTranslations('roadmapPage');
  const format = useFormatter();
  const highest = Math.max(1, ...data.flatMap(({ values }) => values));
  const day = (from: string) =>
    format.dateTime(new Date(from), {
      ...(monthly
        ? { month: 'short', year: 'numeric' }
        : { day: 'numeric', month: 'short' }),
      timeZone: 'UTC',
    });
  const reading = ({ from, values }: Bucket) =>
    `${day(from)}: ${series.map((name, index) => `${name} ${format.number(values[index])}`).join(', ')}`;
  return (
    <div className="space-y-3">
      <ul className="type-body-small flex flex-wrap gap-x-4 gap-y-1">
        {series.map((name, index) => (
          <li key={name} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cx('size-3 rounded-sm', fills[index])}
            />
            {name}
          </li>
        ))}
      </ul>
      <div aria-hidden="true">
        <div className="flex gap-2">
          <div className="type-caption flex h-40 flex-col justify-between text-end">
            <span>{format.number(highest)}</span>
            <span>0</span>
          </div>
          <div className="border-border-subtle flex h-40 min-w-0 flex-1 border-y">
            {data.map((bucket) => (
              <div
                key={bucket.from}
                title={reading(bucket)}
                className="ui-hover:bg-surface-sunken flex min-w-0 flex-1 items-end justify-center gap-0.5 px-px"
              >
                {bucket.values.map((count, index) => (
                  <div
                    key={series[index]}
                    className={cx(
                      'max-w-5 flex-1 rounded-t-sm',
                      count > 0 && 'min-h-0.5',
                      fills[index],
                    )}
                    style={{ height: `${(count / highest) * 100}%` }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        {data.length > 0 && (
          <div className="type-caption mt-1 flex justify-between ps-6">
            <span>{day(data[0].from)}</span>
            {data.length > 1 && <span>{day(data[data.length - 1].from)}</span>}
          </div>
        )}
      </div>
      <details className="type-body-small">
        <summary
          className={cx(
            'text-action-primary w-fit cursor-pointer py-2 underline',
            focusRing,
          )}
        >
          {t('showNumbers')}
        </summary>
        <table className="w-full text-start">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              {[t('starting'), ...series].map((name) => (
                <th key={name} scope="col" className="py-1 text-start">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map(({ from, values }) => (
              <tr key={from} className="border-border-subtle border-t">
                <th scope="row" className="py-1 text-start font-normal">
                  {day(from)}
                </th>
                {values.map((count, index) => (
                  <td key={series[index]}>{format.number(count)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
