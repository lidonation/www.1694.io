'use client';

import { useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { CONFIGURED_NETWORK, urls } from '@/constants';
import { GOVTOOL_REGISTRATION_URLS } from '@/constants/urls';

interface NotDRepErrorModalProps {
  onConfirm: () => void;
  onCancel: () => void;
  onClose?: () => void;
  network?: 'mainnet' | 'preview';
  govToolUrl?: string;
}

export function NotDRepErrorModal({
  onConfirm,
  onCancel,
  onClose = onCancel,
  network = CONFIGURED_NETWORK,
  govToolUrl = urls.govToolUrl,
}: NotDRepErrorModalProps) {
  const t = useTranslations('ownership.notRegistered');
  const feedback = useTranslations('feedback');
  const registrationUrl = govToolUrl || GOVTOOL_REGISTRATION_URLS[network];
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
      <div className="flex flex-col gap-4 pb-1">
        <div>
          <NetworkLabel network={network} />
        </div>
        <p>
          {t('lookup', {
            network: feedback(network),
          })}
        </p>
        <p>{t('body')}</p>
        <Button variant="secondary" href={registrationUrl} external>
          {t('register')}
        </Button>
        <p className="type-caption text-text-secondary">{t('external')}</p>
      </div>
    </Modal>
  );
}
