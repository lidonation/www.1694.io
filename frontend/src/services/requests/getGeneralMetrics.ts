import type { MetricsScope } from '../../../types/metrics';
import axiosInstance from '../axiosInstance';

export const getMetrics = async (scope?: MetricsScope) => {
  const response = scope
    ? await axiosInstance.get('misc/metrics', {
        params: new URLSearchParams({ scope }),
      })
    : await axiosInstance.get('misc/metrics');
  return response.data;
};
