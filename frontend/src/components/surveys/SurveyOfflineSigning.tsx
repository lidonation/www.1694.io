'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { RoleSigning } from '@/components/votingCenter/RoleSigning';
import { sendSignedBatch } from '@/components/votingCenter/sendSignedBatch';
import type {
  SigningActions,
  SigningTransaction,
} from '@/components/votingCenter/roleSigning.types';
import { errorCode } from '@/lib/cardano/votingCenterFees';
import type { CardanoApiWallet } from '@/models/wallet';
import axios from '@/services/axiosInstance';

const roleVotes = '/voting-center/role-votes';
type Batch = { transactions: SigningTransaction[] };

/** Signs one survey transaction away from the wallet, and reports once it is sent. */
export function SurveyOfflineSigning({
  build,
  credential,
  wallet,
  title,
  note,
  preferOfflinePayment,
  onSent,
  reset,
}: {
  build: { batchId: string; txHash: string };
  credential: string;
  /** Absent when 1694.io pays the fee and there is nothing for a wallet to sign. */
  wallet?: CardanoApiWallet;
  title?: string;
  note: string;
  preferOfflinePayment?: boolean;
  onSent: (txHash: string) => void;
  /** Back to the review, once this transaction can no longer be sent. */
  reset: () => void;
}) {
  const t = useTranslations('surveyBuilder');
  const endpoint = `${roleVotes}/batches/${build.batchId}`;
  const batch = useQuery({
    queryKey: ['surveys', 'offline', build.batchId, credential],
    queryFn: async () => {
      const { data } = await axios.get<Batch>(endpoint);
      if (
        data.transactions.length !== 1 ||
        data.transactions[0].txHash !== build.txHash
      )
        throw new Error('transaction_mismatch');
      return data.transactions[0];
    },
    retry: false,
  });
  const state = batch.data?.state;
  const sent =
    state === 'pending' || state === 'submitted' || state === 'confirmed';
  const reported = useRef(false);
  useEffect(() => {
    if (!sent || reported.current) return;
    reported.current = true;
    onSent(build.txHash);
  }, [sent, onSent, build.txHash]);
  const actions: SigningActions = {
    preferOfflinePayment,
    signPayment: wallet
      ? (tx) => wallet.signTx(tx.file.envelope.cborHex, true)
      : undefined,
    async verify(_, txHash, proof) {
      try {
        await axios.post(`${roleVotes}/${txHash}/signature`, {
          ...proof,
          credential,
        });
      } catch (error) {
        throw new Error(String(errorCode(error) ?? 'signature_refused'));
      }
      await batch.refetch();
    },
    async send() {
      try {
        await sendSignedBatch(endpoint);
      } finally {
        await batch.refetch();
      }
    },
  };
  // The confirmation page is opening.
  if (sent) return null;
  if (state === 'expired' || state === 'rejected')
    return (
      <div className="space-y-space-3">
        <Alert kind="danger" title={t(state)}>
          {null}
        </Alert>
        <Button type="button" onClick={reset}>
          {t('backToReview')}
        </Button>
      </div>
    );
  return (
    <>
      <RoleSigning
        title={title}
        actions={actions}
        load={
          // A failed re-read keeps the loaded batch, and with it the send's outcome.
          batch.data
            ? {
                state: 'loaded',
                batch: { id: build.batchId, transactions: [batch.data] },
              }
            : batch.isError
              ? { state: 'failed', retry: () => void batch.refetch() }
              : { state: 'loading' }
        }
      />
      <p>{note}</p>
    </>
  );
}
