const day = 24 * 60 * 60 * 1000;

// Epoch boundaries come from the network genesis/era schedule, not the data
// response timestamp. Preview starts its Conway era at protocol 9 in epoch 646.
export const analyticsCalendar = {
  mainnet: {
    anchor: Date.parse('2020-07-29T21:44:51Z'),
    anchorEpoch: 208,
    length: 5 * day,
    onRecordFrom: 209,
    changUpgrade: 507,
    governanceFrom: 508,
    // 73 five-day epochs are about a year; preview's one-day epochs are not.
    defaultSpansYear: true,
  },
  preview: {
    anchor: Date.parse('2022-10-25T00:00:00Z'),
    anchorEpoch: 0,
    length: day,
    onRecordFrom: 0,
    changUpgrade: 646,
    governanceFrom: 646,
    defaultSpansYear: false,
  },
} as const;

export type AnalyticsCalendar =
  (typeof analyticsCalendar)[keyof typeof analyticsCalendar];
export const RECENT_EPOCH_COUNT = 30;
export const DEFAULT_EPOCH_COUNT = 73;

export function epochPresets(to: number, calendar: AnalyticsCalendar) {
  return {
    recent: { from: Math.max(0, to - RECENT_EPOCH_COUNT + 1), to },
    year: { from: Math.max(0, to - DEFAULT_EPOCH_COUNT + 1), to },
    governance: { from: Math.min(to, calendar.governanceFrom), to },
    all: { from: Math.min(to, calendar.onRecordFrom), to },
  };
}

export function epochBoundary(epoch: number, calendar: AnalyticsCalendar) {
  return new Date(
    calendar.anchor + (epoch - calendar.anchorEpoch) * calendar.length,
  );
}
