'use client';
import { getMetrics } from '@/services/requests/getGeneralMetrics';
import { Metrics } from '../../types/commonTypes';
import {
  metricsQueryKeyFor,
  METRICS_REFRESH_AFTER_MS,
  type MetricsScope,
} from '../../types/metrics';
import { metricsResponse } from '@/lib/metricsResponse';
import { useQuery } from '@tanstack/react-query';

export const useGetMetricsQuery = (
  scope?: MetricsScope,
  { enabled = true } = {},
) => {
  const { data, isLoading, isError, isFetching, refetch } = useQuery<Metrics>({
    queryKey: metricsQueryKeyFor(scope),
    enabled,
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
