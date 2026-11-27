'use client';
import { useRef, useState } from 'react';
import type { GovernanceCertificate } from '@/lib/cardano/governance';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { useGetSingleDRepQuery } from './useGetSingleDRepQuery';
import { useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useWallet, ModalType, useModals } from '@/context/globalContext';
import { pollTransaction } from '@/lib';
import { AuthMethod } from '../../types/auth';
import { useTranslations } from 'next-intl';
import type { TransactionReview } from '../../types/transactionReview';
import { TRANSACTION_CANCELLED } from '@/lib/transactionReview';

type DelegateOptions = {
  isRetired?: boolean;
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
  const queryClient = useQueryClient();
  const t = useTranslations('delegationReview');
  const active = useRef(false);
  const { addSuccessAlert, addErrorAlert, addPendingAlert } =
    useGlobalNotifications();
  const { openModal, closeModal } = useModals();
  const { dRep } = useGetSingleDRepQuery(dRepIdBech32);
  const [isDelegating, setIsDelegating] = useState<string | null>(null);

  const processDelegation = async (
    dRepId: string,
    review: TransactionReview,
    retirementDeposit: string | undefined,
  ) => {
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

      const txResult = await signAndSubmitTransaction(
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
      if (txResult?.resultHash) {
        addPendingAlert(t('confirming', { hash: txResult.resultHash }), false);
        const result = await pollTransaction(txResult?.resultHash);
        if (result === true) {
          addSuccessAlert(t('success'));
        } else {
          addErrorAlert(t('confirmationTimedOut'));
        }
      }
      queryClient.invalidateQueries({
        queryKey: [QUERY_KEYS.getAdaHolderCurrentDelegationKey],
      });
    } catch (error: unknown) {
      console.error(error);
      const message = error instanceof Error ? error.message : '';
      if (message !== TRANSACTION_CANCELLED)
        addErrorAlert(message || t('failed'));
    } finally {
      active.current = false;
      setIsDelegating(null);
    }
  };

  const delegate = async (
    dRepId: string | undefined,
    options?: DelegateOptions,
  ) => {
    if (!dRepId || active.current) return;
    if (!isConnected || !stakeKey || !stakeKeyBech32) {
      addErrorAlert(t('loginRequired'));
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
      stakeKey,
      stakeAddress: stakeKeyBech32,
      registrationRequired: !registeredStakeKeysListState.length,
      autoSign: activeWallet === AuthMethod.HOT_WALLET,
      onCancel: cancel,
      onContinue: (review) => {
        closeModal(ModalType.DELEGATION);
        void processDelegation(dRepId, review, retirementDeposit);
      },
    });
  };

  return {
    delegate,
    isDelegating,
  };
};
