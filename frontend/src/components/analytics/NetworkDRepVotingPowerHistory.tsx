'use client';

import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useNow, useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { ChartCard } from '@/components/charts/ChartCard';
import {
  ChartTableSwitch,
  useChartTable,
} from '@/components/charts/ChartTableSwitch';
import { formatChartValue } from '@/components/charts/chartGeometry';
import type { ChartRow } from '@/components/charts/chart.types';
import type { TableColumn } from '@/components/ui/Table';
import {
  analyticsCalendar,
  epochBoundary,
  epochPresets,
} from '@/lib/analyticsEpochs';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import { getNetworkDRepVotingPower } from '@/services/requests/getNetworkDRepVotingPower';

export function NetworkDRepVotingPowerHistory() {
  const id = useId();
  const t = useTranslations('networkDRepVotingPowerHistory');
  const chart = useTranslations('analytics.chart');
  const locale = useLocale();
  const [table, setTable] = useChartTable();
  const now = useNow({ updateInterval: 60_000 }).getTime();
  const calendar = analyticsCalendar.preview;
  const to =
    calendar.anchorEpoch +
    Math.floor((now - calendar.anchor) / calendar.length) -
    1;
  const period = epochPresets(to, calendar).recent;
  const query = useQuery({
    queryKey: ['network-drep-voting-power', period.from, period.to],
    queryFn: ({ signal }) => getNetworkDRepVotingPower(period, signal),
    enabled: to >= 0,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (to < 0) return null;

  const points = query.isError ? [] : (query.data?.epochs ?? []);
  const byEpoch = new Map(points.map((point) => [point.epoch, point]));
  const rows = Array.from({ length: to - period.from + 1 }, (_, i) => {
    const epoch = period.from + i;
    const point = byEpoch.get(epoch);
    return {
      id: String(epoch),
      epoch,
      ended: epochBoundary(epoch + 1, calendar).toISOString(),
      values: {
        credentials: point?.credentialed_drep_count ?? null,
        credentialed: lovelaceAdaValue(
          point?.credentialed_voting_power_lovelace,
        ),
        abstain: lovelaceAdaValue(point?.always_abstain_lovelace),
        noConfidence: lovelaceAdaValue(point?.always_no_confidence_lovelace),
      },
    };
  });
  const series = [
    { key: 'credentialed', label: t('credentialedPower') },
    { key: 'abstain', label: t('alwaysAbstain') },
    { key: 'noConfidence', label: t('alwaysNoConfidence') },
  ];
  const latest = points.at(-1);
  const columns: TableColumn<ChartRow>[] = [
    { key: 'epoch', header: chart('epoch'), cell: (row) => row.epoch },
    {
      key: 'credentials',
      header: t('credentialCount'),
      align: 'end',
      cell: (row) => formatChartValue(row.values.credentials, 'count', locale),
    },
    ...series.map(({ key, label }) => ({
      key,
      header: label,
      mono: true,
      align: 'end' as const,
      cell: (row: ChartRow) => formatChartValue(row.values[key], 'ada', locale),
    })),
  ];
  const switchLabel = table ? t('showChart') : t('showTable');
  const pendingStatus = query.isPending ? 'loading' : 'ready';
  return (
    <section
      aria-label={t('title')}
      className="gap-space-3 pb-space-9 flex min-w-0 flex-col"
    >
      {latest && (
        <div className="self-end">
          <ChartTableSwitch
            table={table}
            onChange={setTable}
            label={switchLabel}
            action={switchLabel}
            controls={`${id}-power`}
            description={table ? t('tableActive') : t('chartActive')}
          />
        </div>
      )}
      <div id={`${id}-power`}>
        <ChartCard
          title={t('title')}
          definition={t('definition')}
          definitionsHref={`#${id}-coverage`}
          unitDescription={t('unit')}
          source={t('source')}
          period={period}
          kind="line"
          unit="ada"
          series={series}
          rows={rows}
          tableColumns={columns}
          onRecordFrom={period.from}
          updatedEpoch={latest?.epoch ?? null}
          view={table ? 'table' : 'chart'}
          status={query.isError ? 'error' : pendingStatus}
          onRetry={() => {
            void query.refetch();
          }}
          sentence={() =>
            latest
              ? t.rich('latest', {
                  epoch: latest.epoch,
                  ...moneyValues({
                    amount: {
                      lovelace: latest.credentialed_voting_power_lovelace,
                      context: 'signing',
                    },
                  }),
                  count: latest.credentialed_drep_count,
                })
              : t('noSnapshots')
          }
        />
      </div>
      <p id={`${id}-coverage`} className="type-caption text-text-secondary">
        {t('coverage')}
      </p>
    </section>
  );
}
