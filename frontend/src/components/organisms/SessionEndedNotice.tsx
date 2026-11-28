'use client';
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
  const t = useTranslations('sessionEnded');
  return (
    <Modal
      finalFocus={finalFocus}
      open
      dismissible={false}
      hideCloseButton
      focusTitle
      size="wallet"
      title={t('title')}
      actions={
        <>
          <Button onClick={onSignIn}>{t('signIn')}</Button>
          <Button variant="text" onClick={onDismiss}>
            {t('notNow')}
          </Button>
        </>
      }
    >
      <p>{t('description')}</p>
    </Modal>
  );
}
