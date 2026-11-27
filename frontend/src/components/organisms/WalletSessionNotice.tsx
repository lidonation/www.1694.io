'use client';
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
  const t = useTranslations('walletSession');
  return (
    <Modal
      finalFocus={() =>
        document.querySelector<HTMLElement>('[data-wallet-trigger]')
      }
      open
      size="wallet"
      hideCloseButton
      focusTitle
      title={t('title')}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
      actions={
        <>
          <Button onClick={onSignIn}>{t('signIn')}</Button>
          <Button variant="text" onClick={onDismiss}>
            {t('notNow')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 break-words">
        <Alert
          kind="info"
          title={t(
            change.reason === 'unavailable' ? 'unavailable' : 'accountChanged',
          )}
        >
          {t('description', { address: change.stakeAddress })}
        </Alert>
        <p>{t('nothingSent')}</p>
      </div>
    </Modal>
  );
}
