import type { Choice } from './drep-queue.contract';

export type RecordStatus = 'matched' | 'different' | 'didNotVote' | 'waiting';

export interface RecordPeriod {
  id: string;
  drep: string;
  name: string | null;
  fromEpoch: number;
  toEpoch: number | null;
  counts: Record<RecordStatus, number>;
}

export interface RecordAction {
  action: string;
  period: string;
  title: string | null;
  type: string | null;
  closesAt: string | null;
  answer: Choice;
  vote: Choice | null;
  status: RecordStatus;
  rationale: string | null;
}

export interface DelegatorRecord {
  credential: string;
  currentPeriod: string;
  periods: RecordPeriod[];
  actions: RecordAction[];
}
