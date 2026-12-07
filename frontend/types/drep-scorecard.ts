export interface DRepRationaleRate {
  snapshotEpoch: number;
  verified: number;
  votes: number;
}

export type RationaleRateState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; data: DRepRationaleRate };
