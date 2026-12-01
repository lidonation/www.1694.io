'use client';
import React, { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { keepGovtoolSignin } from '@/services/requests/govtoolSession';

interface SaveJwtModalProps {
  hideCloseButton?: boolean;
  onClose: () => void;
}

const SaveJwtModal: React.FC<SaveJwtModalProps> = ({
  hideCloseButton = false,
  onClose,
}) => {
  const t = useTranslations('govToolSteps');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  const handleSaveJwt = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setFailed(false);
    try {
      await keepGovtoolSignin();
    } catch {
      setFailed(true);
      return;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
    onClose();
  };

  return (
    <Modal
      open
      size="wallet"
      title={t('signinTitle')}
      hideCloseButton={hideCloseButton || saving}
      onOpenChange={(open) => {
        if (!open && !inFlight.current) onClose();
      }}
      actions={
        <>
          <Button
            pending={saving}
            pendingLabel={t('saving')}
            onClick={handleSaveJwt}
          >
            {t('keepSignin')}
          </Button>
          <Button variant="text" disabled={saving} onClick={onClose}>
            {t('declineSignin')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <Badge kind="info">{t('heldBy1694')}</Badge>
        </div>
        <p>{t('signinDescription')}</p>
        {failed && (
          <Alert kind="danger" title={t('signinFailedTitle')}>
            {t('signinFailedDescription')}
          </Alert>
        )}
      </div>
    </Modal>
  );
};

export default SaveJwtModal;
