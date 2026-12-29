'use client';
import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { Alert } from '@/components/ui/Alert';
import { hasNoteSaveReceipt } from '@/lib/noteEdit';
import { readNotePublishReceipt } from '@/lib/notePublishReceipt';
export function NotePublishBanner({ noteId }: { noteId: string }) {
  return <PublishConfirmation noteId={noteId} />;
}
function PublishConfirmation({ noteId }: { noteId: string }) {
  const t = useTranslations('noteComposer');
  const { isAuthenticated, accountInfo } = useAuth();
  const sharing = useSyncExternalStore(
    () => () => {},
    () => (isAuthenticated ? readNotePublishReceipt(noteId) : null),
    () => null,
  );
  const saved = useSyncExternalStore(
    () => () => {},
    () => isAuthenticated && hasNoteSaveReceipt(noteId),
    () => false,
  );
  if ((!sharing && !saved) || !accountInfo) return null;
  let title = sharing === 'myself' ? 'savedTitle' : 'publishedTitle';
  if (saved) title = 'changesSaved';
  return (
    <div className="wide:max-w-180 py-space-4">
      <Alert kind="success" title={t(title)}>
        {saved
          ? t('changesSavedBody')
          : t(
              {
                everyone: 'publishedEveryone',
                delegators: 'publishedDelegators',
                myself: 'publishedMyself',
              }[sharing!],
            )}
      </Alert>
    </div>
  );
}
