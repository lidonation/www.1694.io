'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/proposal-onchain.en.json';
export function useOnchainTranslations() {
  const locale = useLocale();
  const messages = useMessages();
  const overrides = messages.proposalOnchain as
    Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
