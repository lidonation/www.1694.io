export interface SiteWideDelegationSummary {
  day: string;
  /** Formatted UTC day for the trigger's accessible name; omitted when the day is malformed. */
  dayLabel?: string;
  drepCount?: number;
  drep?: string;
  titleId?: string;
}
