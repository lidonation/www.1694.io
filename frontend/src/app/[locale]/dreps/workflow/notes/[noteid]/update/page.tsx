'use client';
import { Suspense, use } from 'react';
import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import UpdateNoteForm from '@/components/organisms/UpdateNoteForm';

export default function EditNotePage({
  params,
}: {
  params: Promise<{ noteid: string }>;
}) {
  const { noteid } = use(params);
  return <EditorPage noteId={Number(noteid)} />;
}
function EditorPage({ noteId }: { noteId: number }) {
  const t = useTranslations('noteComposer');
  return (
    <div
      data-note-composer-page=""
      className="text-text-primary space-y-space-5 py-space-5 min-w-0"
    >
      <Breadcrumbs
        items={[
          { label: t('back'), href: '/dreps/notes' },
          { label: t('editHeading') },
        ]}
      />
      <h1 className="type-title-xl">{t('editHeading')}</h1>
      <Suspense fallback={<p role="status">{t('checking')}</p>}>
        <UpdateNoteForm noteId={noteId} />
      </Suspense>
    </div>
  );
}
