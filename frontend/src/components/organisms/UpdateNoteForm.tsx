'use client';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import {
  getEditableNote,
  type EditableNote,
} from '@/services/requests/getEditableNote';
import { isNoteId } from '@/services/requests/getNoteDetail';
import { NoteComposer } from '@/components/dreps/notes/NoteComposer';
import { NoteComposerMessages } from '@/components/dreps/notes/NoteComposerMessages';
import { StatePanel } from '@/components/ui/StatePanel';

export default function UpdateNoteForm({ noteId }: { noteId: number }) {
  const { isAuthenticated, accountInfo } = useAuth();
  return (
    <NoteComposerMessages>
      <EditAccess
        key={`${noteId}:${isAuthenticated}:${accountInfo?.stakeKeyBech32}:${sessionGeneration()}`}
        noteId={noteId}
      />
    </NoteComposerMessages>
  );
}
function EditAccess({ noteId }: { noteId: number }) {
  const t = useTranslations('noteComposer');
  const { isAuthenticated, isAuthenticating, requestSignIn } = useAuth();
  const [note, setNote] = useState<EditableNote | null>(null);
  const [state, setState] = useState<'loading' | 'unavailable' | 'failed'>(
    'loading',
  );
  const [attempt, setAttempt] = useState(0);
  const validId = isNoteId(String(noteId));
  useEffect(() => {
    if (!isAuthenticated || !validId) return;
    const controller = new AbortController();
    const generation = sessionGeneration();
    void getEditableNote(
      String(noteId),
      AbortSignal.any([controller.signal, AbortSignal.timeout(9000)]),
    )
      .then((loaded) => {
        if (!controller.signal.aborted && generation === sessionGeneration())
          setNote(loaded);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || generation !== sessionGeneration())
          return;
        const status = (error as { response?: { status: number } })?.response
          ?.status;
        setState(
          status && [401, 403, 404].includes(status) ? 'unavailable' : 'failed',
        );
      });
    return () => controller.abort();
  }, [noteId, validId, isAuthenticated, attempt]);
  if (isAuthenticating) return <p role="status">{t('checking')}</p>;
  if (!isAuthenticated)
    return (
      <StatePanel
        headingLevel={2}
        title={t('signIn')}
        actions={[
          {
            children: t('signIn'),
            onClick: () => requestSignIn({ kind: 'write-note' }),
          },
        ]}
      >
        {t('signedOut')}
      </StatePanel>
    );
  if (note)
    return (
      <NoteComposer
        key={`${note.id}:${note.version}`}
        targetId={note.author.voterId || String(note.author.drepId)}
        edit={note}
      />
    );
  const failed = validId && state === 'failed';
  if (validId && state === 'loading')
    return <p role="status">{t('checking')}</p>;
  return (
    <StatePanel
      headingLevel={2}
      title={t(failed ? 'editHeading' : 'notAvailable')}
      actions={
        failed
          ? [
              {
                children: t('retry'),
                onClick: () => {
                  setState('loading');
                  setAttempt((n) => n + 1);
                },
              },
            ]
          : [{ children: t('back'), href: '/dreps/notes' }]
      }
    >
      {t(failed ? 'loadFailed' : 'notAvailableBody')}
    </StatePanel>
  );
}
