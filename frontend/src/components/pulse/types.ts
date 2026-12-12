import type { ActivityFigures, ActivityPage } from '../../../types/activity';
export type PulseDirection = 'older' | 'newer';
export interface PulseFilters {
  category?: string;
  type?: string;
  drep?: string;
  action?: string;
}
export interface PulseOpening {
  page?: ActivityPage;
  at?: string;
  updatedAt?: number;
}
export const PULSE_PAGE_SIZE = 24;
/** Members per small-delegation group page; the API returns at most this many. */
export const PULSE_GROUP_PAGE_SIZE = 10;
export const PULSE_MOUNTED_LIMIT = 240;
export const PULSE_POLL_MS = 15_000;

export interface PulseFiguresState {
  figures?: ActivityFigures;
  error: boolean;
  updatedAt?: number;
}
