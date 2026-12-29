'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useNow, useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { Alert } from '@/components/ui/Alert';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/react/accordion';
import { parseRawSignerJSON } from '@/auth/cardanoSigner';
import { SignerCommand } from '@/components/signing/SignerCommand';
import { SignerJSONInput } from '@/components/signing/SignerJSONInput';
import { Link } from '@/components/ui/Link';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import type {
  SigningActions,
  SigningBatch,
  SigningLoad,
  SigningProof,
  SigningTransaction,
} from './roleSigning.types';
import { StepMarker, type StepMarkerState } from './StepMarker';

const nearExpiryMs = 30 * 60 * 1000;
// A cardano-cli witness envelope is a few hundred bytes; anything larger is not one.
const maxWitnessBytes = 4096;
const refusalMessages = {
  signed_with_another_key: 'anotherKey',
  witness_refused: 'witnessRefused',
  role_vote_expired: 'expired',
  send_unknown: 'sendUnknown',
} as const;

/** The connected wallet's partial signature for the fee inputs; the voting key never signs here. */
function PaymentStep({
  disabled,
  onSign,
  onConnect,
}: {
  disabled: boolean;
  onSign?: () => void;
  onConnect?: () => void;
}) {
  const payment = useTranslations('votingCenter.rolePayment');
  return (
    <div className="space-y-space-2">
      <p>{payment('awaitingWallet')}</p>
      {onSign && (
        <OnlineButton variant="secondary" disabled={disabled} onClick={onSign}>
          {payment('sign')}
        </OnlineButton>
      )}
      {!onSign && (
        <>
          <p>{payment('walletRequired')}</p>
          {onConnect && (
            <Button variant="secondary" onClick={onConnect}>
              {payment('connect')}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function OfflinePaymentProof({
  txHash,
  disabled,
  submit,
}: {
  txHash: string;
  disabled: boolean;
  submit: (proof: SigningProof) => void;
}) {
  const t = useTranslations('votingCenter.rolePayment');
  if (!/^[0-9a-f]{64}$/i.test(txHash)) return null;
  return (
    <div className="gap-space-2 grid min-w-0">
      <p>{t('offlineInstructions')}</p>
      <SignerCommand
        command={`cardano-signer sign --data-hex ${txHash} --secret-key payment.skey --json`}
      />
      <SignerJSONInput
        busy={disabled}
        pasteLabel={t('pastePayment')}
        submitLabel={t('verifyPayment')}
        onSubmit={(json) =>
          submit({
            method: 'payment-cardano-signer',
            ...parseRawSignerJSON(json),
          })
        }
      />
    </div>
  );
}

// Only offer a shell command for the hash shown on this transaction card.
function matchesSignerCommand(tx: SigningTransaction) {
  return (
    /^[0-9a-f]{64}$/i.test(tx.txHash) &&
    ['cold.skey', 'cc-hot.skey', 'drep.skey'].some(
      (key) =>
        tx.commands.sign ===
        `cardano-signer sign --data-hex ${tx.txHash} --secret-key ${key} --json`,
    )
  );
}

// Re-checked at action time: the rendered expiry state can be up to a tick stale.
function isExpired(tx: SigningTransaction) {
  const expiresAt = Date.parse(tx.expiresAt);
  return !Number.isFinite(expiresAt) || expiresAt <= Date.now();
}

function refusalKey(target: string, reason: unknown) {
  const code = reason instanceof Error ? reason.message : '';
  if (Object.hasOwn(refusalMessages, code))
    return refusalMessages[code as keyof typeof refusalMessages];
  return target === 'send' ? 'sendFailed' : 'signatureRefused';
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
  const [file, setFile] = useState<File>();
  const offlineText = useTranslations('signedMessage');
  return (
    <>
      <SignerJSONInput
        busy={disabled}
        submitLabel={t('verify')}
        onSubmit={(json) => {
          const proof = parseRawSignerJSON(json);
          void verify(async () => ({ method: 'cardano-signer', ...proof }));
        }}
      />
      <p className="type-caption text-text-secondary">
        {offlineText('offlineSaveJSON')}
      </p>
      <details className="gap-space-3 flex flex-col">
        <summary className="type-label cursor-pointer">
          {t('otherMethods')}
        </summary>
        <div className="mt-space-3 gap-space-3 flex flex-col items-start">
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
          <OnlineButton
            variant="secondary"
            disabled={disabled || !file}
            onClick={() => {
              if (!file) return;
              void verify(async () => {
                if (file.size === 0 || file.size > maxWitnessBytes)
                  throw new Error('witness_refused');
                return { method: 'cardano-cli', witness: await file.text() };
              });
            }}
          >
            {t('verifyWitness')}
          </OnlineButton>
        </div>
      </details>
    </>
  );
}

function Command({ label, value }: { label: string; value: string }) {
  return (
    <div className="gap-space-1 flex min-w-0 flex-col">
      <span className="type-label">{label}</span>
      <code className="bg-surface-sunken rounded-medium p-space-2 wrap-anywhere">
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
  const payment = useTranslations('votingCenter.rolePayment');
  const now = useNow({ updateInterval: 1000 }).getTime();
  const [verified, setVerified] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string>();
  const [sent, setSent] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [error, setError] = useState<{ target: string; message: string }>();
  const inFlight = useRef(false);
  const [chosen, setChosen] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const shown = useRef<string>(undefined);
  const transactions = batch.transactions;
  const signPayment = actions.signPayment;
  const stateLabel = (state: SigningTransaction['state']) =>
    state === 'awaiting_wallet'
      ? payment('awaitingPayment')
      : s(`state.${state}`);
  const states = transactions.map((tx) =>
    tx.state === 'awaiting_signature' &&
    !tx.walletRequired &&
    verified.has(tx.txHash)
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
  const waiting = (index: number) =>
    states[index] === 'awaiting_signature' ||
    states[index] === 'awaiting_wallet';
  // The next transaction that still needs a signature opens on its own.
  const next = transactions.find((_, index) => waiting(index))?.txHash;
  const open = chosen ?? next;
  const markerState = (index: number): StepMarkerState => {
    if (states[index] === 'rejected' || states[index] === 'expired')
      return 'problem';
    if (!waiting(index)) return 'done';
    return open === transactions[index].txHash ? 'current' : 'upcoming';
  };
  useEffect(() => {
    const previous = shown.current;
    shown.current = open;
    if (previous === undefined || previous === open || !open) return;
    list.current
      ?.querySelector<HTMLElement>(`[data-transaction-trigger="${open}"]`)
      ?.focus();
  }, [open]);
  async function perform(target: string, operation: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(target);
    setError(undefined);
    try {
      await operation();
    } catch (reason) {
      if (target === 'send') setSendFailed(true);
      setError({ target, message: s(refusalKey(target, reason)) });
    } finally {
      setBusy(undefined);
      inFlight.current = false;
    }
  }
  function statusText() {
    if (allOnChain) return s('onChain');
    if (allSent || sent) return s('sent');
    if (busy === 'send') return s('sending');
    if (busy) return s('verifying');
    return s('progress', { signed: ready, total: transactions.length });
  }
  function renderSigning(
    tx: SigningTransaction,
    state: SigningTransaction['state'],
  ) {
    if (expired || sent) return null;
    if (state === 'awaiting_signature')
      return (
        <>
          <div className="gap-space-1 grid min-w-0">
            <span className="type-label">{s('signCommand')}</span>
            {matchesSignerCommand(tx) ? (
              <SignerCommand command={tx.commands.sign} />
            ) : (
              <p className="text-status-danger">{s('refused')}</p>
            )}
          </div>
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
                setVerified((previous) => new Set([...previous, tx.txHash]));
                setChosen(undefined);
              })
            }
          />
        </>
      );
    if (state === 'awaiting_wallet') {
      const browser = (
        <PaymentStep
          disabled={Boolean(busy)}
          onConnect={actions.connectPaymentWallet}
          onSign={
            signPayment &&
            (() =>
              void perform(tx.txHash, async () => {
                const witness = await signPayment(tx);
                if (transactions.some(isExpired))
                  throw new Error('role_vote_expired');
                await actions.verify(batch.id, tx.txHash, {
                  method: 'payment-wallet',
                  witness,
                });
                setChosen(undefined);
              }))
          }
        />
      );
      if (!tx.offlinePaymentAvailable) return browser;
      const offline = (
        <OfflinePaymentProof
          txHash={tx.txHash}
          disabled={Boolean(busy)}
          submit={(proof) =>
            void perform(tx.txHash, async () => {
              if (transactions.some(isExpired))
                throw new Error('role_vote_expired');
              await actions.verify(batch.id, tx.txHash, proof);
              setChosen(undefined);
            })
          }
        />
      );
      return actions.preferOfflinePayment ? (
        offline
      ) : (
        <>
          {browser}
          <details className="min-w-0">
            <summary className="type-label cursor-pointer">
              {payment('offline')}
            </summary>
            <div className="mt-space-3">{offline}</div>
          </details>
        </>
      );
    }
    return null;
  }
  if (!transactions.length) return <p role="status">{s('empty')}</p>;
  return (
    <div className="gap-space-4 flex w-full min-w-0 flex-col items-start">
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
      <p role="status">{statusText()}</p>
      <div ref={list} className="w-full min-w-0">
        <Accordion
          className="gap-space-3 flex w-full min-w-0 flex-col"
          value={open ? [open] : []}
          onValueChange={([value]) => setChosen(value ?? '')}
        >
          {transactions.map((tx, i) => {
            const current = open === tx.txHash;
            return (
              <section
                key={tx.txHash}
                className="border-border-subtle rounded-medium w-full min-w-0 border"
              >
                <AccordionItem value={tx.txHash}>
                  <AccordionHeader render={<h2 />} className="type-title-sm">
                    <AccordionTrigger
                      data-transaction-trigger={tx.txHash}
                      className="gap-space-3 p-space-4 flex min-h-11 w-full items-center text-start focus-visible:outline"
                    >
                      <StepMarker state={markerState(i)} number={i + 1} />
                      <span className="gap-space-1 flex min-w-0 flex-1 flex-col">
                        <span>
                          {t('ballot.transaction', {
                            index: i + 1,
                            total: transactions.length,
                          })}
                        </span>
                        <span className="type-body-small text-text-secondary font-normal">
                          {stateLabel(states[i])}
                        </span>
                      </span>
                    </AccordionTrigger>
                  </AccordionHeader>
                  <AccordionPanel>
                    {current && (
                      <div className="gap-space-4 px-space-4 pb-space-4 flex min-w-0 flex-col">
                        <Command label={s('hash')} value={tx.txHash} />
                        <p>
                          {s.rich(
                            'fee',
                            moneyValues({
                              amount: {
                                lovelace: tx.feeLovelace,
                                context: 'signing',
                              },
                            }),
                          )}
                        </p>
                        <ul className="gap-space-1 flex flex-col">
                          {tx.votes.map((vote) => {
                            const id = canonicalGovernanceActionId(vote.action);
                            return (
                              <li key={vote.action} className="wrap-anywhere">
                                {id ? (
                                  <Link
                                    inline
                                    href={`/voting-center/actions/${id}`}
                                  >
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
                        <Command
                          label={s('hashCommand')}
                          value={tx.commands.txid}
                        />
                        {renderSigning(tx, states[i])}
                        {error?.target === tx.txHash && (
                          <Alert kind="danger" title={s('refused')}>
                            {error.message}
                          </Alert>
                        )}
                      </div>
                    )}
                  </AccordionPanel>
                </AccordionItem>
              </section>
            );
          })}
        </Accordion>
      </div>
      {!allSent && !sent && (
        <OnlineButton
          pending={busy === 'send'}
          pendingLabel={s('sending')}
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
        </OnlineButton>
      )}
      {busy === 'send' && <p>{s('sendingHelp')}</p>}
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
  title,
}: {
  load: SigningLoad;
  actions: SigningActions;
  /** What is being signed; votes unless the host signs something else. */
  title?: string;
}) {
  const t = useTranslations('votingCenter.roleSigning');
  return (
    <div className="base_container py-space-6 gap-space-4 flex min-w-0 flex-col items-start">
      <h1 className="type-title-xl">{title ?? t('title')}</h1>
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
    </div>
  );
}
