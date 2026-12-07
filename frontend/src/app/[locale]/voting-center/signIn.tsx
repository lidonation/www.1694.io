'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Link } from '@/navigation';
import type { CardanoApiWallet } from '@/models/wallet';
import {
  endGovernanceSession,
  getGovernanceSession,
  readGovernanceIdentity,
  signInForGovernance,
  walletSupportsGovernance,
  type GovernanceRole,
  type GovernanceSession,
} from '@/auth/governanceSession';

const delegationErrors = [
  'not_delegated',
  'always_abstain',
  'always_no_confidence',
  'drep_retired',
  'drep_not_registered',
];
const errors = [
  ...delegationErrors,
  'wrong_network',
  'account_changed',
  'wallet_credential_missing',
  'chain_unavailable',
  'cip95_required',
  'challenge_expired',
] as const;
function errorCode(error: unknown) {
  if (typeof error === 'object' && error && 'response' in error) {
    return (error.response as { data?: { code?: string } })?.data?.code;
  }
  if (error instanceof Error) return error.message;
}

const emptyWallets: typeof window.cardano = {};
const readWallets = () => window.cardano ?? emptyWallets;
const serverWallets = () => emptyWallets;
function subscribeWallets(listener: () => void) {
  window.addEventListener('focus', listener);
  window.addEventListener('load', listener);
  return () => {
    window.removeEventListener('focus', listener);
    window.removeEventListener('load', listener);
  };
}

export function GovernanceSignIn({
  onSession,
}: {
  onSession?: (session: GovernanceSession | undefined) => void;
}) {
  const t = useTranslations('governanceSignIn');
  const extensions = useSyncExternalStore(
    subscribeWallets,
    readWallets,
    serverWallets,
  );
  const wallets = Object.entries(extensions).flatMap(([id, extension]) =>
    typeof extension.enable === 'function' && extension.name
      ? [{ id, name: extension.name }]
      : [],
  );
  const [walletId, setWalletId] = useState('');
  const [wallet, setWallet] = useState<CardanoApiWallet>();
  const [canDrep, setCanDrep] = useState(false);
  const [session, setSession] = useState<GovernanceSession>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const acceptWallet = async () => {
    setPending(true);
    setError(undefined);
    try {
      const extension = window.cardano?.[walletId];
      if (!extension) throw new Error('wallet_credential_missing');
      const supportsCip95 = extension.supportedExtensions?.some(
        ({ cip }) => cip === 95,
      );
      const nextWallet = await extension.enable(
        supportsCip95 ? { extensions: [{ cip: 95 }] } : undefined,
      );
      setWallet(nextWallet);
      if (!walletSupportsGovernance(nextWallet))
        throw new Error('cip95_required');
      setCanDrep(
        await readGovernanceIdentity(nextWallet, 'drep').then(
          () => true,
          () => false,
        ),
      );
      const existing = await getGovernanceSession().catch(() => undefined);
      if (existing) {
        const identity = await readGovernanceIdentity(
          nextWallet,
          existing.role,
        ).catch(() => undefined);
        if (identity?.credential === existing.credential) setSession(existing);
        else await endGovernanceSession();
      }
    } catch (failure) {
      setError(errorCode(failure) ?? 'failed');
    } finally {
      setPending(false);
    }
  };

  useEffect(() => {
    if (!wallet || !session) return;
    let closed = false;
    const invalidate = async () => {
      if (closed) return;
      setSession(undefined);
      setWallet(undefined);
      setError('account_changed');
      await endGovernanceSession().catch(() => undefined);
    };
    const check = () => {
      void readGovernanceIdentity(wallet, session.role).then((identity) => {
        if (identity.credential !== session.credential) void invalidate();
      }, invalidate);
    };
    window.addEventListener('focus', check);
    const events = wallet.experimental;
    const cleanups = (['accountChange', 'networkChange'] as const).map(
      (event) => {
        try {
          const dispose = events?.on?.(event, check);
          return typeof dispose === 'function'
            ? dispose
            : () => events?.off?.(event, check);
        } catch {
          return undefined;
        }
      },
    );
    return () => {
      closed = true;
      window.removeEventListener('focus', check);
      for (const cleanup of cleanups) cleanup?.();
    };
  }, [wallet, session]);

  const signIn = async (role: GovernanceRole) => {
    if (!wallet) return;
    setPending(true);
    setError(undefined);
    try {
      const next = await signInForGovernance(wallet, role);
      setSession(next);
      onSession?.(next);
    } catch (failure) {
      setError(errorCode(failure) ?? 'failed');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-8">
      <h1 className="text-3xl font-semibold">{t('title')}</h1>
      <p>{t('intro')}</p>
      {!wallet && (
        <>
          <label htmlFor="governance-wallet">{t('wallet')}</label>
          <select
            className="rounded border p-2"
            id="governance-wallet"
            value={walletId}
            onChange={(event) => setWalletId(event.target.value)}
            disabled={pending}
          >
            <option value="">{t('chooseWallet')}</option>
            {wallets.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <Button disabled={!walletId || pending} onClick={acceptWallet}>
            {t('connect')}
          </Button>
        </>
      )}
      {wallet && walletSupportsGovernance(wallet) && (
        <div className="flex flex-wrap gap-2">
          {canDrep && (
            <Button disabled={pending} onClick={() => signIn('drep')}>
              {t('drep')}
            </Button>
          )}
          <Button disabled={pending} onClick={() => signIn('delegator')}>
            {t('delegator')}
          </Button>
        </div>
      )}
      {wallet && (
        <Button
          disabled={pending}
          variant="text"
          onClick={async () => {
            setPending(true);
            try {
              await endGovernanceSession();
              setSession(undefined);
              setWallet(undefined);
              setError(undefined);
              onSession?.(undefined);
            } catch {
              setError('failed');
            } finally {
              setPending(false);
            }
          }}
        >
          {t('disconnect')}
        </Button>
      )}
      <p role="status">
        {pending
          ? t('waiting')
          : session
            ? t(session.role === 'drep' ? 'drepSession' : 'delegatorSession')
            : ''}
      </p>
      {error && (
        <p role="alert">
          {t(errors.find((code) => code === error) ?? 'failed')}
        </p>
      )}
      {error && delegationErrors.includes(error) && (
        <Link href="/dreps">{t('findDrep')}</Link>
      )}
    </div>
  );
}
