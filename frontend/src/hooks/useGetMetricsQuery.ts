'use client';
import { getMetrics } from '@/services/requests/getGeneralMetrics';
import { Metrics } from '../../types/commonTypes';
import { metricsQueryKey, METRICS_REFRESH_AFTER_MS } from '../../types/metrics';
import { metricsResponse } from '@/lib/metricsResponse';
import { useQuery } from '@tanstack/react-query';

export const useGetMetricsQuery = (scope?: 'directory') => {
  const { data, isLoading, isError, isFetching, refetch } = useQuery<Metrics>({
    queryKey: scope ? [...metricsQueryKey, scope] : metricsQueryKey,
    staleTime: METRICS_REFRESH_AFTER_MS,
    queryFn: async () =>
      metricsResponse.parse(await getMetrics(scope)) as Metrics,
    refetchOnWindowFocus: false,
  });

  return {
    metrics: data,
    isMetricsLoading: isLoading,
    isMetricsError: isError,
    isMetricsFetching: isFetching,
    refetchMetrics: refetch,
  };
};
