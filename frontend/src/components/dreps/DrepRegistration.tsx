'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import type { Anchor } from '@meshsdk/common';
import { Button } from '@/components/ui/Button';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { accountDestinations as account } from '@/components/layout/header.types';
import { CONFIGURED_NETWORK } from '@/constants';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import type { CardanoApiWallet } from '@/models/wallet';
import { checkTxExists } from '@/services/requests/checkTxExists';
import { signingOutcome, submitWithOutcome } from '@/lib/transactionOutcome';
import { RegistrationProfile } from './RegistrationProfile';

const loadRegistration = () => import('@/lib/cardano/drepRegistration');
type Identity = Awaited<
  ReturnType<
    Awaited<ReturnType<typeof loadRegistration>>['registrationIdentity']
  >
>;
type Parameters = Awaited<
  ReturnType<
    Awaited<ReturnType<typeof loadRegistration>>['registrationParameters']
  >
>;
type Review = Awaited<
  ReturnType<
    Awaited<ReturnType<typeof loadRegistration>>['prepareRegistration']
  >
>;
const steps = ['wallet', 'meaning', 'profile', 'review'] as const;
const retryable = [
  'declined',
  'signFailed',
  'rejected',
  'prepareFailed',
  'insufficient',
  'depositError',
  'profileFailed',
  'parametersChanged',
];

export function DrepRegistration() {
  const { walletApi, wallet } = useWallet();
  const { openModal } = useModals();
  const t = useTranslations('drepRegistration');
  return (
    <div className="base_container gap-space-5 py-space-6 flex min-w-0 flex-col">
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/', hideOnPhone: true },
          { label: t('dreps'), href: '/dreps' },
          { label: t('title') },
        ]}
      />
      <div className="gap-space-3 flex flex-wrap items-center justify-between">
        <h1 className="type-title-xl">{t('title')}</h1>
        <NetworkLabel network={CONFIGURED_NETWORK} />
      </div>
      <Session
        key={`${wallet.address ?? 'disconnected'}:${wallet.dRepKeyHash ?? ''}`}
        api={walletApi}
        script={wallet.dRepIdBech32?.startsWith('drep_script1') === true}
        connect={() => openModal(ModalType.LOGIN)}
      />
    </div>
  );
}

