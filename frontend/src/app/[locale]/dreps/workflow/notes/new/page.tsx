'use client';
import { Suspense } from 'react';
import {
  NextIntlClientProvider,
  useMessages,
  useLocale,
  useTranslations,
} from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import NewNoteForm from '@/components/organisms/NewNoteForm';
import messages from '../../../../../../../messages/note-composer.en.json';
export default function NewNotePage() {
  const shared = useMessages();
  const locale = useLocale();
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ ...shared, noteComposer: messages }}
    >
      <WriteNotePage />
    </NextIntlClientProvider>
  );
}
function WriteNotePage() {
  const t = useTranslations('noteComposer');
  return (
    <div
      data-note-composer-page=""
      lang="en"
      className="text-text-primary min-w-0 space-y-6 py-6"
    >
      <Breadcrumbs
        items={[
          { label: t('back'), href: '/dreps/notes' },
          { label: t('heading') },
        ]}
      />
      <header className="space-y-2">
        <h1 className="type-title-xl">{t('heading')}</h1>
        <p className="type-body text-text-secondary">{t('intro')}</p>
      </header>
      <Suspense fallback={<p role="status">{t('checking')}</p>}>
        <NewNoteForm />
      </Suspense>
    </div>
  );
}
