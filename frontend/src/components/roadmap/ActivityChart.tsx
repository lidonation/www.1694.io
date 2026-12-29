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
    <div className="space-y-space-3">
      <ul className="type-body-small gap-x-space-4 gap-y-space-1 flex flex-wrap">
        {series.map((name, index) => (
          <li key={name} className="gap-space-2 flex items-center">
            <span
              aria-hidden="true"
              className={cx('rounded-small size-3', fills[index])}
            />
            {name}
          </li>
        ))}
      </ul>
      <div aria-hidden="true">
        <div className="gap-space-2 flex">
          <div className="type-caption flex h-40 flex-col justify-between text-end">
            <span>{format.number(highest)}</span>
            <span>0</span>
          </div>
          <div className="border-border-subtle flex h-40 min-w-0 flex-1 border-y">
            {data.map((bucket) => (
              <div
                key={bucket.from}
                title={reading(bucket)}
                className="ui-hover:bg-surface-sunken gap-space-1 flex min-w-0 flex-1 items-end justify-center px-px"
              >
                {bucket.values.map((count, index) => (
                  <div
                    key={series[index]}
                    className={cx(
                      'rounded-t-small max-w-5 flex-1',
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
          <div className="type-caption mt-space-1 ps-space-5 flex justify-between">
            <span>{day(data[0].from)}</span>
            {data.length > 1 && <span>{day(data[data.length - 1].from)}</span>}
          </div>
        )}
      </div>
      <details className="type-body-small">
        <summary
          className={cx(
            'text-action-primary py-space-2 w-fit cursor-pointer underline',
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
                <th key={name} scope="col" className="py-space-1 text-start">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map(({ from, values }) => (
              <tr key={from} className="border-border-subtle border-t">
                <th scope="row" className="py-space-1 text-start font-normal">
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
