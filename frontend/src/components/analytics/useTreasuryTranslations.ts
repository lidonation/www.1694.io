'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/treasury.en.json';
export function useTreasuryTranslations() {
  const locale = useLocale();
  const messages = useMessages();
  const overrides = messages.treasury as Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
