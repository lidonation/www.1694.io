import { metricsResponse } from '@/lib/metricsResponse';
import { getPublicJson } from './getPublicJson';
import type { Metrics } from '../../../types/commonTypes';

export const getPublicHomeMetrics = () =>
  getPublicJson<Metrics>('misc/metrics', metricsResponse, { scope: 'home' });
