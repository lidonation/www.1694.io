'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/cycle-figures.en.json';
export function useCycleFiguresTranslations() {
  const locale = useLocale();
  const messages = useMessages();
  const overrides = messages.cycleFigures as
    Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
