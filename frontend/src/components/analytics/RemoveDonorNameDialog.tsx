'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { moneyValues } from '@/components/formatting/Money';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/authContext';
import { longDateValue } from '@/lib/valueFormatters';
import { showDonorName } from '@/lib/donorNameCache';
import { removeDonorName } from '@/services/requests/donorNames';
import { DialogSection } from './DialogSection';
import { shortAddress, shortHash, wholeAda } from './donationFormat';

export interface RemoveDonorNameDialogProps {
  donation: {
    reference: string;
    transaction: string;
    amount: string;
    date: string;
  };
  name: string;
  address: string;
  onClose: () => void;
  onRemoved?: () => void;
  finalFocus?: () => HTMLElement | null;
}

/** One confirmation and no signature: removing only lessens what is public. */
export function RemoveDonorNameDialog({
  donation,
  name,
  address,
  onClose,
  onRemoved,
  finalFocus,
}: RemoveDonorNameDialogProps) {
  const t = useTranslations('donorNaming');
  const line = useTranslations('donorLine');
  const locale = useLocale();
  const client = useQueryClient();
  const { accountInfo } = useAuth();
  const [state, setState] = useState<'confirm' | 'removed' | 'failed'>(
    'confirm',
  );
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const summary = t.rich('donationSummary', {
    transaction: shortHash(donation.transaction),
    ...moneyValues({ amount: wholeAda(donation.amount) }),
    date: longDateValue(donation.date, locale) ?? line('dateUnknown'),
  });
  const remove = async () => {
    setBusy(true);
    try {
      await removeDonorName(donation.reference);
      if (!mounted.current) return;
      const stake = accountInfo?.stakeKeyBech32;
      if (stake) showDonorName(client, [donation.reference], stake, null);
      onRemoved?.();
      setState('removed');
    } catch {
      if (mounted.current) setState('failed');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const removed = state === 'removed';
  return (
    <Modal
      open
      size="preferences"
      focusTitle
      finalFocus={finalFocus}
      title={t(removed ? 'removedTitle' : 'removeTitle')}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        removed ? (
          <Button onClick={onClose}>{t('done')}</Button>
        ) : (
          <>
            <Button pending={busy} onClick={() => void remove()}>
              {t('removeConfirm')}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              {t('keepName')}
            </Button>
          </>
        )
      }
    >
      <div className="gap-space-4 pb-space-1 grid min-w-0">
        <p>{removed ? t('removedBody') : t('removeBody', { name })}</p>
        <DialogSection label={t('donation')}>
          <p className="type-mono-small wrap-anywhere">{summary}</p>
        </DialogSection>
        {removed ? null : (
          <DialogSection label={t('address')}>
            <p
              className="type-mono-small wrap-anywhere"
              title={address}
              translate="no"
            >
              {shortAddress(address)}
            </p>
          </DialogSection>
        )}
        {state === 'failed' ? (
          <p role="alert" className="type-body-small text-status-danger">
            {t('removeFailed')}
          </p>
        ) : null}
        <p role="status" aria-live="polite" className="sr-only">
          {removed ? t('removedTitle') : ''}
        </p>
      </div>
    </Modal>
  );
}
