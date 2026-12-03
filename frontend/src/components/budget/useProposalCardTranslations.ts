'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/proposal-cards.en.json';

export function useProposalCardTranslations() {
  const locale = useLocale();
  const shared = useMessages();
  const overrides = shared.proposalCards as Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
