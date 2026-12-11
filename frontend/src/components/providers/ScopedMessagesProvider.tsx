'use client';

import { useMemo, type ReactNode } from 'react';
import { useLocale, useMessages, type AbstractIntlMessages } from 'next-intl';
import { IntlProvider } from './IntlProvider';

/**
 * Adds route-only namespaces to the catalog the root layout already sent, so
 * a route never serializes the whole app catalog into its payload again.
 */
export function ScopedMessagesProvider({
  messages,
  children,
}: {
  messages: AbstractIntlMessages;
  children: ReactNode;
}) {
  const locale = useLocale();
  const inherited = useMessages();
  const merged = useMemo(
    () => ({ ...inherited, ...messages }),
    [inherited, messages],
  );
  return (
    <IntlProvider locale={locale} messages={merged}>
      {children}
    </IntlProvider>
  );
}
