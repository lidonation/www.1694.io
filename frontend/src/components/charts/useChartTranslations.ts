'use client';
import english from '../../../messages/analytics-charts.en.json';
import { useFeatureTranslations } from '@/hooks/useFeatureTranslations';

export function useChartTranslations() {
  return useFeatureTranslations('analyticsCharts', english);
}
