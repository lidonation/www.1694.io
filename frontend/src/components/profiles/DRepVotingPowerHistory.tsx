'use client';

import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNow, useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { ChartCard } from '@/components/charts/ChartCard';
import {
  ChartTableSwitch,
  useChartTable,
} from '@/components/charts/ChartTableSwitch';
import {
  analyticsCalendar,
  epochBoundary,
  epochPresets,
} from '@/lib/analyticsEpochs';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import {
  getDRepVotingPowerHistory,
  type DRepVotingPowerPeriod,
} from '@/services/requests/getDRepVotingPowerHistory';

export function PreviewDRepVotingPowerHistory({
  credential,
}: {
  credential: string;
}) {
  const now = useNow({ updateInterval: 60_000 }).getTime();
  const calendar = analyticsCalendar.preview;
  const to =
    calendar.anchorEpoch +
    Math.floor((now - calendar.anchor) / calendar.length) -
    1;
  if (to < 0) return null;
  return (
    <DRepVotingPowerHistory
      credential={credential}
      period={epochPresets(to, calendar).recent}
    />
  );
}

export function DRepVotingPowerHistory({
  credential,
  period,
}: {
  credential: string;
  period: DRepVotingPowerPeriod;
}) {
  const id = useId();
  const t = useTranslations('profileVotingPowerHistory');
  const [table, setTable] = useChartTable();
  const query = useQuery({
    queryKey: ['drep-voting-power-history', credential, period.from, period.to],
    queryFn: ({ signal }) =>
      getDRepVotingPowerHistory(credential, period, signal),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const points = query.isError ? [] : (query.data?.epochs ?? []);
  const byEpoch = new Map(
    points.map((point) => [point.epoch, point.voting_power_lovelace]),
  );
  const rows = Array.from({ length: period.to - period.from + 1 }, (_, i) => {
    const epoch = period.from + i;
    return {
      id: String(epoch),
      epoch,
      ended: epochBoundary(epoch + 1, analyticsCalendar.preview).toISOString(),
      values: { power: lovelaceAdaValue(byEpoch.get(epoch)) },
    };
  });
  const latest = points.at(-1);
  const hasData = points.length > 0;
  return (
    <section
      aria-label={t('title')}
      className="gap-space-3 flex min-w-0 flex-col"
    >
      {hasData && (
        <div className="self-end">
          <ChartTableSwitch
            table={table}
            onChange={setTable}
            label={table ? t('showChart') : t('showTable')}
            action={table ? t('showChart') : t('showTable')}
            controls={`${id}-power`}
            description={table ? t('tableActive') : t('chartActive')}
          />
        </div>
      )}
      <div id={`${id}-power`}>
        <ChartCard
          title={t('title')}
          definition={t('definition')}
          definitionsHref={`#${id}-definition`}
          unitDescription={t('unit')}
          source={t('source')}
          period={period}
          kind="line"
          unit="ada"
          series={[{ key: 'power', label: t('power') }]}
          rows={rows}
          onRecordFrom={period.from}
          updatedEpoch={latest?.epoch ?? null}
          view={table ? 'table' : 'chart'}
          status={
            query.isPending ? 'loading' : query.isError ? 'error' : 'ready'
          }
          onRetry={() => {
            void query.refetch();
          }}
          sentence={() =>
            latest
              ? t.rich('latest', {
                  epoch: latest.epoch,
                  ...moneyValues({
                    amount: {
                      lovelace: latest.voting_power_lovelace,
                      context: 'signing',
                    },
                  }),
                })
              : t('noSnapshots')
          }
        />
      </div>
      <p id={`${id}-definition`} className="type-caption text-text-secondary">
        {t('coverage')}
      </p>
    </section>
  );
}
