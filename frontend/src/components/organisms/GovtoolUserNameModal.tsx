'use client';
import React, { useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Field } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { postUsernameToGovTool } from '@/services/requests/postUsernameToGovTool';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { setUpPdfJwt } from '@/lib/pdfJwtHelper';
import { loginUserToPdf } from '@/services/requests/loginUserToPdf';
import { useWallet } from '@/context/globalContext';
import { AuthMethod } from '../../../types/auth';
import { deleteDataFromSession } from '@/lib';
import { getPdfChallenge } from '@/services/requests/getPdfChallenge';

interface GovToolUserNameModalProps {
  hideCloseButton: boolean;
  onClose?: () => void;
}

function GovToolUserNameModal({
  hideCloseButton,
  onClose,
}: GovToolUserNameModalProps) {
  const t = useTranslations('govToolSteps');
  const formId = useId();
  const [username, setUsername] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const { addWarningAlert, addErrorAlert } = useGlobalNotifications();
  const {
    wallet: { dRepId, isDRep },
    activeWallet,
    signMessage,
  } = useWallet();
  const valid =
    /^(?=.*[a-z])[a-z0-9._]{1,30}$/.test(username) && !/^[._]/.test(username);
  const invalid = username !== '' && !valid;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setFailed(false);
    try {
      await postUsernameToGovTool({ govtoolUsername: username });
    } catch {
      setFailed(true);
      return;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
    onClose?.();
    if (isDRep) {
      addWarningAlert(t('verificationRequired'), false);
      await signAsDRep();
    }
  };
  const signAsDRep = async () => {
    try {
      const challengeRes = await getPdfChallenge({
        query: `?identifier=${dRepId}`,
      });
      const { message } = challengeRes;

      let signedData = await signMessage(
        message,
        dRepId,
        activeWallet === AuthMethod.HOT_WALLET,
        activeWallet === AuthMethod.CARDANO_SIGNER,
      );

      const drepResponse = await loginUserToPdf({
        identifier: dRepId,
        signedMessage: {
          ...signedData,
          expectedSignedMessage: message,
        },
      });

      await setUpPdfJwt(drepResponse);
    } catch (error) {
      console.error('DRep verification failed:', error);
      deleteDataFromSession('pdfUserJwt');
      addErrorAlert(t('verificationFailed'));
      return;
    }
  };

  return (
    <Modal
      open
      size="wallet"
      title={t('usernameTitle')}
      hideCloseButton={hideCloseButton || saving}
      onOpenChange={(open) => {
        if (!open && !inFlight.current) onClose?.();
      }}
      actions={
        <>
          <Button
            type="submit"
            form={formId}
            disabled={!valid}
            pending={saving}
            pendingLabel={t('saving')}
          >
            {t('saveUsername')}
          </Button>
          <Button variant="text" disabled={saving} onClick={onClose}>
            {t('notNow')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-4"
      >
        <div>
          <Badge kind="info">{t('savedOnGovTool')}</Badge>
        </div>
        <p>{t('usernameDescription')}</p>
        {failed && (
          <Alert kind="danger" title={t('usernameFailedTitle')}>
            {t('usernameFailedDescription')}
          </Alert>
        )}
        <Field
          label={t('usernameLabel')}
          value={username}
          onChange={(event) => setUsername(event.target.value.trim())}
          disabled={saving}
          required
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          description={!invalid ? t('usernameRule') : undefined}
          error={
            invalid ? (
              <span role="alert">{t('usernameInvalid')}</span>
            ) : undefined
          }
        />
      </form>
    </Modal>
  );
}

export default GovToolUserNameModal;
