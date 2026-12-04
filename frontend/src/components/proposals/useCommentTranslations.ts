'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/proposal-comments.en.json';
export function useCommentTranslations() {
  const locale = useLocale();
  const messages = useMessages();
  const overrides = messages.proposalComments as
    Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
