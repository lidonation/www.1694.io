'use client';
import { useSyncExternalStore } from 'react';
import {
  NextIntlClientProvider,
  useMessages,
  useLocale,
  useTranslations,
} from 'next-intl';
import { useAuth } from '@/context/authContext';
import { Alert } from '@/components/ui/Alert';
import { readNotePublishReceipt } from '@/lib/notePublishReceipt';
import messages from '../../../../messages/note-composer.en.json';
export function NotePublishBanner({ noteId }: { noteId: string }) {
  const shared = useMessages();
  const locale = useLocale();
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ ...shared, noteComposer: messages }}
    >
      <PublishConfirmation noteId={noteId} />
    </NextIntlClientProvider>
  );
}
function PublishConfirmation({ noteId }: { noteId: string }) {
  const t = useTranslations('noteComposer');
  const { isAuthenticated, accountInfo } = useAuth();
  const sharing = useSyncExternalStore(
    () => () => {},
    () => (isAuthenticated ? readNotePublishReceipt(noteId) : null),
    () => null,
  );
  if (!sharing || !accountInfo) return null;
  return (
    <div className="py-4" lang="en">
      <Alert
        kind="success"
        title={t(sharing === 'myself' ? 'savedTitle' : 'publishedTitle')}
      >
        {t(
          sharing === 'everyone'
            ? 'publishedEveryone'
            : sharing === 'delegators'
              ? 'publishedDelegators'
              : 'publishedMyself',
        )}
      </Alert>
    </div>
  );
}
