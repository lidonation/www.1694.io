import { expect, test } from 'vitest';
import { drepAnalyticsResponse } from '@/components/analytics/drepAnalytics.types';

test('requires the complete history contract and does not coerce missing values to zero', () => {
  expect(drepAnalyticsResponse.safeParse({ chainEpoch: 671 }).success).toBe(
    false,
  );
});
