'use client';
import { Suspense, use } from 'react';
import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import UpdateNoteForm from '@/components/organisms/UpdateNoteForm';
import { NoteComposerMessages } from '@/components/dreps/notes/NoteComposerMessages';

export default function EditNotePage({
  params,
}: {
  params: Promise<{ noteid: string }>;
}) {
  const { noteid } = use(params);
  return (
    <NoteComposerMessages>
      <EditorPage noteId={Number(noteid)} />
    </NoteComposerMessages>
  );
}
function EditorPage({ noteId }: { noteId: number }) {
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
