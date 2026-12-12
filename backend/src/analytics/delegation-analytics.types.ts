import type { AnalyticsSeries, EpochPeriod } from './drep-analytics.types';

/** Lovelace, inclusive lower edge and exclusive upper edge. */
export const DELEGATION_SIZE_BANDS = [
  { id: 'under500', lowerLovelace: '0', upperLovelace: '500000000' },
  { id: '500to10k', lowerLovelace: '500000000', upperLovelace: '10000000000' },
  {
    id: '10kto100k',
    lowerLovelace: '10000000000',
    upperLovelace: '100000000000',
  },
  {
    id: '100kto1m',
    lowerLovelace: '100000000000',
    upperLovelace: '1000000000000',
  },
  { id: '1mandmore', lowerLovelace: '1000000000000', upperLovelace: null },
] as const;

export interface DelegationAmount {
  addresses: number | null;
  lovelace: string | null;
}
export interface DelegationChangePoint {
  epoch: number;
  first: DelegationAmount;
  changed: DelegationAmount;
  removed: DelegationAmount;
}
export interface DelegationSize {
  id: string;
  addresses: number;
  lovelace: string;
  delegatorShare: number | null;
  lovelaceShare: number | null;
}
export interface DelegationSizePoint {
  epoch: number;
  bands: DelegationSize[];
}
export interface StakedDelegationPoint {
  epoch: number;
  delegatedToDReps: string;
  automaticOptions: string;
  noGovernanceDelegation: string;
  total: string;
}
export type DelegationSeries<T> = AnalyticsSeries<T> & {
  reason: string | null;
};
export interface DelegationAnalytics {
  period: EpochPeriod;
  chainEpoch: number;
  sizeBands: typeof DELEGATION_SIZE_BANDS;
  stakedAda: DelegationSeries<StakedDelegationPoint>;
  changes: DelegationSeries<DelegationChangePoint>;
  delegators: AnalyticsSeries<{ epoch: number; count: number }>;
  sizes: DelegationSeries<DelegationSizePoint>;
  latestSize: DelegationSizePoint | null;
  changedInPeriod: DelegationAmount;
}
