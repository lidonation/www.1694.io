import { expect, test } from 'vitest';
import { createTranslator } from 'next-intl';
import en from '../../../messages/en.json';
import { sourceLine } from '@/components/analytics/TreasuryCards';

const t = createTranslator({
  locale: 'en',
  messages: en,
  namespace: 'analytics.treasury',
}) as unknown as Parameters<typeof sourceLine>[1];

const part = (onRecordFrom: number | null) =>
  ({
    onRecordFrom,
    source: { name: 'Cardano gateway / treasury', latestEpoch: 674 },
  }) as unknown as Parameters<typeof sourceLine>[0];

test('names the first epoch on record when it is known', () => {
  expect(sourceLine(part(602), t)).toBe(
    'Source: Cardano gateway / treasury · On record from epoch 602 · Updated in epoch 674',
  );
});

test('leaves out the start clause when the first epoch is unknown', () => {
  expect(sourceLine(part(null), t)).toBe(
    'Source: Cardano gateway / treasury · Updated in epoch 674',
  );
});
