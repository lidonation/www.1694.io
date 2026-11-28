export interface TimelineApiEntry {
  id: string;
  type?: string;
  timestamp?: string;
  visibility?: string;
  [key: string]: unknown;
}
export interface TimelineApiEpoch {
  epochNo: number;
  items: readonly TimelineApiEntry[];
  startTime?: string;
  endTime?: string;
}
export interface DRepTimelinePage {
  epochs: readonly TimelineApiEpoch[];
  nextCursor: string | null;
  prevCursor: string | null;
  firstEpoch?: number;
  lastEpoch?: number;
  registrationEpoch?: number | null;
  recordStartEpoch?: number | null;
  emptyEpochs?: number[];
  hasActivity?: boolean;
  matchingEventCount?: number;
  updatedAt?: string | null;
  epoch?: number | null;
  chainEpoch?: number | null;
  summary?: {
    delegationChanges: {
      joined: number;
      left: number;
      netLovelace: string | null;
      fromEpoch: number;
      toEpoch: number;
    };
    votes?: {
      total: number;
      yes: number;
      no: number;
      abstain: number;
      withRationale: number;
      byEpoch: { epoch: number; count: number }[];
    };
  };
}
