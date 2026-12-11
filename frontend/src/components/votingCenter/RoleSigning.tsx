'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { useNow, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Link } from '@/components/ui/Link';
import { useAdaFormatter } from '@/components/formatting/Values';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { lovelaceAsAda } from '@/lib/votingCenter';
import type {
  SigningActions,
  SigningBatch,
  SigningLoad,
  SigningProof,
  SigningTransaction,
} from './roleSigning.types';

const hex = /^[a-f0-9]+$/i;
const nearExpiryMs = 30 * 60 * 1000;

function isExpired(tx: SigningTransaction) {
  return (
    !Number.isFinite(Date.parse(tx.expiresAt)) ||
    Date.parse(tx.expiresAt) <= Date.now()
  );
}

function ProofForm({
  tx,
  disabled,
  verify,
  wallet,
}: {
  tx: SigningTransaction;
  disabled: boolean;
  verify: (getProof: () => Promise<SigningProof>) => Promise<void>;
  wallet: SigningActions['signWithWallet'];
}) {
  const t = useTranslations('votingCenter.roleSigning');
  const fileId = useId();
  const [signature, setSignature] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [file, setFile] = useState<File>();
  const sig = signature.trim();
  const key = publicKey.trim();
  const valid =
    sig.length === 128 && key.length === 64 && hex.test(sig) && hex.test(key);
  function paste(event: FormEvent) {
    event.preventDefault();
    if (!disabled && valid)
      void verify(async () => ({
        method: 'cardano-signer',
        signature: sig,
        publicKey: key,
      }));
  }
  return (
    <>
      <form className="flex flex-col items-start gap-3" onSubmit={paste}>
        <Field
          label={t('signature')}
          disabled={disabled}
          value={signature}
          onChange={(event) => setSignature(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <Field
          label={t('publicKey')}
          disabled={disabled}
          value={publicKey}
          onChange={(event) => setPublicKey(event.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <Button type="submit" variant="secondary" disabled={disabled || !valid}>
          {t('verify')}
        </Button>
      </form>
      <details className="flex flex-col gap-3">
        <summary className="type-label cursor-pointer">
          {t('otherMethods')}
        </summary>
        <div className="mt-3 flex flex-col items-start gap-3">
          {wallet && (
            <Button
              variant="secondary"
              disabled={disabled}
              onClick={() =>
                void verify(async () => ({
                  method: 'wallet',
                  witness: await wallet(tx),
                }))
              }
            >
              {t('wallet')}
            </Button>
          )}
          <h3 className="type-body-strong">
            <code>cardano-cli</code>
          </h3>
          <Command label={t('witnessCommand')} value={tx.commands.witness} />
          <label htmlFor={fileId} className="type-label">
            {t('witnessFile')}
          </label>
          <input
            className="max-w-full"
            id={fileId}
            type="file"
            accept=".witness,.json"
            disabled={disabled}
            onChange={(event) => setFile(event.target.files?.[0])}
          />
          <Button
            variant="secondary"
            disabled={disabled || !file}
            onClick={() => {
              if (!file) return;
              void verify(async () => {
                if (file.size === 0 || file.size > 4096)
                  throw new Error('witness_refused');
                return { method: 'cardano-cli', witness: await file.text() };
              });
            }}
          >
            {t('verifyWitness')}
          </Button>
        </div>
      </details>
    </>
  );
}

function Command({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="type-label">{label}</span>
      <code
        className="bg-surface-sunken rounded-medium p-2 wrap-anywhere"
        tabIndex={0}
        aria-label={label}
      >
        {value}
      </code>
    </div>
  );
}

function SigningBatchView({
  batch,
  actions,
}: {
  batch: SigningBatch;
  actions: SigningActions;
}) {
  const t = useTranslations('votingCenter');
  const s = useTranslations('votingCenter.roleSigning');
  const ada = useAdaFormatter();
  const now = useNow({ updateInterval: 1000 }).getTime();
  const [verified, setVerified] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string>();
  const [sent, setSent] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [error, setError] = useState<{ target: string; message: string }>();
  const inFlight = useRef(false);
  const transactions = batch.transactions;
  const states = transactions.map((tx) =>
    tx.state === 'awaiting_signature' && verified.has(tx.txHash)
      ? 'ready'
      : tx.state,
  );
  const ready = states.filter((state) => state === 'ready').length;
  const timeLeft = Math.min(
    ...transactions.map((tx) => Date.parse(tx.expiresAt) - now),
  );
  const expired =
    states.includes('expired') || !Number.isFinite(timeLeft) || timeLeft <= 0;
  const allReady =
    ready > 0 &&
    states.every((state) =>
      ['ready', 'pending', 'submitted', 'confirmed'].includes(state),
    ) &&
    !expired;
  const allOnChain =
    states.length > 0 && states.every((state) => state === 'confirmed');
  const allSent =
    states.length > 0 &&
    states.every((state) => state === 'submitted' || state === 'confirmed');
  async function perform(target: string, operation: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(target);
    setError(undefined);
    try {
      await operation();
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : undefined;
      const message =
        code === 'signed_with_another_key'
          ? s('anotherKey')
          : code === 'witness_refused'
            ? s('witnessRefused')
            : code === 'role_vote_expired'
              ? s('expired')
              : target === 'send'
                ? s('sendFailed')
                : s('signatureRefused');
      if (target === 'send') setSendFailed(true);
      setError({ target, message });
    } finally {
      setBusy(undefined);
      inFlight.current = false;
    }
  }
  if (!transactions.length) return <p role="status">{s('empty')}</p>;
  return (
    <div className="flex w-full min-w-0 flex-col items-start gap-4">
      {batch.reopened && (
        <Alert kind="info" title={s('reopened')}>
          {s('reopenedBody')}
        </Alert>
      )}
      {!allSent &&
        !sent &&
        (expired ? (
          <Alert kind="warning" title={s('expired')}>
            {s('expiredBody')}
          </Alert>
        ) : (
          timeLeft <= nearExpiryMs && (
            <Alert kind="warning" title={s('littleTime')}>
              {s('littleTimeBody')}
            </Alert>
          )
        ))}
      <p role="status">
        {allOnChain
          ? s('onChain')
          : allSent || sent
            ? s('sent')
            : busy === 'send'
              ? s('sending')
              : busy
                ? s('verifying')
                : s('progress', { signed: ready, total: transactions.length })}
      </p>
      {transactions.map((tx, i) => {
        const state = states[i];
        return (
          <section
            key={tx.txHash}
            className="border-border-subtle rounded-medium flex w-full min-w-0 flex-col gap-4 border p-4"
          >
            <h2 className="type-title-sm">
              {t('ballot.transaction', {
                index: i + 1,
                total: transactions.length,
              })}
            </h2>
            <Command label={s('hash')} value={tx.txHash} />
            <p>
              {s('fee', { amount: ada(lovelaceAsAda(tx.feeLovelace), 'list') })}
            </p>
            <ul className="flex flex-col gap-1">
              {tx.votes.map((vote) => {
                const id = canonicalGovernanceActionId(vote.action);
                return (
                  <li key={vote.action} className="wrap-anywhere">
                    {id ? (
                      <Link href={`/voting-center/actions/${id}`}>
                        {vote.title ?? vote.action}
                      </Link>
                    ) : (
                      (vote.title ?? vote.action)
                    )}
                    {' · '}
                    {t(`choice.${vote.choice}`)}
                  </li>
                );
              })}
            </ul>
            <a
              className="text-link self-start underline"
              download={tx.file.name}
              href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(tx.file.envelope))}`}
            >
              {s('download')}
            </a>
            <Command label={s('hashCommand')} value={tx.commands.txid} />
            {state === 'awaiting_signature' && !expired && !sent ? (
              <>
                <Command label={s('signCommand')} value={tx.commands.sign} />
                <ProofForm
                  tx={tx}
                  disabled={Boolean(busy)}
                  wallet={actions.signWithWallet}
                  verify={(getProof) =>
                    perform(tx.txHash, async () => {
                      const proof = await getProof();
                      if (transactions.some(isExpired))
                        throw new Error('role_vote_expired');
                      await actions.verify(batch.id, tx.txHash, proof);
                      setVerified(
                        (previous) => new Set([...previous, tx.txHash]),
                      );
                    })
                  }
                />
              </>
            ) : (
              <p>{s(`state.${state}`)}</p>
            )}
            {error?.target === tx.txHash && (
              <Alert kind="danger" title={s('refused')}>
                {error.message}
              </Alert>
            )}
          </section>
        );
      })}
      {!allSent && !sent && (
        <Button
          disabled={!allReady || sendFailed || Boolean(busy)}
          onClick={() => {
            if (!allReady || sendFailed) return;
            void perform('send', async () => {
              if (transactions.some(isExpired))
                throw new Error('role_vote_expired');
              await actions.send(batch.id);
              setSent(true);
            });
          }}
        >
          {s('send')}
        </Button>
      )}
      {error?.target === 'send' && (
        <Alert kind="danger" title={s('refused')}>
          {error.message}
        </Alert>
      )}
    </div>
  );
}

export function RoleSigning({
  load,
  actions,
}: {
  load: SigningLoad;
  actions: SigningActions;
}) {
  const t = useTranslations('votingCenter.roleSigning');
  return (
    <main className="base_container py-space-6 flex min-w-0 flex-col items-start gap-4">
      <h1 className="type-title-xl">{t('title')}</h1>
      {load.state === 'loading' && <p role="status">{t('loading')}</p>}
      {load.state === 'locked' && (
        <Alert kind="warning" title={t('locked')}>
          {t('lockedBody')}
        </Alert>
      )}
      {load.state === 'failed' && (
        <>
          <Alert kind="danger" title={t('failed')}>
            {t('failedBody')}
          </Alert>
          <Button variant="secondary" onClick={load.retry}>
            {t('retry')}
          </Button>
        </>
      )}
      {load.state === 'loaded' && (
        <SigningBatchView
          key={load.batch.id}
          batch={load.batch}
          actions={actions}
        />
      )}
    </main>
  );
}
