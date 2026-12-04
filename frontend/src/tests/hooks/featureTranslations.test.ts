import { createTranslator } from 'next-intl';
import { expect, test } from 'vitest';
import { proposalToolbar as english } from '../../../messages/en.json';
import { withEnglishFallback } from '@/hooks/useFeatureTranslations';

test('a partial nested catalog keeps the English fallback for missing keys', () => {
  const merged = withEnglishFallback(english, {
    sorts: { budget: 'Budget (de)' },
  } as Partial<typeof english>);
  expect(merged.sorts.budget).toBe('Budget (de)');
  expect(merged.sorts.updatedAt).toBe('Last modified');
  expect(merged.search).toBe('Search proposals');
});

test('the submitted-not-imported context is pluralised', () => {
  const t = createTranslator({ locale: 'en', messages: english });
  expect(t('notImported', { count: 1 })).toBe(
    '1 submitted proposal did not reach the chain and is not imported yet.',
  );
  expect(t('notImported', { count: 3 })).toMatch(/^3 submitted proposals /);
});
