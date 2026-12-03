'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/poll-response.en.json';
export function usePollResponseTranslations() {
  const locale = useLocale();
  const messages = useMessages();
  const overrides = messages.pollResponse as
    Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
