'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { focusRing, cx } from '@/components/ui/classes';
import type { Bucket } from './projectActivity';

const fills = ['bg-data-1', 'bg-data-2'];

/** One or two counts per day, week or month, with the same numbers as a table. */
export function ActivityChart({
  title,
  series,
  data,
  monthly = false,
  marks,
}: {
  title: string;
  series: readonly [string, string?];
  data: readonly Bucket[];
  monthly?: boolean;
  /** Sets some of the periods of a single count apart. */
  marks?: {
    from: ReadonlySet<string>;
    label: string;
    others: string;
    /** What the table says beside a marked period. */
    note: string;
  };
}) {
  const t = useTranslations('roadmapPage');
  const format = useFormatter();
  const names = series.filter((name) => name !== undefined);
  const legend = marks ? [marks.others, marks.label] : names;
  const marked = (from: string) => marks?.from.has(from) ?? false;
  const years = new Set(data.map(({ from }) => from.slice(0, 4)));
  const highest = Math.max(1, ...data.flatMap(({ values }) => values));
  const day = (from: string) =>
    format.dateTime(new Date(from), {
      ...(monthly
        ? { month: 'short', year: 'numeric' }
        : {
            day: 'numeric',
            month: 'short',
            ...(years.size > 1 && { year: 'numeric' }),
          }),
      timeZone: 'UTC',
    });
  const reading = ({ from, values }: Bucket) =>
    `${day(from)}: ${names.map((name, index) => `${name} ${format.number(values[index])}`).join(', ')}${marked(from) ? `, ${marks?.note}` : ''}`;
  return (
    <div className="space-y-space-3">
      <ul className="type-body-small gap-x-space-4 gap-y-space-1 flex flex-wrap">
        {legend.map((name, index) => (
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
                className={cx(
                  'ui-hover:bg-surface-sunken gap-space-1 relative flex min-w-0 flex-1 items-end justify-center',
                  data.length <= 60 && 'px-px',
                )}
              >
                {marked(bucket.from) && (
                  <span
                    data-marked={bucket.from}
                    className="bg-text-primary absolute -bottom-2 size-1.5 rotate-45"
                  />
                )}
                {bucket.values.map((count, index) => (
                  <div
                    key={series[index]}
                    className={cx(
                      'rounded-t-small max-w-5 flex-1',
                      count > 0 && 'min-h-0.5',
                      fills[marked(bucket.from) ? 1 : index],
                    )}
                    style={{ height: `${(count / highest) * 100}%` }}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        {data.length > 0 && (
          <div className="type-caption mt-space-2 ps-space-5 flex justify-between">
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
              {[t('starting'), ...names, ...(marks ? [marks.label] : [])].map(
                (name) => (
                  <th key={name} scope="col" className="py-space-1 text-start">
                    {name}
                  </th>
                ),
              )}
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
                {marks && <td>{marked(from) && marks.note}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
