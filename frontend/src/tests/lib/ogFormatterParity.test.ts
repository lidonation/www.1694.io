import { expect, test } from 'vitest';
import * as shared from '../../../../packages/og-kit/src/format';
import { displayThreshold } from '@/lib/governanceThreshold';
import { adaValue, lovelaceAdaValue } from '@/lib/valueFormatters';
import { votingPowerShare } from '@/lib/votingPowerShare';

// The OG images (#803) print figures with packages/og-kit/src/format.ts. The
// site must use the very same functions, not copies that could drift.
test('the site formatters are the shared OG formatters', () => {
  expect(adaValue).toBe(shared.adaValue);
  expect(lovelaceAdaValue).toBe(shared.lovelaceAdaValue);
  expect(votingPowerShare).toBe(shared.votingPowerShare);
  expect(displayThreshold).toBe(shared.displayThreshold);
});

test('shared formatters keep the site output', () => {
  expect(adaValue(48_200_000, 'en', 'short', 'headline')).toBe('₳\u00a048.2M');
  expect(adaValue('12500000', 'en', 'full', 'list')).toBe(
    '₳\u00a012,500,000.00',
  );
  expect(adaValue('nope', 'en', 'full', 'list')).toBe('—');
  expect(votingPowerShare(316, 1000, 'en', 'directory')).toBe('31.6%');
  expect(shared.tallyPercent(62.4, 'en')).toBe('62.4%');
  expect(shared.thresholdPercent(66.666, 'en')).toBe('66.67%');
  expect(shared.countValue(1318, 'en')).toBe('1,318');
  expect(shared.epochValue(612)).toBe('612');
  expect(displayThreshold({ threshold: null, fallbackThreshold: 67 })).toBe(67);
});
