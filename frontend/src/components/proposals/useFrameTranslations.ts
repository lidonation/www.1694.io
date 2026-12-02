'use client';

import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/proposal-frame.en.json';

export function useFrameTranslations() {
  const locale = useLocale();
  const shared = useMessages();
  const overrides = shared.proposalFrame as Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
