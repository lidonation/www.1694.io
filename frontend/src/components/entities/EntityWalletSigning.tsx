'use client';

import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { useTranslations } from 'next-intl';
import { authService } from '@/auth/authService';
import { parseSignerJSON, signerCommand } from '@/auth/cardanoSigner';
import { Button } from '@/components/ui/Button';
import { SignedMessageDialog } from '@/components/ui/SignedMessageDialog';
import type { SignedMessageState } from '@/components/ui/signedMessage.types';
import { addressBech32ToHex } from '@/lib/cardano/address';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import {
  issueWalletLinkChallenge,
  proveWalletLink,
  WalletProofRefusal,
  type WalletLinkChallenge,
  type ProofSignature,
  type WalletSigningTarget,
  type WalletLinkReceipt,
  type ProofMethod,
} from '@/services/requests/entityWalletSigning';
import { LinkedWallet } from './LinkedWallet';
import { useEntityTranslations } from './useEntityTranslations';

const MAX_FILE_BYTES = 65536;
type IssuedChallenge = WalletLinkChallenge & {
  /** Local clock deadline: the server's window, started when it arrived. */
  deadline: number;
  minutes: number;
};
// The device clock may disagree with the server's, so only the window's length
// is taken from the server's timestamps, never its absolute expiry.
function issued(challenge: WalletLinkChallenge): IssuedChallenge {
  const windowMs =
    Date.parse(challenge.expiresAt) - Date.parse(challenge.issuedAt);
  return {
    ...challenge,
    deadline: Date.now() + windowMs,
    minutes: Math.max(1, Math.round(windowMs / 60_000)),
  };
}
const expired = (challenge: IssuedChallenge) =>
  challenge.deadline <= Date.now();
const refusalStates: Record<WalletProofRefusal['code'], SignedMessageState> = {
  another_address_signed: 'wrongAddress',
  challenge_expired: 'expired',
  challenge_used: 'unconfirmed',
};
const walletRefused = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error.code === 3 || error.code === -3);

