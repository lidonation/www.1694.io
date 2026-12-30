'use client';

import { useSearchParams } from 'next/navigation';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { readAnalyticsAddress } from '@/lib/analyticsAddress';
import { analyticsCalendar } from '@/lib/analyticsEpochs';
import { useTreasuryAnalytics } from '@/hooks/useTreasuryAnalytics';
import { useTreasuryContent } from './TreasuryCards';
import { AnalyticsFrame } from './AnalyticsFrame';
import { shippedAnalyticsTabs, type AnalyticsData } from './analytics.types';
import type { AnalyticsPart } from './treasury.types';

export function TreasuryAnalytics() {
  const search = useSearchParams().toString();
  const period = readAnalyticsAddress(
    '/analytics',
    new URLSearchParams(search),
    null,
  ).period;
  const treasury = useTreasuryAnalytics(period);
  const retry = () => {
    void treasury.refetch();
  };
  const content = useTreasuryContent(treasury.data, retry);
  let data: AnalyticsData = {
    status: treasury.isLoading ? 'loading' : 'error',
  };
  if (treasury.data) {
    const response = treasury.data;
    const parts: AnalyticsPart<unknown>[] = [
      response.pots,
      response.income,
      response.out,
      response.withdrawals,
      response.donations,
      response.netChangeLimit,
      response.byRecipient,
    ];
    const available = parts.filter((p) => p.status !== 'unavailable');
    const epochs = available.flatMap((p) =>
      p.source.latestEpoch === null ? [] : [p.source.latestEpoch],
    );
    const reads = available
      .flatMap((p) => (p.source.readAt ? [p.source.readAt] : []))
      .sort();
    data = {
      status: 'ready',
      currentEpoch: response.chainEpoch ?? response.period.to,
      metrics: {
        chainEpoch: response.chainEpoch,
        epoch: epochs.length ? Math.max(...epochs) : null,
        updatedAt: reads.at(-1) ?? null,
      },
      refreshingFailed: treasury.isError,
      unavailableSources: [
        ...new Set(
          [
            ...parts,
            // A site that does not track the contracts has nothing that failed.
            ...(response.distribution &&
            response.distribution.reading?.state !== 'off'
              ? [response.distribution.flows]
              : []),
          ]
            .filter((p) => p.status === 'unavailable')
            .map((p) => p.source.name),
        ),
      ],
    };
  }
  return (
    <AnalyticsFrame
      tabs={shippedAnalyticsTabs}
      calendar={analyticsCalendar[CONFIGURED_NETWORK]}
      content={content}
      data={data}
      refreshing={treasury.isFetching}
      onRetry={retry}
    />
  );
}
