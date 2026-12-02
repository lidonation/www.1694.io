import type { ReactNode } from 'react';
export type ChartValue = number | string;
export type ChartKind = 'line' | 'bands' | 'bars' | 'marks';
export type ChartUnit = 'ada' | 'count' | 'percent' | 'epochs';
export type ChartSeries = { key: string; label: string; derived?: boolean };
export type ChartRow = {
  id: string;
  epoch: number;
  ended: string;
  label?: string;
  values: Readonly<Record<string, ChartValue | null>>;
};
export type ChartModel = {
  kind: ChartKind;
  unit: ChartUnit;
  series: readonly ChartSeries[];
  rows: readonly ChartRow[];
  period: { from: number; to: number };
  startAtZero?: boolean;
  stepped?: boolean;
};
export type ChartSentenceContext = {
  rows: readonly ChartRow[];
  series: readonly ChartSeries[];
  format: (value: ChartValue | null) => string;
};
export type ChartCardProps = ChartModel & {
  title: string;
  embedded?: boolean;
  plotLabel?: string;
  sourceCaption?: string;
  children?: ReactNode;
  definition: string;
  definitionsHref: string;
  unitDescription: string;
  source: string;
  onRecordFrom: number;
  updatedEpoch: number;
  curated?: boolean;
  view?: 'chart' | 'table';
  status?: 'ready' | 'loading' | 'error';
  onRetry: () => void;
  stale?: boolean;
  sentence: (context: ChartSentenceContext) => string;
};