function Session({
  api,
  connect,
  script,
}: {
  api?: CardanoApiWallet;
  connect: () => void;
  script: boolean;
}) {
  const t = useTranslations('drepRegistration');
  const format = useFormatter();
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState('checking');
  const [identity, setIdentity] = useState<Identity>();
  const [params, setParams] = useState<Parameters>();
  const [review, setReview] = useState<Review>();
  const [profile, setProfile] = useState<Anchor>();
  const [profileStarted, setProfileStarted] = useState(false);
  const [profileText, setProfileText] = useState<string>();
  const [hash, setHash] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const epoch = useRef(0);
  const [checkedWallet, setCheckedWallet] = useState({ api, script });
  const heading = useRef<HTMLHeadingElement>(null);

  const goto = (next: number) => {
    if (next === 2) setProfileStarted(true);
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  };

  if (checkedWallet.api !== api || checkedWallet.script !== script) {
    setCheckedWallet({ api, script });
    if (!hash) {
      setStep(0);
      setIdentity(undefined);
      setParams(undefined);
      setReview(undefined);
      setProfile(undefined);
      setProfileText(undefined);
      setProfileStarted(false);
      setStatus('checking');
      setBusy(false);
    }
  }

  useEffect(() => {
    if (hash) return;
    lock.current = false;
    let active = true;
    const generation = epoch.current;
    if (api && !script) {
      void (async () => {
        const lib = await loadRegistration();
        try {
          const next = await lib.registrationIdentity(api);
          const chain = await lib.registrationStatus(next.id);
          if (!active) return;
          setIdentity(next);
          let eligibility = 'eligible';
          if (chain.retired) eligibility = 'retired';
          if (chain.registered) eligibility = 'already';
          setStatus(eligibility);
        } catch (error) {
          if (active)
            setStatus(
              error instanceof lib.RegistrationError
                ? error.state
                : 'walletError',
            );
        }
      })().catch(() => {
        if (active) setStatus('walletError');
      });
    }
    return () => {
      active = false;
      epoch.current = generation + 1;
    };
  }, [api, retry, script, hash]);

  const showError = async (error: unknown, fallback: string) => {
    const { RegistrationError } = await loadRegistration();
    return error instanceof RegistrationError ? error.state : fallback;
  };

  const run = async (
    work: (current: () => boolean) => Promise<void>,
    fallback: string,
  ) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    const attempt = epoch.current;
    const current = () => attempt === epoch.current;
    try {
      await work(current);
    } catch (error) {
      const message = await showError(error, fallback).catch(() => fallback);
      if (current()) setStatus(message);
    } finally {
      if (current()) {
        lock.current = false;
        setBusy(false);
      }
    }
  };

  const readDeposit = () =>
    run(async (current) => {
      if (!api) return;
      goto(1);
      setParams(undefined);
      setStatus('reading');
      const lib = await loadRegistration();
      const live = await lib.registrationParameters();
      if (!current()) return;
      setParams(live);
      const { balance } = await lib.registrationInputs(api);
      if (current())
        setStatus(
          balance >= BigInt(live.deposit) + BigInt(live.protocol.min_fee_b)
            ? 'depositReady'
            : 'insufficient',
        );
    }, 'depositError');

  const assertCurrentWallet = async () => {
    const lib = await loadRegistration();
    if (!api || !identity) throw new lib.RegistrationError('walletChanged');
    const now = await lib.registrationIdentity(api);
    if (now.keyHash !== identity.keyHash || now.change !== identity.change)
      throw new lib.RegistrationError('walletChanged');
    if ((await lib.registrationStatus(now.id)).registered)
      throw new lib.RegistrationError('already');
  };

  const prepare = (text?: string) =>
    run(async (current) => {
      if (!api || !identity || hash) return;
      const lib = await loadRegistration();
      goto(3);
      setReview(undefined);
      setProfileText(text);
      setProfile(undefined);
      setStatus('preparing');
      await assertCurrentWallet();
      const live = await lib.registrationParameters().catch(() => {
        throw new lib.RegistrationError('depositError');
      });
      if (!current()) return;
      setParams(live);
      // Price and check the funding before publishing a permanent public file.
      let next = await lib.prepareRegistration(api, identity, live);
      let anchor: Anchor | undefined;
      if (text) {
        if (!current()) return;
        setStatus('publishing');
        try {
          const [{ postPreparedProfileMetadata }, { blake2bHex }] =
            await Promise.all([
              import('@/services/requests/postPreparedProfileMetadata'),
              import('blakejs'),
            ]);
          if (!current()) return;
          const anchorUrl = await postPreparedProfileMetadata(text);
          const url = new URL(anchorUrl);
          if (
            !['https:', 'ipfs:'].includes(url.protocol) ||
            url.username ||
            url.password ||
            new TextEncoder().encode(anchorUrl).length > 128
          )
            throw new Error('Invalid anchor URL');
          anchor = {
            anchorUrl,
            anchorDataHash: blake2bHex(text, undefined, 32),
          };
        } catch {
          if (current()) setStatus('profileFailed');
          return;
        }
        if (!current()) return;
        setProfile(anchor);
        setStatus('preparing');
        next = await lib.prepareRegistration(api, identity, live, anchor);
      }
      if (!current()) return;
      setReview(next);
      setStatus('reviewReady');
    }, 'prepareFailed');

  const sign = () =>
    run(async (current) => {
      if (!api || !identity || !params || !review || hash) return;
      setStatus('preparing');
      const lib = await loadRegistration();
      const [{ assembleSignedTransaction, transactionId }, live] =
        await Promise.all([
          import('@/lib/cardano/transaction'),
          lib.registrationParameters().catch(() => {
            throw new lib.RegistrationError('depositError');
          }),
        ]);
      await assertCurrentWallet();
      if (!current()) return;
      const updated = await lib.prepareRegistration(
        api,
        identity,
        live,
        profile,
      );
      if (!current()) return;
      if (live.deposit !== params.deposit || updated.fee !== review.fee) {
        setParams(live);
        setReview(updated);
        setStatus('parametersChanged');
        return;
      }
      setStatus('waiting');
      let signed: string;
      try {
        const witnesses = await api.signTx(updated.transaction, false);
        signed = assembleSignedTransaction(updated.transaction, witnesses);
      } catch (error) {
        if (current())
          setStatus(
            signingOutcome(error).status === 'declined'
              ? 'declined'
              : 'signFailed',
          );
        return;
      }
      if (!current()) return;
      await assertCurrentWallet();
      if (!current()) return;
      const bodyHash = transactionId(updated.transaction);
      setStatus('sending');
      const outcome = await submitWithOutcome(bodyHash, () =>
        api.submitTx(signed),
      );
      if (!current()) return;
      if (outcome.status === 'submitted') {
        setHash(bodyHash);
        setStatus('submitted');
      } else
        setStatus(outcome.status === 'rejected' ? 'rejected' : 'signFailed');
    }, 'prepareFailed');

  useEffect(() => {
    if (!hash || status !== 'submitted') return;
    let active = true;
    const deadline = Date.now() + 120_000;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      if (Date.now() >= deadline) {
        setStatus('timedOut');
        return;
      }
      timer = setTimeout(() => {
        void checkTxExists(hash)
          .catch(() => false)
          .then((confirmed) => {
            if (!active) return;
            if (confirmed === true) setStatus('registered');
            else check();
          });
      }, 3_000);
    };
    check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [hash, status]);

  let walletState = api ? status : 'disconnected';
  if (script) walletState = 'script';
  const statusKey = step === 0 ? walletState : status;
  const ada = (amount: bigint | string) =>
    `₳ ${format.number(Number(amount) / 1_000_000, { maximumFractionDigits: 6 })}`;
  const canSign =
    review &&
    [
      'reviewReady',
      'parametersChanged',
      'declined',
      'rejected',
      'signFailed',
    ].includes(status);
  const detail = (label: string, value: string) => (
    <div className="gap-space-1 flex min-w-0 flex-col">
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd className="wrap-anywhere">{value}</dd>
    </div>
  );
  return (
    <div className="gap-space-5 grid min-w-0 items-start lg:grid-cols-[16rem_minmax(0,44rem)]">
      <ol
        aria-label={t('steps')}
        className="gap-space-2 flex flex-wrap lg:flex-col"
      >
        {steps.map((key, index) => (
          <li
            key={key}
            aria-current={index === step ? 'step' : undefined}
            className={
              index === step
                ? 'type-label text-text-primary'
                : 'type-body-small text-text-secondary'
            }
          >
            {index + 1}. {t(key)}
          </li>
        ))}
      </ol>
      <section className="bg-surface-raised border-border-subtle rounded-large p-space-5 gap-space-4 md:p-space-6 flex min-w-0 flex-col border">
        <h2 tabIndex={-1} ref={heading} className="type-title-lg">
          {t(steps[step])}
        </h2>
        <p
          role="status"
          className="type-body text-text-secondary"
          hidden={
            step === 2 ||
            ['eligible', 'depositReady', 'reviewReady'].includes(statusKey)
          }
        >
          {t(`state.${statusKey}`)}
        </p>
        {step === 0 && (
          <div className="gap-space-3 flex flex-wrap">
            {walletState === 'disconnected' && (
              <Button onClick={connect}>{t('connect')}</Button>
            )}
            {walletState === 'walletError' && (
              <Button
                onClick={() => {
                  setStatus('checking');
                  setRetry(retry + 1);
                }}
              >
                {t('retry')}
              </Button>
            )}
            {['eligible', 'retired'].includes(walletState) && (
              <Button onClick={readDeposit}>{t('next')}</Button>
            )}
            {walletState === 'already' && identity && (
              <>
                <Button href={account.profile(identity.id)}>
                  {t('update')}
                </Button>
                <Button href={account.votingCenter} variant="secondary">
                  {t('votingCenter')}
                </Button>
              </>
            )}
            {['script', 'unsupported'].includes(walletState) && (
              <Button href={account.votingCenter} variant="secondary">
                {t('team')}
              </Button>
            )}
          </div>
        )}
        {step === 1 && (
          <>
            {params && (
              <p className="type-title-sm">
                {t('depositAmount', { deposit: ada(params.deposit) })}
              </p>
            )}
            <p>{t('responsibilities')}</p>
            <div className="gap-space-3 flex flex-wrap">
              {['depositError', 'insufficient'].includes(status) && (
                <Button onClick={readDeposit} disabled={busy}>
                  {t('retry')}
                </Button>
              )}
              {status === 'depositReady' && (
                <Button onClick={() => goto(2)}>{t('next')}</Button>
              )}
            </div>
          </>
        )}
        {profileStarted && (
          <div hidden={step !== 2}>
            <RegistrationProfile initial={profileText} onContinue={prepare} />
          </div>
        )}
        {step === 3 && identity && (
          <>
            <dl className="gap-space-4 grid sm:grid-cols-2">
              {detail(t('drepId'), identity.id)}
              {params && detail(t('deposit'), ada(params.deposit))}
              {review && detail(t('fee'), ada(review.fee))}
              <div>
                <dt className="type-label text-text-secondary">
                  {t('network')}
                </dt>
                <dd>
                  <NetworkLabel network={CONFIGURED_NETWORK} />
                </dd>
              </div>
              {detail(
                t('metadata'),
                profile?.anchorUrl ??
                  t(profileText ? 'pendingProfile' : 'noProfile'),
              )}
              {hash && detail(t('txHash'), hash)}
            </dl>
            <div className="gap-space-3 flex flex-wrap">
              {canSign && !hash && (
                <Button onClick={sign} disabled={busy}>
                  {t('sign')}
                </Button>
              )}
              {!canSign && !hash && retryable.includes(status) && (
                <Button onClick={() => prepare(profileText)} disabled={busy}>
                  {t('retry')}
                </Button>
              )}
              {status === 'timedOut' && (
                <Button onClick={() => setStatus('submitted')}>
                  {t('checkAgain')}
                </Button>
              )}
              {status === 'already' && (
                <Button href={account.profile(identity.id)}>
                  {t('update')}
                </Button>
              )}
              {status === 'registered' && (
                <>
                  <Button href={account.claim(identity.id)}>
                    {t('claim')}
                  </Button>
                  <Button href={account.votingCenter} variant="secondary">
                    {t('votingCenter')}
                  </Button>
                </>
              )}
            </div>
          </>
        )}
        {step > 0 && !hash && (
          <div>
            <Button
              variant="text"
              disabled={busy}
              onClick={() => {
                if (step === 1) {
                  setStatus('checking');
                  setRetry(retry + 1);
                }
                if (step === 2) setStatus('depositReady');
                goto(step - 1);
              }}
            >
              {t('back')}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
