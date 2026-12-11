export type MetricsScope = 'directory' | 'home';

export const metricsQueryKey = ['metrics'] as const;

/** Browser cache key of one metrics scope; unscoped metrics keep the bare key. */
export const metricsQueryKeyFor = (scope?: MetricsScope) =>
  scope ? [...metricsQueryKey, scope] : metricsQueryKey;

export const METRICS_REFRESH_AFTER_MS = 60_000;
