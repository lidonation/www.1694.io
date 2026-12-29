'use client';
import { useId, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { Money } from '@/components/formatting/Money';
import { Icon } from '@/components/ui/Icon';
import { useLocale, useTranslations } from 'next-intl';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import {
  getDRepPopulation,
  type Cohort,
} from '@/services/requests/getDRepPopulation';
import { drepCohorts, type DRepPopulationMode } from './drepAnalytics.types';

const groups = ['active', 'registered'] as const;

export function DRepPopulationControl({
  mode,
  onChange,
}: {
  mode: DRepPopulationMode;
  onChange: (value: DRepPopulationMode) => void;
}) {
  const t = useTranslations('analytics.dreps.cohort');
  const labelId = useId();
  return (
    <div className="gap-space-3 flex flex-wrap items-center">
      <span className="type-label" id={labelId}>
        {t('label')}
      </span>
      <RadioGroup
        className="bg-surface-sunken border-border-subtle rounded-pill p-space-1 flex max-w-full border"
        aria-labelledby={labelId}
        value={mode}
        onValueChange={(value) => {
          const cohort = drepCohorts.find((option) => option === value);
          if (cohort) onChange(cohort);
        }}
      >
        {drepCohorts.map((key) => (
          <Radio
            key={key}
            value={key}
            className="type-label text-text-secondary hover:text-text-primary data-checked:bg-action-primary data-checked:text-action-on-primary focus-visible:outline-focus-ring gap-space-1 px-space-2 sm:px-space-3 rounded-pill flex min-h-12 cursor-pointer items-center focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="relative inline-flex size-4" aria-hidden="true">
              <RadioIndicator className="absolute inset-0">
                <Icon name="check" size={16} />
              </RadioIndicator>
            </span>
            {t(key)}
          </Radio>
        ))}
      </RadioGroup>
    </div>
  );
}

export function useDRepPopulationSnapshot() {
  return useQuery({
    queryKey: ['analytics', 'population', CONFIGURED_NETWORK],
    queryFn: ({ signal }) => getDRepPopulation(signal),
    staleTime: 60000,
    retry: false,
    refetchInterval: 60000,
  });
}

export function DRepPopulation({
  mode: controlled,
  onChange,
  showModeControl = true,
}: {
  mode?: DRepPopulationMode;
  onChange?: (value: DRepPopulationMode) => void;
  showModeControl?: boolean;
} = {}) {
  const t = useTranslations('analytics');
  const locale = useLocale();
  const [local, setLocal] = useState<DRepPopulationMode>('active');
  const mode = controlled ?? local;
  const setMode = onChange ?? setLocal;
  const partialNotice = useId();
  const query = useDRepPopulationSnapshot();
  const data = query.data?.kind === 'complete' ? query.data.data : undefined;
  const indexed = query.data?.kind === 'partial' ? query.data.data : undefined;
  const columns = groups.filter((key) => mode === 'compare' || key === mode);
  const indexedValues = indexed && {
    active: indexed.activeInDistribution,
    registered: indexed.registeredAtEpochStart,
  };
  const indexedColumns = controlled ? columns : groups;
  const count = (n: number) => n.toLocaleString(locale);
  const pct = (n: number | null | undefined) =>
    n == null
      ? '—'
      : (n / 100).toLocaleString(locale, {
          style: 'percent',
          maximumFractionDigits: 2,
        });
  const ada = (n: string | null) => <Money lovelace={n} context="plain" />;
  const rows: [string, (c: Cohort) => ReactNode][] = [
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
        <h2 className="type-title-lg">{title}</h2>
        {showModeControl && (data || controlled) && (
          <DRepPopulationControl mode={mode} onChange={setMode} />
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
      {indexedValues && mode !== 'retired' && (
        <div className="mt-space-3 overflow-x-auto">
          <table
            aria-describedby={partialNotice}
            className="type-body-small w-full tabular-nums"
          >
            <caption className="sr-only">
              {t('dreps.population.indexedCounts')}
            </caption>
            <tbody>
              {indexedColumns.map((key) => (
                <tr key={key} className="border-t border-current/10">
                  <th className="py-space-2 text-start font-normal" scope="row">
                    {t(
                      key === 'active'
                        ? 'dreps.population.activeInDistribution'
                        : 'dreps.population.registeredAtEpochStart',
                    )}
                  </th>
                  <td className="ps-space-3 text-end">
                    {count(indexedValues[key])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mode === 'retired' && data?.retired && (
        <p className="type-body-small mt-space-3">
          {t('dreps.cohort.retiredSnapshot', {
            epoch: data.chainEpoch,
            count: data.retired.count,
          })}
        </p>
      )}
      {mode === 'retired' &&
        !query.isPending &&
        !query.isError &&
        !data?.retired && (
          <p className="type-body-small mt-space-3">
            {t('dreps.cohort.snapshotUnavailable')}
          </p>
        )}
      {data && mode !== 'retired' && (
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
          {columns.map((key) => {
            const c = data.populations[key];
            const backed = c.count - c.zeroStake;
            const coverage = c.count ? (100 * backed) / c.count : null;
            const tone =
              key === 'active' ? 'text-primary' : 'text-text-primary';
            return (
              <div key={key} className="mt-space-4">
                <h3 className="type-label">{t(`dreps.${key}`)}</h3>
                <dl className="bg-surface-raised border-border-subtle rounded-medium shell:grid-cols-4 my-space-3 gap-space-4 p-space-5 grid grid-cols-2 border">
                  {(
                    [
                      ['DReps', count(c.count)],
                      [
                        t('dreps.population.stake'),
                        <Money
                          key="stake"
                          lovelace={c.delegatedLovelace}
                          context="headline"
                        />,
                      ],
                      [
                        t('dreps.population.addresses'),
                        count(c.delegatingAddresses),
                      ],
                      [t('dreps.population.voted'), pct(c.everVotedPercent)],
                    ] satisfies [string, ReactNode][]
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt className="type-caption text-text-secondary">
                        {label}
                      </dt>
                      <dd
                        className={`type-title-lg font-bold tabular-nums ${tone}`}
                      >
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="shell:grid-cols-3 gap-space-3 grid">
                  <div className="bg-surface-raised border-border-subtle rounded-medium gap-space-3 p-space-4 flex items-center justify-evenly border">
                    <svg
                      className={`size-28 ${tone}`}
                      viewBox="0 0 120 120"
                      role="img"
                      aria-label={`${t('dreps.coverage')}: ${pct(coverage)}`}
                    >
                      <circle
                        cx="60"
                        cy="60"
                        r="49"
                        fill="none"
                        stroke="currentColor"
                        strokeOpacity="0.12"
                        strokeWidth="12"
                      />
                      <circle
                        cx="60"
                        cy="60"
                        r="49"
                        pathLength="100"
                        strokeDasharray={`${coverage ?? 0} 100`}
                        transform="rotate(-90 60 60)"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="12"
                      />
                      <text
                        x="60"
                        y="65"
                        textAnchor="middle"
                        fill="currentColor"
                        fontSize="16"
                      >
                        {pct(coverage)}
                      </text>
                    </svg>
                    <div>
                      {t('dreps.coverage')}
                      <p className="font-bold">
                        {count(backed)} / {count(c.count)}
                      </p>
                      <p className="type-caption">
                        {t('dreps.population.zero')}: {count(c.zeroStake)}
                      </p>
                    </div>
                  </div>
                  <div className="bg-surface-raised border-border-subtle rounded-medium p-space-4 border">
                    <h4 className="type-label">{t('dreps.concentration')}</h4>
                    {([10, 25, 50, 100] as const).map((n) => {
                      const value = c.concentration?.[`top${n}`];
                      return (
                        <div key={n} className="type-caption mt-space-2">
                          <div className="flex justify-between">
                            <span>{t('dreps.population.top', { n })}</span>
                            {pct(value)}
                          </div>
                          {value != null && (
                            <svg
                              aria-hidden="true"
                              className={`h-1.5 w-full ${tone}`}
                            >
                              <rect
                                width="100%"
                                height="100%"
                                fill="currentColor"
                                opacity=".1"
                              />
                              <rect
                                width={`${value}%`}
                                height="100%"
                                fill="currentColor"
                              />
                            </svg>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <dl className="bg-surface-raised border-border-subtle rounded-medium gap-space-3 p-space-4 flex flex-col justify-center border">
                    {(
                      [
                        ['mean', c.meanLovelace],
                        ['median', c.medianLovelace],
                      ] as const
                    ).map(([label, value]) => (
                      <div key={label}>
                        <dt className="type-caption text-text-secondary">
                          {t(`dreps.population.${label}`)}
                        </dt>
                        <dd className="type-title-sm wrap-anywhere tabular-nums">
                          {ada(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            );
          })}
          <details className="mt-space-3">
            <summary className="type-label py-space-3 cursor-pointer">
              {t('keyFigures')}
            </summary>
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
                    <th scope="col" className="py-space-2 text-start">
                      {t('keyFigures')}
                    </th>
                    {columns.map((key) => (
                      <th key={key} scope="col" className="ps-space-3 text-end">
                        {t(`dreps.${key}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([label, render]) => (
                    <tr key={label} className="border-t border-current/10">
                      <th
                        className="py-space-2 text-start font-normal"
                        scope="row"
                      >
                        {label}
                      </th>
                      {columns.map((key) => (
                        <td
                          className="ps-space-3 text-end whitespace-nowrap"
                          key={key}
                        >
                          {render(data.populations[key])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
