'use client';
import { usePathname } from 'next/navigation';
import { noteDraftRecovery } from '@/lib/noteDraftRecovery';
import { noteSessionMessage } from '@/lib/noteDraftMessages';
import { useTranslations } from 'next-intl';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

export function SessionEndedNotice({
  finalFocus,
  onSignIn,
  onDismiss,
}: {
  finalFocus?: () => HTMLElement | null;
  onSignIn: () => void;
  onDismiss: () => void;
}) {
  const nt = useTranslations('noteDraft');
  const t = useTranslations('sessionEnded');
  const pathname = usePathname();
  const note = noteDraftRecovery(pathname);
  return (
    <Modal
      finalFocus={finalFocus}
      open
      dismissible={false}
      hideCloseButton
      focusTitle
      size="wallet"
      title={note ? nt('sessionTitle') : t('title')}
      actions={
        <>
          <Button onClick={onSignIn}>
            {note ? nt('signIn') : t('signIn')}
          </Button>
          <Button variant="text" onClick={onDismiss}>
            {note ? nt('close') : t('notNow')}
          </Button>
        </>
      }
    >
      <p>
        {note
          ? nt(noteSessionMessage(note.edit, note.saved))
          : t('description')}
      </p>
    </Modal>
  );
}
