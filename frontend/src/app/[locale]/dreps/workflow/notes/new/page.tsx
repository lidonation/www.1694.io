'use client';
import { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import NewNoteForm from '@/components/organisms/NewNoteForm';
export default function NewNotePage() {
  return <WriteNotePage />;
}
function WriteNotePage() {
  const t = useTranslations('noteComposer');
  return (
    <div
      data-note-composer-page=""
      className="text-text-primary space-y-space-5 py-space-5 min-w-0"
    >
      <Breadcrumbs
        items={[
          { label: t('back'), href: '/dreps/notes' },
          { label: t('heading') },
        ]}
      />
      <header className="space-y-space-2">
        <h1 className="type-title-xl">{t('heading')}</h1>
        <p className="type-body text-text-secondary">{t('intro')}</p>
      </header>
      <Suspense fallback={<p role="status">{t('checking')}</p>}>
        <NewNoteForm />
      </Suspense>
    </div>
  );
}
