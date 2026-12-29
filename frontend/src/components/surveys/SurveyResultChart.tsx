'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { ChartDataTable } from '@/components/charts/ChartDataTable';
import {
  ChartTableSwitch,
  useChartTable,
} from '@/components/charts/ChartTableSwitch';

export type ResultBar = {
  key: string;
  label: string;
  value: string;
  ratio: number;
};

export function SurveyResultChart({
  rows,
  caption,
}: {
  rows: ResultBar[];
  caption: string;
}) {
  const t = useTranslations('surveyResults');
  const [table, setTable] = useChartTable();
  const id = useId();
  if (!rows.length) return null;
  return (
    <div className="space-y-space-2">
      <ChartTableSwitch
        table={table}
        onChange={setTable}
        label={t(table ? 'showChart' : 'showTable')}
        action={t(table ? 'showChart' : 'showTable')}
        controls={id}
        description={t(table ? 'tableShown' : 'chartShown')}
      />
      <div id={id}>
        {table ? (
          <ChartDataTable
            caption={caption}
            rows={rows}
            rowKey={(row) => row.key}
            columns={[
              { key: 'label', header: t('item'), cell: (row) => row.label },
              {
                key: 'value',
                header: t('value'),
                cell: (row) => row.value,
                align: 'end',
              },
            ]}
          />
        ) : (
          <ul aria-label={caption} className="space-y-space-2">
            {rows.map(({ key, label, value, ratio }) => (
              <li key={key} className="space-y-space-1">
                <div className="type-body-small gap-x-space-3 flex flex-wrap justify-between wrap-anywhere">
                  <span>{label}</span>
                  <span>{value}</span>
                </div>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 100 8"
                  preserveAspectRatio="none"
                  className="bg-surface-sunken rounded-pill block h-2 w-full"
                >
                  <rect
                    x={0}
                    y={0}
                    width={100 * Math.min(1, Math.max(0, ratio))}
                    height={8}
                    fill="var(--data-1)"
                  />
                </svg>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
