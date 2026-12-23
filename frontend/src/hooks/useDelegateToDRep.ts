'use client';
import { useAuth } from '@/context/authContext';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { GovernanceCertificate } from '@/lib/cardano/governance';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { useGetSingleDRepQuery } from './useGetSingleDRepQuery';
import { useWallet, ModalType, useModals } from '@/context/globalContext';
import { AuthMethod } from '../../types/auth';
import { useTranslations } from 'next-intl';
import type {
  DelegationMatchContext,
  TransactionReview,
} from '../../types/transactionReview';
import { TRANSACTION_CANCELLED } from '@/lib/transactionReview';
import { transactionReason } from '@/lib/transactionOutcome';
import { useRouter } from '@/navigation';
import {
  pendingReceipt,
  readReceipts,
  receiptId,
  transactionPath,
} from '@/lib/transactions/receipts';
import { useOpenTransaction } from './useOpenTransaction';
import type { UnsentOutcome } from '../../types/transactionOutcome';

type DelegateOptions = {
  isRetired?: boolean;
  match?: DelegationMatchContext;
};

export const useDelegateTodRep = () => {
  const {
    signAndSubmitTransaction,
    buildVoteDelegationCert,
    buildDRepRetirementCert,
    buildStakeKeyRegCert,
    wallet: {
      addressBech32,
      stakeKey,
      stakeKeyBech32,
      isConnected,
      dRepIdBech32,
      registeredStakeKeysListState,
    },
    activeWallet,
  } = useWallet();
  const { requestSignIn, pendingIntent, takeIntent } = useAuth();
  const openTransaction = useOpenTransaction();
  const { push } = useRouter();
  const t = useTranslations('delegationReview');
  const active = useRef(false);
  const { addErrorAlert } = useGlobalNotifications();
  const { openModal, closeModal } = useModals();
  const { dRep } = useGetSingleDRepQuery(dRepIdBech32);
  const [isDelegating, setIsDelegating] = useState<string | null>(null);
  // Try again can fire after the wallet session or route changed.
  const latestDelegate = useRef<typeof delegate>(undefined);

  const processDelegation = async (
    dRepId: string,
    review: TransactionReview,
    retirementDeposit: string | undefined,
    options?: DelegateOptions,
  ) => {
    const targetName = review.delegation?.targetName ?? dRepId;
    const currentName = review.delegation?.currentName ?? null;
    const show = (outcome: UnsentOutcome) => {
      let retried = false;
      openModal(ModalType.DELEGATION_RESULT, {
        outcome,
        currentName,
        onClose: () => closeModal(ModalType.DELEGATION_RESULT),
        onRetry: () => {
          if (retried) return;
          retried = true;
          closeModal(ModalType.DELEGATION_RESULT);
          active.current = false;
          void latestDelegate.current?.(dRepId, options);
        },
      });
    };
    try {
      // Order matters and is kept: retire own DRep, register stake, delegate.
      const certificates: GovernanceCertificate[] = [];

      // Build exactly the retirement the confirmation disclosed.
      if (retirementDeposit) {
        const retirementCert = await buildDRepRetirementCert(retirementDeposit);
        certificates.push(retirementCert);
      }

      if (!registeredStakeKeysListState.length) {
        const stakeKeyRegCert = await buildStakeKeyRegCert();
        certificates.push(stakeKeyRegCert);
      }

      const voteDelegationCert = await buildVoteDelegationCert(dRepId);
      certificates.push(voteDelegationCert);

      const outcome = await signAndSubmitTransaction(
        'delegationTxn',
        certificates,
        {
          review,
          disableDownload: activeWallet === AuthMethod.HOT_WALLET,
          disableSigning: activeWallet === AuthMethod.CARDANO_SIGNER,
          ...(activeWallet === AuthMethod.CARDANO_SIGNER && {
            deriveUtxosFrom: addressBech32,
          }),
        },
      );
      if (outcome?.status === 'submitted') {
        openTransaction({
          transactions: [{ hash: outcome.hash }],
          subject: {
            kind: 'delegation',
            target: dRepId,
            name: targetName,
            previous: currentName,
            stakeAddress: review.expectedStakeAddress,
          },
        });
      } else if (outcome?.status) {
        show(outcome);
      } else {
        show({ status: 'failed', reason: '' });
      }
    } catch (error: unknown) {
      if (!(error instanceof Error && error.message === TRANSACTION_CANCELLED))
        show({
          status: 'failed',
          reason: transactionReason(error),
        });
    } finally {
      active.current = false;
      setIsDelegating(null);
    }
  };

  const delegate = async (
    dRepId: string | undefined,
    options?: DelegateOptions,
  ) => {
    if (!dRepId) return;
    if (
      options?.match &&
      (!isConnected ||
        !stakeKey ||
        stakeKeyBech32 !== options.match.stakeAddress)
    ) {
      addErrorAlert(t('walletMismatch'));
      return;
    }
    const pending = pendingReceipt(
      readReceipts(),
      (subject) =>
        subject.kind === 'delegation' &&
        subject.stakeAddress === stakeKeyBech32,
    );
    if (pending) {
      push(transactionPath(receiptId(pending)));
      return;
    }
    if (active.current) return;
    if (!isConnected || !stakeKey || !stakeKeyBech32) {
      requestSignIn({
        kind: 'delegate',
        drepId: dRepId,
        isRetired: options?.isRetired,
      });
      return;
    }
    // The retirement certificate needs the deposit; refuse before reviewing.
    if (dRep?.is_registered_as_sole_voter && !dRep.deposit) {
      addErrorAlert(t('soleVoterDepositUnavailable'));
      return;
    }
    const retirementDeposit = dRep?.is_registered_as_sole_voter
      ? String(dRep.deposit)
      : undefined;
    active.current = true;
    setIsDelegating(dRepId);
    const cancel = () => {
      active.current = false;
      setIsDelegating(null);
      closeModal(ModalType.DELEGATION);
    };
    openModal(ModalType.DELEGATION, {
      targetId: dRepId,
      ...(retirementDeposit && {
        ownDrepRetirement: { id: dRepIdBech32, deposit: retirementDeposit },
      }),
      isRetired: Boolean(options?.isRetired),
      ...(options?.match && { match: options.match }),
      stakeKey,
      stakeAddress: stakeKeyBech32,
      registrationRequired: !registeredStakeKeysListState.length,
      autoSign: activeWallet === AuthMethod.HOT_WALLET,
      onCancel: cancel,
      onContinue: (review) => {
        closeModal(ModalType.DELEGATION);
        void processDelegation(dRepId, review, retirementDeposit, options);
      },
    });
  };

  useEffect(() => {
    latestDelegate.current = delegate;
  });

  const resumeDelegation = useEffectEvent(() => {
    const intent = takeIntent('delegate');
    if (intent?.kind === 'delegate')
      void delegate(intent.drepId, { isRetired: intent.isRetired });
  });
  useEffect(() => {
    if (
      !isConnected ||
      !stakeKey ||
      !stakeKeyBech32 ||
      pendingIntent?.kind !== 'delegate'
    )
      return;
    const frame = requestAnimationFrame(() => resumeDelegation());
    return () => cancelAnimationFrame(frame);
  }, [isConnected, stakeKey, stakeKeyBech32, pendingIntent]);

  return {
    delegate,
    isDelegating,
  };
};
