import type { ReactNode } from 'react';
import type { ChartCardProps } from '@/components/charts/chart.types';
import type { MetricsFreshness } from '../../../types/commonTypes';

export type AnalyticsTab =
  'treasury' | 'dreps' | 'governance-actions' | 'voting-bodies' | 'delegation';
/** Tabs with a shipped page, in navigation order. */
export const shippedAnalyticsTabs = [
  'treasury',
  'dreps',
  'governance-actions',
  'voting-bodies',
  'delegation',
] as const satisfies readonly AnalyticsTab[];
export type AnalyticsPeriod = { from: number; to: number };
// The same values a chart card takes, so a tab passes the view straight through.
export type AnalyticsView = NonNullable<ChartCardProps['view']>;

export type AnalyticsFigure = {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  source?: string;
};

export type AnalyticsChart = {
  fullWidth?: boolean;
  id: string;
  title: string;
  unit: string;
  source: string;
  firstEpoch: number;
  render: (selection: {
    view: AnalyticsView;
    period: AnalyticsPeriod;
    // Charts and text must not suggest that data exists beyond this epoch.
    lastUpdatedEpoch?: number;
  }) => ReactNode;
};

export type AnalyticsContent = {
  pairedCharts?: boolean;
  figures?: readonly AnalyticsFigure[];
  charts?: readonly AnalyticsChart[];
  definitions?: readonly { term: string; description: ReactNode }[];
};

export type AnalyticsData =
  | { status: 'loading' | 'error' }
  | {
      status: 'ready';
      metrics: MetricsFreshness;
      currentEpoch: number;
      refreshingFailed?: boolean;
      unavailableSources?: readonly string[];
    };
