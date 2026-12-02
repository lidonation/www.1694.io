'use client';
import { useMemo } from 'react';
import { createTranslator, useLocale, useMessages } from 'next-intl';
import english from '../../../messages/analytics-charts.en.json';
export function useChartTranslations() {
  const locale = useLocale();
  const messages = useMessages();
  const overrides = messages.analyticsCharts as
    Partial<typeof english> | undefined;
  return useMemo(
    () => createTranslator({ locale, messages: { ...english, ...overrides } }),
    [locale, overrides],
  );
}
