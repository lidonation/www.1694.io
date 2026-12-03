'use client';
import { getTreasuryAnalytics } from '@/services/requests/getTreasuryAnalytics';
import type { AnalyticsPeriod } from '@/components/analytics/analytics.types';
import { useAnalyticsHistory } from './useAnalyticsHistory';

export function useTreasuryAnalytics(period: AnalyticsPeriod | null) {
  return useAnalyticsHistory('treasury', period, getTreasuryAnalytics);
}
