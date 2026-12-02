'use client';
import type { ReactNode } from 'react';
import { NextIntlClientProvider, useLocale, useMessages } from 'next-intl';
import messages from '../../../../messages/note-composer.en.json';

/** Adds the English-only `noteComposer` namespace (#354 translates it). */
export function NoteComposerMessages({ children }: { children: ReactNode }) {
  const shared = useMessages();
  const locale = useLocale();
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ ...shared, noteComposer: messages }}
    >
      {children}
    </NextIntlClientProvider>
  );
}
