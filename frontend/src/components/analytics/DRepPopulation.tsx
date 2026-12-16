'use client';
import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { useLocale, useTranslations } from 'next-intl';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import {
  getDRepPopulation,
  type Cohort,
} from '@/services/requests/getDRepPopulation';
import { lovelaceToAda } from './DRepAnalyticsContent';

const groups = ['active', 'registered'] as const;
export function DRepPopulation() {
  const t = useTranslations('analytics');
  const locale = useLocale();
  const [mode, setMode] = useState('active');
  const partialNotice = useId();
  const query = useQuery({
    queryKey: ['analytics', 'population', CONFIGURED_NETWORK],
    queryFn: ({ signal }) => getDRepPopulation(signal),
    staleTime: 60000,
    retry: false,
    refetchInterval: 60000,
  });
  const data = query.data?.kind === 'complete' ? query.data.data : undefined;
  const indexed = query.data?.kind === 'partial' ? query.data.data : undefined;
  const columns = groups.filter((key) => mode === 'compare' || key === mode);
  const count = (n: number) => n.toLocaleString(locale);
  const pct = (n: number | null | undefined) =>
    n == null
      ? '—'
      : (n / 100).toLocaleString(locale, {
          style: 'percent',
          maximumFractionDigits: 2,
        });
  const formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
  const ada = (n: string | null) =>
    n === null ? '—' : `₳${formatter.format(lovelaceToAda(n) as `${number}`)}`;
  const rows: [string, (c: Cohort) => string][] = [
    ['DReps', (c) => count(c.count)],
    [t('dreps.population.stake'), (c) => ada(c.delegatedLovelace)],
    [t('dreps.population.mean'), (c) => ada(c.meanLovelace)],
    [t('dreps.population.median'), (c) => ada(c.medianLovelace)],
    [t('dreps.population.zero'), (c) => count(c.zeroStake)],
    [t('dreps.population.addresses'), (c) => count(c.delegatingAddresses)],
    [
      t('dreps.population.voted'),
      (c) => `${count(c.everVoted)} (${pct(c.everVotedPercent)})`,
    ],
  ];
  for (const n of [10, 25, 50, 100] as const)
    rows.push([
      t('dreps.population.top', { n }),
      (c) => pct(c.concentration?.[`top${n}`]),
    ]);
  const title = t('dreps.population.title');
  return (
    <section className="mt-space-6 text-text-primary">
      <div className="gap-space-3 flex flex-wrap items-center justify-between">
        <h2 className="type-title-large">{title}</h2>
        {data && (
          <RadioGroup
            className="gap-space-3 flex flex-wrap"
            aria-label={title}
            value={mode}
            onValueChange={setMode}
          >
            {[...groups, 'compare' as const].map((key) => (
              <label
                key={key}
                className="type-label flex min-h-11 cursor-pointer items-center gap-2"
              >
                <Radio
                  value={key}
                  className="flex size-5 items-center justify-center rounded-full border focus-visible:outline-2"
                >
                  <RadioIndicator className="size-3 rounded-full bg-current" />
                </Radio>
                {key === 'compare'
                  ? t('dreps.population.compare')
                  : t(`dreps.${key}`)}
              </label>
            ))}
          </RadioGroup>
        )}
      </div>
      {query.isError && (
        <p role="status" className="type-body-small">
          {t('dreps.population.error')}{' '}
          <button
            type="button"
            className="min-h-11 underline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {t('tryAgain')}
          </button>
        </p>
      )}
      {query.isPending && <p role="status">{t('loading')}</p>}
      <p
        id={partialNotice}
        role="status"
        className="type-caption text-text-secondary"
      >
        {indexed && t('dreps.population.partial', { epoch: indexed.epoch })}
      </p>
      {indexed && (
        <div className="mt-space-3 overflow-x-auto">
          <table
            aria-describedby={partialNotice}
            className="type-body-small w-full tabular-nums"
          >
            <caption className="sr-only">
              {t('dreps.population.indexedCounts')}
            </caption>
            <tbody>
              <tr className="border-t border-current/10">
                <th className="py-2 text-start font-normal" scope="row">
                  {t('dreps.population.activeInDistribution')}
                </th>
                <td className="ps-3 text-end">
                  {count(indexed.activeInDistribution)}
                </td>
              </tr>
              <tr className="border-t border-current/10">
                <th className="py-2 text-start font-normal" scope="row">
                  {t('dreps.population.registeredAtEpochStart')}
                </th>
                <td className="ps-3 text-end">
                  {count(indexed.registeredAtEpochStart)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <>
          <p className="type-caption text-text-secondary">
            {t('dreps.population.context', {
              epoch: data.chainEpoch,
              power: data.votingPowerEpoch ?? '—',
              inactive: count(data.inactive.count),
            })}{' '}
            ·{' '}
            <time dateTime={data.updatedAt}>
              {new Date(data.updatedAt).toLocaleString(locale, {
                timeZone: 'UTC',
              })}{' '}
              UTC
            </time>
          </p>
          <div
            data-table-scroll
            role="region"
            aria-label={title}
            tabIndex={0}
            className="mt-space-3"
          >
            <table
              className={`type-body-small w-full tabular-nums ${mode === 'compare' ? 'min-w-[36rem]' : 'min-w-80'}`}
            >
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr>
                  <th scope="col" className="py-2 text-start">
                    {t('keyFigures')}
                  </th>
                  {columns.map((key) => (
                    <th key={key} scope="col" className="ps-3 text-end">
                      {t(`dreps.${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, render]) => (
                  <tr key={label} className="border-t border-current/10">
                    <th className="py-2 text-start font-normal" scope="row">
                      {label}
                    </th>
                    {columns.map((key) => (
                      <td className="ps-3 text-end whitespace-nowrap" key={key}>
                        {render(data.populations[key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
