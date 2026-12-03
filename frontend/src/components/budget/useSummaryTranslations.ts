'use client';

import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/cycle-summary.en.json';

export function useSummaryTranslations() {
  const locale = useLocale();
  const shared = useMessages();
  const overrides = shared.cycleSummary as Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
