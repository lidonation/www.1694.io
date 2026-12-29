'use client';
import React, { useId, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { useTranslations } from 'next-intl';
import { Modal } from '@/components/ui/Modal';
import { Field } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { postUsernameToGovTool } from '@/services/requests/postUsernameToGovTool';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { loginUserToPdf } from '@/services/requests/loginUserToPdf';
import { useWallet } from '@/context/globalContext';
import { AuthMethod } from '../../../types/auth';
import { clearLegacyGovtoolStorage } from '@/auth/govtoolStorage';
import { sessionGeneration } from '@/auth/sessionState';
import { getPdfChallenge } from '@/services/requests/getPdfChallenge';

// GovTool's rule: 1-30 lower-case letters, digits, '.' or '_', with at least
// one letter, not starting with '.' or '_'.
const USERNAME_PATTERN = /^(?=.*[a-z])[a-z0-9._]{1,30}$/;
const INVALID_START_PATTERN = /^[._]/;

const isValidGovToolUsername = (value: string) =>
  USERNAME_PATTERN.test(value) && !INVALID_START_PATTERN.test(value);

// A 4xx means GovTool answered and refused this username (for example, taken).
const isRejectedByGovTool = (error: unknown) => {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  return status !== undefined && status >= 400 && status < 500;
};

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
  const [failure, setFailure] = useState<'rejected' | 'failed' | null>(null);
  const inFlight = useRef(false);
  const { addWarningAlert, addErrorAlert } = useGlobalNotifications();
  const {
    wallet: { dRepId, isDRep },
    activeWallet,
    signMessage,
  } = useWallet();
  const valid = isValidGovToolUsername(username);
  const invalid = username !== '' && !valid;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid || inFlight.current) return;
    const generation = sessionGeneration();
    inFlight.current = true;
    setSaving(true);
    setFailure(null);
    try {
      await postUsernameToGovTool({ govtoolUsername: username });
    } catch (error) {
      setFailure(isRejectedByGovTool(error) ? 'rejected' : 'failed');
      return;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
    if (generation !== sessionGeneration()) return;
    onClose?.();
    if (isDRep) {
      addWarningAlert(t('verificationRequired'), false);
      await signAsDRep();
    }
  };
  const signAsDRep = async () => {
    const generation = sessionGeneration();
    try {
      const challengeRes = await getPdfChallenge({
        query: `?identifier=${dRepId}`,
      });
      const { message } = challengeRes;

      if (generation !== sessionGeneration()) return;
      const signedData = await signMessage(
        message,
        dRepId,
        activeWallet === AuthMethod.HOT_WALLET,
        activeWallet === AuthMethod.CARDANO_SIGNER,
      );

      if (generation !== sessionGeneration()) return;
      await loginUserToPdf({
        identifier: dRepId,
        signedMessage: {
          ...signedData,
          expectedSignedMessage: message,
        },
      });

      clearLegacyGovtoolStorage();
    } catch (error) {
      clearLegacyGovtoolStorage();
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
        className="gap-space-4 flex flex-col"
      >
        <div>
          <Badge kind="info">{t('savedOnGovTool')}</Badge>
        </div>
        <p>{t('usernameDescription')}</p>
        {failure && (
          <Alert kind="danger" title={t('usernameFailedTitle')}>
            {failure === 'rejected'
              ? t('usernameRejectedDescription')
              : t('usernameFailedDescription')}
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
