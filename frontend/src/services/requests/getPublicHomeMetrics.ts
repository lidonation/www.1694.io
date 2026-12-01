import { urls } from '@/constants/urls';
import { metricsResponse } from '@/lib/metricsResponse';
import type { Metrics } from '../../../types/commonTypes';

export async function getPublicHomeMetrics(): Promise<Metrics | undefined> {
  try {
    const url = new URL(
      `${urls.baseServerUrl.replace(/\/$/, '')}/misc/metrics`,
    );
    if (!['http:', 'https:'].includes(url.protocol)) return undefined;
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
      redirect: 'error',
    });
    if (!response.ok) return undefined;
    const parsed = metricsResponse.safeParse(await response.json());
    return parsed.success ? (parsed.data as Metrics) : undefined;
  } catch {
    return undefined;
  }
}
