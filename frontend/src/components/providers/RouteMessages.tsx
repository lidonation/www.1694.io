import type { ReactNode } from 'react';
import { getMessages } from 'next-intl/server';
import {
  pickClientMessages,
  type ClientNamespace,
} from '@/i18n/clientMessages';
import { ScopedMessagesProvider } from './ScopedMessagesProvider';

type RouteLayoutProps = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

export async function getRouteMessages(
  locale: string,
  namespaces: readonly ClientNamespace[],
) {
  return pickClientMessages(await getMessages({ locale }), namespaces);
}

export function routeMessagesLayout(namespaces: readonly ClientNamespace[]) {
  return async function RouteMessagesLayout({
    children,
    params,
  }: RouteLayoutProps) {
    const { locale } = await params;
    return (
      <ScopedMessagesProvider
        messages={await getRouteMessages(locale, namespaces)}
      >
        {children}
      </ScopedMessagesProvider>
    );
  };
}
