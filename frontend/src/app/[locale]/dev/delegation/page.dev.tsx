'use client';
import { useEffect, useState } from 'react';
import { DelegationConfirmation } from '@/components/organisms/DelegationConfirmation';
import { DelegationResult } from '@/components/organisms/DelegationResult';
import type { TransactionOutcome } from '../../../../../types/transactionOutcome';
import { DelegationSigning } from '@/components/organisms/DelegationSigning';
import type { TransactionReview } from '../../../../../types/transactionReview';
import type { TxnModalState } from '@/hooks/useTransactionHandler';
import F from '@/tests/lib/cardano/cslFixtures.json';

export default function DelegationGallery() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const [variant, setVariant] = useState('');
  const [review, setReview] = useState<TransactionReview>();
  const [calls, setCalls] = useState(0);
  const [expiry, setExpiry] = useState(0);
  const [outcome, setOutcome] = useState<TransactionOutcome>();
  const hash = '8c653ee5c9800e6d'.repeat(4);
  return (
    <section
      data-delegation-ready={ready}
      className="bg-surface-page text-text-primary min-h-screen p-6"
    >
      <h1>Delegation verification fixture</h1>
      {['confirm', 'deposit', 'retired', 'signer'].map((value) => (
        <button
          key={value}
          onClick={() => {
            setReview(undefined);
            setOutcome(undefined);
            setVariant(value);
          }}
        >
          {value}
        </button>
      ))}
      {(
        ['declined', 'rejected', 'submitted', 'confirmed', 'timedOut'] as const
      ).map((status) => (
        <button
          key={status}
          onClick={() => {
            setVariant('');
            setReview(undefined);
            let next: TransactionOutcome;
            if (status === 'rejected')
              next = {
                status,
                reason: 'Not enough ada in the wallet to cover the fee',
              };
            else if (status === 'declined') next = { status };
            else next = { status, hash };
            setOutcome(next);
          }}
        >
          {status}
        </button>
      ))}
      {outcome && (
        <DelegationResult
          outcome={outcome}
          targetId={F.keys.targetDrep}
          targetName="Ada Lovelace"
          currentName="Grace Hopper"
          onClose={() => setOutcome(undefined)}
          onRetry={() => {
            setOutcome(undefined);
            setVariant('confirm');
          }}
          onCheckAgain={() => setOutcome({ status: 'submitted', hash })}
        />
      )}
      <output aria-label="Transaction calls">{calls}</output>
      {variant && !review && (
        <DelegationConfirmation
          targetId={F.keys.targetDrep}
          stakeKey={F.addresses.rewardHex}
          stakeAddress={F.addresses.rewardBech32}
          registrationRequired={variant === 'deposit'}
          isRetired={variant === 'retired'}
          autoSign={variant !== 'signer'}
          onCancel={() => setVariant('')}
          onContinue={(value) => {
            setReview(value);
            setExpiry(Date.now() + 3600000);
          }}
        />
      )}
      {review && (
        <DelegationSigning
          state={{
            isOpen: true,
            isPrepping: false,
            pendingTx: { type: 'delegationTxn', review },
            expiresAt: expiry,
            type: 'delegationTxn',
            resolve: null,
            reject: null,
          }}
          onClose={() => {
            setReview(undefined);
            setVariant('');
          }}
          onWalletSign={async () => {
            setCalls((value) => value + 1);
          }}
          onDownload={async () => {}}
          onSubmit={async () => {
            setCalls((value) => value + 1);
          }}
        />
      )}
    </section>
  );
}
