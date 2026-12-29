'use client';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { usePathname } from 'next/navigation';
import { noteDraftRecovery } from '@/lib/noteDraftRecovery';
import { noteSessionMessage } from '@/lib/noteDraftMessages';
import { useTranslations } from 'next-intl';
import type { WalletSessionChange } from '@/auth/walletSession';
import { Modal } from '../ui/Modal';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

export function WalletSessionNotice({
  change,
  onSignIn,
  onDismiss,
}: {
  change: WalletSessionChange;
  onSignIn: () => void;
  onDismiss: () => void;
}) {
  const nt = useTranslations('noteDraft');
  const t = useTranslations('walletSession');
  const pathname = usePathname();
  const note = noteDraftRecovery(pathname);
  return (
    <Modal
      finalFocus={() =>
        document.querySelector<HTMLElement>('[data-wallet-trigger]')
      }
      open
      size="wallet"
      hideCloseButton
      focusTitle
      title={note ? nt('sessionTitle') : t('title')}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
      actions={
        <>
          <OnlineButton onClick={onSignIn}>{t('signIn')}</OnlineButton>
          <Button variant="text" onClick={onDismiss}>
            {note ? nt('close') : t('notNow')}
          </Button>
        </>
      }
    >
      <div className="gap-space-4 flex flex-col break-words">
        <Alert
          kind="info"
          title={t(
            change.reason === 'unavailable' ? 'unavailable' : 'accountChanged',
          )}
        >
          {t('description', { address: change.stakeAddress })}
        </Alert>
        <p>
          {note
            ? nt(noteSessionMessage(note.edit, note.saved))
            : t('nothingSent')}
        </p>
      </div>
    </Modal>
  );
}
