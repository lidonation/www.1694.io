import type { ReactNode } from 'react';
import type { TableColumn } from '@/components/ui/Table';
export type ChartValue = number | string;
export type ChartKind = 'line' | 'bands' | 'bars' | 'marks';
/** Money the chart names by its own ticker. */
export type ChartToken = 'USDM' | 'USDCx';
export type ChartUnit = 'ada' | ChartToken | 'count' | 'percent' | 'epochs';
export type ChartSeries = {
  key: string;
  label: string;
  derived?: boolean;
  /** Bars only: a second sign beside colour for a series of another kind. */
  striped?: boolean;
};
/** An event drawn at the start of its epoch when that epoch is in the period. */
export type ChartMarker = { epoch: number; label: string; shortLabel: string };
export type ChartRow = {
  id: string;
  epoch: number;
  ended: string;
  label?: string;
  values: Readonly<Record<string, ChartValue | null>>;
};
export type ChartModel = {
  kind: ChartKind;
  plotHeight?: 160;
  layout?: 'rows';
  referenceValue?: number;
  unit: ChartUnit;
  series: readonly ChartSeries[];
  rows: readonly ChartRow[];
  period: { from: number; to: number };
  startAtZero?: boolean;
  stepped?: boolean;
  domain?: readonly [number, number];
  marker?: ChartMarker;
  rollingAverage?: readonly { epoch: number; value: number | null }[];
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
  beforeChart?: ReactNode;
  chartContent?: ReactNode;
  tableContent?: ReactNode;
  referenceLabel?: string;
  definition: string;
  definitionsHref: string;
  unitDescription: string;
  source: string;
  onRecordFrom: number;
  updatedEpoch: number | null;
  dataThroughEpoch?: number;
  curated?: boolean;
  recordStartKnown?: boolean;
  /** Off when an embedded plot repeats its parent card's part. */
  recordNotice?: boolean;
  tableColumns?: readonly TableColumn<ChartRow>[];
  averageLabel?: string;
  coverage?: readonly { label: string; epoch: number }[];
  view?: 'chart' | 'table';
  status?: 'ready' | 'loading' | 'error';
  onRetry: () => void;
  stale?: boolean;
  sentence: (context: ChartSentenceContext) => ReactNode;
};
