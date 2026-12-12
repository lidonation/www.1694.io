import response from '../../../cypress/fixtures/treasury-analytics.json';
import type { TreasuryAnalytics } from '@/components/analytics/treasury.types';
export function treasuryFixture(): TreasuryAnalytics {
  return structuredClone(response) as TreasuryAnalytics;
}
