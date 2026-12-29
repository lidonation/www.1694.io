'use client';
import { OnlineButton, OnlineReason } from '@/components/offline/OnlineOnly';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import type { TxnModalState } from '@/hooks/useTransactionHandler';
import type { CardanoApiWallet } from '@/models/wallet';
import { isReviewGuardError } from '@/lib/transactionReview';
import { Button } from '../ui/Button';
import { Alert } from '../ui/Alert';
import { inputBase } from '../ui/classes';
import {
  WalletRow,
  findGovernanceWallets,
  type GovernanceWallet,
} from '../molecules/WalletRow';
import { TransactionReviewDialog } from './TransactionReviewDialog';

export function DelegationSigning({
  state,
  loading,
  onClose,
  onWalletSign,
  onDownload,
  onSubmit,
}: {
  state: TxnModalState;
  loading?: boolean;
  onClose: () => void;
  onWalletSign: (api?: CardanoApiWallet) => Promise<unknown>;
  onDownload: () => Promise<unknown>;
  onSubmit: (file: File) => Promise<unknown>;
}) {
  const t = useTranslations('delegationReview');
  const review = state.pendingTx.review;
  const [step, setStep] = useState<'choose' | 'wallets' | 'upload' | 'waiting'>(
    'choose',
  );
  const [wallets, setWallets] = useState<GovernanceWallet[]>([]);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  const autoStarted = useRef(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const timeLeft = Math.max(
    0,
    Math.ceil(((state.expiresAt ?? now) - now) / 1000),
  );
  const expired = !state.isPrepping && timeLeft === 0;
  useEffect(() => {
    mounted.current = true;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      mounted.current = false;
      clearInterval(tick);
    };
  }, []);
  useEffect(() => {
    const discover = () => setWallets(findGovernanceWallets());
    discover();
    window.addEventListener('focus', discover);
    return () => window.removeEventListener('focus', discover);
  }, []);
  async function run(action: () => Promise<unknown>) {
    if (inFlight.current || expired) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      if (mounted.current)
        setError(
          e instanceof Error && isReviewGuardError(e.message)
            ? e.message
            : 'signingFailed',
        );
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function sign(api?: CardanoApiWallet) {
    setStep('waiting');
    await run(() => onWalletSign(api));
    if (mounted.current) setStep('choose');
  }
  const autoSign = useEffectEvent(() => {
    void sign();
  });
  useEffect(() => {
    if (!review.autoSign || state.isPrepping || autoStarted.current) return;
    autoStarted.current = true;
    autoSign();
  }, [review.autoSign, state.isPrepping]);
  const disabled = busy || loading || expired || state.isPrepping;
  const stepTitles = {
    choose: 'signTitle',
    wallets: 'signTitle',
    upload: 'uploadTitle',
    waiting: 'waiting',
  } as const;
  let title = t(stepTitles[step]);
  if (step === 'waiting' && review.delegation)
    title = t('title', { name: review.delegation.targetName });
  if (state.isPrepping) title = t('preparing');
  if (state.isSubmitting) title = t('sending');
  return (
    <TransactionReviewDialog
      title={title}
      summary={step === 'waiting' ? review.summary : undefined}
      onClose={() => {
        if (!state.isSubmitting) onClose();
      }}
      actions={
        <>
          {step === 'upload' && (
            <OnlineButton
              disabled={disabled || !file}
              onClick={() => run(() => onSubmit(file))}
            >
              {t('submitSigned')}
            </OnlineButton>
          )}
          {step !== 'waiting' && (
            <Button
              variant="secondary"
              disabled={busy || loading}
              onClick={step === 'choose' ? onClose : () => setStep('choose')}
            >
              {t(step === 'choose' ? 'cancel' : 'back')}
            </Button>
          )}
          {step === 'waiting' && !state.isSubmitting && (
            <Button variant="secondary" onClick={onClose}>
              {t('cancel')}
            </Button>
          )}
        </>
      }
    >
      {state.isSubmitting && <p role="status">{t('sendingBody')}</p>}
      {step === 'waiting' && !state.isSubmitting && (
        <div role="status">
          <p className="font-semibold">{t('waiting')}</p>
          <p>{t('waitingBody')}</p>
        </div>
      )}
      {error && (
        <Alert
          kind="danger"
          title={t(
            isReviewGuardError(error) ? 'nothingSent' : 'transactionProblem',
          )}
        >
          {t(error)}
        </Alert>
      )}
      {expired && (
        <Alert kind="warning" title={t('expiredTitle')}>
          {t('expiredBody')}
        </Alert>
      )}
      {!state.isPrepping && step === 'choose' && (
        <>
          <p>{t(review.autoSign ? 'walletRetry' : 'signerSession')}</p>
          <OnlineButton
            variant="secondary"
            disabled={disabled}
            onClick={() => (review.autoSign ? void sign() : setStep('wallets'))}
          >
            {t('browserSign')}
          </OnlineButton>
          <Button
            variant="secondary"
            disabled={disabled}
            onClick={() =>
              run(async () => {
                await onDownload();
                if (mounted.current) setStep('upload');
              })
            }
          >
            {t('offlineSign')}
          </Button>
          <p className="text-text-secondary">{t('offlineHelp')}</p>
        </>
      )}
      {step === 'wallets' && (
        <>
          <OnlineReason />
          {wallets.length ? (
            wallets.map((wallet) => (
              <WalletRow
                key={wallet.id}
                wallet={wallet}
                disabled={disabled}
                onSelect={() =>
                  run(async () => {
                    const api = await window.cardano[wallet.id].enable({
                      extensions: [{ cip: 95 }],
                    });
                    if (!mounted.current) return;
                    setStep('waiting');
                    try {
                      await onWalletSign(api);
                    } finally {
                      if (mounted.current) setStep('choose');
                    }
                  })
                }
              />
            ))
          ) : (
            <p>{t('noWallets')}</p>
          )}
        </>
      )}
      {step === 'upload' && (
        <>
          <p>{t('uploadHelp')}</p>
          <Field>
            <FieldLabel>{t('chooseFile')}</FieldLabel>
            <input
              type="file"
              className={inputBase}
              disabled={disabled}
              accept=".signed,.json,.txt,application/json"
              onChange={(event) => setFile(event.target.files?.[0])}
            />
          </Field>
          {file && <p className="wrap-anywhere">{file.name}</p>}
        </>
      )}
      {!state.isPrepping && step !== 'waiting' && (
        <p className="text-text-secondary">
          {t('expires', {
            time: `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`,
          })}
        </p>
      )}
    </TransactionReviewDialog>
  );
}
