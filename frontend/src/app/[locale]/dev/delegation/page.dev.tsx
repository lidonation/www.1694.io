'use client';
import { useEffect, useState } from 'react';
import { DelegationConfirmation } from '@/components/organisms/DelegationConfirmation';
import { DelegationResult } from '@/components/organisms/DelegationResult';
import type { UnsentOutcome } from '../../../../../types/transactionOutcome';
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
  const [outcome, setOutcome] = useState<UnsentOutcome>();
  return (
    <section
      data-delegation-ready={ready}
      className="bg-surface-page text-text-primary p-space-5 min-h-screen"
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
        [
          { status: 'declined' },
          {
            status: 'rejected',
            reason: 'Not enough ada in the wallet to cover the fee',
          },
        ] as const
      ).map((next) => (
        <button
          key={next.status}
          onClick={() => {
            setVariant('');
            setReview(undefined);
            setOutcome(next);
          }}
        >
          {next.status}
        </button>
      ))}
      {outcome && (
        <DelegationResult
          outcome={outcome}
          currentName="Grace Hopper"
          onClose={() => setOutcome(undefined)}
          onRetry={() => {
            setOutcome(undefined);
            setVariant('confirm');
          }}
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
