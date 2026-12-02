'use client';

import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/budget-figures.en.json';

export function useFigureTranslations() {
  const locale = useLocale();
  const shared = useMessages();
  const overrides = shared.budgetFigures as Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
