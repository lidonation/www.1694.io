'use client';
import { useCallback, useSyncExternalStore } from 'react';
import { notifyManager, useQueryClient } from '@tanstack/react-query';
import type { Metrics } from '../../types/commonTypes';
import { metricsQueryKeyFor, type MetricsScope } from '../../types/metrics';

const notHydrated = () => undefined;

/**
 * Watches the metrics another panel loads, without a cache entry of its own.
 * Even a disabled query creates one, and an entry that exists before a streamed
 * HydrationBoundary makes that boundary defer its seed to an effect: server HTML
 * then shows the loading state and the browser reports a hydration mismatch.
 * Server and hydration renders see no metrics, whichever panel streamed first.
 */
export function useObservedMetrics(scope: MetricsScope) {
  const client = useQueryClient();
  const state = useSyncExternalStore(
    useCallback(
      (changed: () => void) =>
        client.getQueryCache().subscribe(notifyManager.batchCalls(changed)),
      [client],
    ),
    () => client.getQueryState<Metrics>(metricsQueryKeyFor(scope)),
    notHydrated,
  );
  return { metrics: state?.data, isMetricsError: state?.status === 'error' };
}
