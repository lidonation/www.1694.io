export const MIN_SHARED_ACTIONS = 5;

export interface DrepMatch {
  matchedActions: number;
  sharedActions: number;
  percentage: number | null;
}

/** Absent for an ineligible viewer; an empty map means signals but no shared votes. */
export type DrepMatches = ReadonlyMap<string, DrepMatch>;