export function EntityWalletSigning({
  slug,
  target,
  onClose,
  onActivity,
  finalFocus,
}: {
  slug: string;
  target: WalletSigningTarget & { title: string; id: string };
  onClose: (cancelled: boolean) => void;
  onActivity: () => void;
  finalFocus?: ComponentProps<typeof SignedMessageDialog>['finalFocus'];
}) {
  const t = useTranslations('entityWalletSigning');
  const parts = useEntityTranslations();
  const [state, setState] = useState<SignedMessageState>('loading');
  const [challenge, setChallenge] = useState<IssuedChallenge>();
  const [receipt, setReceipt] = useState<WalletLinkReceipt>();
  const [notice, setNotice] = useState('');
  const [generation, setGeneration] = useState(0);
  const attempt = useRef<AbortController | null>(null);
  const working = useRef(false);
  const reportActivity = useRef(onActivity);
  useEffect(() => {
    reportActivity.current = onActivity;
  }, [onActivity]);
  const { action, stakeAddress } = target;
  useEffect(() => {
    const controller = new AbortController();
    attempt.current = controller;
    working.current = false;
    void issueWalletLinkChallenge(
      slug,
      { action, stakeAddress },
      controller.signal,
    ).then(
      (result) => {
        if (controller.signal.aborted) return;
        // The service rejects a challenge whose window is not positive.
        setChallenge(issued(result));
        setState('review');
        reportActivity.current();
      },
      () => {
        if (!controller.signal.aborted) setState('unavailable');
      },
    );
    return () => controller.abort();
  }, [slug, action, stakeAddress, generation]);

  function restart() {
    attempt.current?.abort();
    setChallenge(undefined);
    setNotice('');
    setState('loading');
    setGeneration((value) => value + 1);
  }
  function close() {
    if (state === 'saving') return;
    attempt.current?.abort();
    onClose(state !== 'linked' && state !== 'unconfirmed');
  }
  async function submit(
    method: ProofMethod,
    getSignature: () => Promise<ProofSignature>,
  ) {
    const controller = attempt.current;
    if (!controller || !challenge || working.current) return;
    if (expired(challenge)) {
      setState('expired');
      return;
    }
    working.current = true;
    setNotice('');
    if (method === 'signed_message') setState('waiting');
    try {
      let signature: ProofSignature;
      try {
        signature = await getSignature();
      } catch (error) {
        if (controller.signal.aborted) return;
        if (method === 'signed_message_offline') setNotice(t('invalidFile'));
        else setState(walletRefused(error) ? 'cancelled' : 'offline');
        return;
      }
      if (controller.signal.aborted) return;
      if (expired(challenge)) {
        setState('expired');
        return;
      }
      setState('saving');
      try {
        const result = await proveWalletLink(
          slug,
          target,
          challenge,
          signature,
          method,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setReceipt(result);
          setState('linked');
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setState(
          error instanceof WalletProofRefusal
            ? refusalStates[error.code]
            : 'unconfirmed',
        );
      } finally {
        if (!controller.signal.aborted) reportActivity.current();
      }
    } finally {
      if (!controller.signal.aborted) working.current = false;
    }
  }
  const wallet = authService.getWalletApi();
  const signData =
    challenge && wallet && typeof wallet.signData === 'function'
      ? () =>
          wallet.signData(
            addressBech32ToHex(challenge.stakeAddress),
            challenge.dataHex,
          )
      : undefined;
  async function copy(value: string) {
    const controller = attempt.current;
    try {
      await navigator.clipboard.writeText(value);
      if (!controller?.signal.aborted) setNotice(t('copied'));
    } catch {
      if (!controller?.signal.aborted) setNotice(t('copyFailed'));
    }
  }
  function download(message: string) {
    const url = URL.createObjectURL(
      new Blob([message], { type: 'text/plain;charset=utf-8' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = '1694-wallet-link-challenge.txt';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const reviewing = state === 'review';
  const showingMessage = reviewing || state === 'waiting';
  const offline = state === 'offline' && challenge;
  const command = offline ? signerCommand(offline) : '';
  return (
    <SignedMessageDialog
      state={state}
      title={t('title')}
      status={state === 'review' ? '' : t(`status.${state}`)}
      onClose={close}
      finalFocus={finalFocus}
      busy={state === 'saving'}
      preview={
        challenge && (showingMessage || offline)
          ? {
              badge: t('badge'),
              network: t(challenge.networkId === 1 ? 'mainnet' : 'preview'),
              heading: t('publicHeading'),
              intro: showingMessage ? t('intro') : undefined,
              statement: (
                <>
                  <p className="type-body-strong">
                    {parts('wallet.statement')}
                  </p>
                  <p translate="no" lang="und">
                    {target.title}
                  </p>
                  <p>{parts('wallet.method.signedMessage')}</p>
                  <p>{parts('wallet.disclaimer')}</p>
                </>
              ),
            }
          : undefined
      }
      challenge={
        challenge && showingMessage
          ? {
              ...challenge,
              heading: t('messageHeading'),
              expiry: t('expiry', { minutes: challenge.minutes }),
            }
          : undefined
      }
      copyMessage={
        challenge && showingMessage ? (
          <Button
            variant="secondary"
            onClick={() => void copy(challenge.message)}
          >
            {t('copyMessage')}
          </Button>
        ) : undefined
      }
      actions={
        state !== 'saving' && (
          <>
            {reviewing && signData && (
              <Button onClick={() => void submit('signed_message', signData)}>
                {t('sign')}
              </Button>
            )}
            {reviewing && (
              <Button
                variant="secondary"
                onClick={() => {
                  setNotice('');
                  setState('offline');
                }}
              >
                {t('useOffline')}
              </Button>
            )}
            {['expired', 'cancelled', 'wrongAddress', 'unavailable'].includes(
              state,
            ) && <Button onClick={restart}>{t('newMessage')}</Button>}
            <Button variant="secondary" onClick={close}>
              {t(
                state === 'linked' || state === 'unconfirmed'
                  ? 'done'
                  : 'cancel',
              )}
            </Button>
          </>
        )
      }
    >
      {state === 'linked' && <p>{t('published')}</p>}
      {state === 'wrongAddress' && (
        <p>{t('expected', { address: stakeAddress })}</p>
      )}
      {offline && (
        <ol className="gap-space-3 flex list-decimal flex-col ps-5">
          <li>
            <Button
              variant="secondary"
              onClick={() => download(offline.message)}
            >
              {t('download')}
            </Button>
          </li>
          <li>
            {t('signOffline')}
            <pre
              className="font-mono wrap-anywhere whitespace-pre-wrap select-text"
              translate="no"
              dir="ltr"
            >
              {command}
            </pre>
            <Button variant="secondary" onClick={() => void copy(command)}>
              {t('copyCommand')}
            </Button>
          </li>
          <li>
            <label className="gap-space-2 flex flex-col">
              {t('upload')}
              <input
                type="file"
                accept=".json,application/json"
                className="min-h-11 w-full min-w-0"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file)
                    void submit('signed_message_offline', async () => {
                      if (file.size > MAX_FILE_BYTES)
                        throw new Error('Signature file is too large');
                      return parseSignerJSON(await file.text());
                    });
                }}
              />
            </label>
          </li>
        </ol>
      )}
      {offline && <p>{t('expiry', { minutes: offline.minutes })}</p>}
      <p aria-live="polite" className={notice ? undefined : 'sr-only'}>
        {notice}
      </p>
      {receipt && (
        <LinkedWallet
          stakeAddress={receipt.stakeAddress}
          action={{
            title: target.title,
            href: `${governanceActionPath}/${encodeURIComponent(target.id)}`,
          }}
          method="signed-message"
          provedAt={receipt.provedAt}
          otherActions={receipt.sharedWithActions}
        />
      )}
    </SignedMessageDialog>
  );
}
