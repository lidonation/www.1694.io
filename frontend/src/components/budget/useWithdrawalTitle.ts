'use client';
import { withdrawalName } from '@/lib/mirWithdrawal';
import type { ProposalRecord } from '@/lib/proposalDetail';
import { useProposalCardTranslations } from './useProposalCardTranslations';

/** The confirmed purpose, or a translated name that claims none. Undefined for any other record. */
export function useWithdrawalTitle() {
  const t = useProposalCardTranslations();
  return (
    record:
      Pick<ProposalRecord, 'mirWithdrawal' | 'paymentLabel'> | null | undefined,
  ) => {
    const withdrawal = record?.mirWithdrawal;
    if (!withdrawal) return undefined;
    return (
      record.paymentLabel?.purpose ??
      t(`withdrawal.names.${withdrawalName(withdrawal)}`, {
        epoch: withdrawal.epoch,
      })
    );
  };
}
