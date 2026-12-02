'use client';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import type { DeletedNote } from '@/services/requests/deleteNote.contract';

export function NoteDeletedBanner({ note }: { note: DeletedNote | null }) {
  const t = useTranslations('noteDelete');
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      lang="en"
      className="wide:max-w-180"
    >
      {note && (
        <Alert kind="success" title={t('successTitle')} announce={false}>
          {t('success', { title: note.title })}
        </Alert>
      )}
      {note?.draftClearFailed && (
        <Alert kind="warning" title={t('draftTitle')} announce={false}>
          {t('draftNotCleared')}
        </Alert>
      )}
    </div>
  );
}
