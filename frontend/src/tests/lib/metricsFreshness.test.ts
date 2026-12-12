import { expect, test } from 'vitest';
import {
  isMetricsStale,
  METRICS_STALE_AFTER_MS,
  METRICS_STALE_EPOCH_LAG,
} from '@/lib/metricsFreshness';
const now = Date.parse('2026-11-26T12:00:00Z');
const snapshot = (hours: number, epoch = 593) => ({
  updatedAt: new Date(now - hours * 3600000).toISOString(),
  epoch,
  chainEpoch: 594,
});
test('shares the directory thresholds, with a strict time boundary and inclusive epoch boundary', () => {
  expect(METRICS_STALE_AFTER_MS).toBe(24 * 3600000);
  expect(METRICS_STALE_EPOCH_LAG).toBe(2);
  expect(isMetricsStale(snapshot(23), now)).toBe(false);
  expect(isMetricsStale(snapshot(24), now)).toBe(false);
  expect(isMetricsStale(snapshot(25), now)).toBe(true);
  expect(isMetricsStale(snapshot(1, 592), now)).toBe(true);
});
test.each([
  undefined,
  { ...snapshot(1), updatedAt: null },
  { ...snapshot(1), epoch: null },
  { ...snapshot(1), chainEpoch: null },
  { ...snapshot(1), updatedAt: 'invalid' },
  snapshot(-1),
  snapshot(1, 595),
])(
  'does not present unknown or inconsistent provenance as fresh (%j)',
  (value) => {
    expect(isMetricsStale(value, now)).toBe(true);
  },
);

test('presents data the gateway labels stale as stale, however recent', () => {
  expect(isMetricsStale({ ...snapshot(1), gatewayStale: true }, now)).toBe(
    true,
  );
  expect(isMetricsStale({ ...snapshot(1), gatewayStale: false }, now)).toBe(
    false,
  );
});
