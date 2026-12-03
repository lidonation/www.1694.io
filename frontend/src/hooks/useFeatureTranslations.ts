'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';

type Messages = { [key: string]: string | Messages };

/** English fallback first, then any catalogued keys, merged per nested key. */
export function withEnglishFallback<M extends Messages>(
  english: M,
  overrides: Partial<M> | undefined,
): M {
  const merged: Messages = { ...english };
  for (const [key, value] of Object.entries(overrides ?? {})) {
    const base = english[key];
    merged[key] =
      typeof base === 'object' && typeof value === 'object'
        ? withEnglishFallback(base, value as Partial<typeof base>)
        : (value as string | Messages);
  }
  return merged as M;
}

// Features shipped English-only keep their messages beside the code until the
// translation pass adds the namespace to every catalog.
export function useFeatureTranslations<M extends Messages>(
  namespace: string,
  english: M,
) {
  const locale = useLocale();
  const messages = useMessages();
  const overrides = messages[namespace] as Partial<M> | undefined;
  return useMemo(
    () =>
      createTranslator({
        locale,
        messages: withEnglishFallback(english, overrides),
      }),
    [locale, english, overrides],
  );
}
