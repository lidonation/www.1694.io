'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/proposal-detail.en.json';
export function useDetailTranslations() {
  const locale = useLocale();
  const messages = useMessages();
  const overrides = messages.proposalDetail as
    Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
