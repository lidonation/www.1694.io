'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/proposal-decision.en.json';
export function useDecisionTranslations() {
  const locale = useLocale();
  const messages = useMessages();
  const overrides = messages.proposalDecision as
    Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
