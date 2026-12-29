'use client';

import { useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { CONFIGURED_NETWORK } from '@/constants';

interface NotDRepErrorModalProps {
  onConfirm: () => void;
  onCancel: () => void;
  onClose?: () => void;
  network?: 'mainnet' | 'preview';
}

export function NotDRepErrorModal({
  onConfirm,
  onCancel,
  onClose = onCancel,
  network = CONFIGURED_NETWORK,
}: NotDRepErrorModalProps) {
  const t = useTranslations('ownership.notRegistered');
  const feedback = useTranslations('feedback');
  const registration = useTranslations('drepRegistration');
  return (
    <Modal
      open
      size="wallet"
      title={t('title')}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <>
          <Button onClick={onConfirm}>{t('continue')}</Button>
          <Button variant="text" onClick={onCancel}>
            {t('cancel')}
          </Button>
        </>
      }
    >
      <div className="gap-space-4 pb-space-1 flex flex-col">
        <div>
          <NetworkLabel network={network} />
        </div>
        <p>
          {t('lookup', {
            network: feedback(network),
          })}
        </p>
        <p>{t('body')}</p>
        <Button variant="secondary" href="/dreps/register" onClick={onClose}>
          {registration('title')}
        </Button>
      </div>
    </Modal>
  );
}
