'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { OfflineSigning } from '@/components/signing/OfflineSigning';
import { Button } from '@/components/ui/Button';
import { SignalAudience } from '@/components/votingCenter/SignalAudience';
import { useAuth } from '@/context/authContext';
import { Link } from '@/navigation';
import type { CardanoApiWallet } from '@/models/wallet';
import { AuthMethod } from '../../../../types/auth';
import {
  endGovernanceSession,
  requestOfflineGovernanceChallenge,
  signInForGovernance,
  verifyGovernanceProof,
  walletSupportsGovernance,
  type WalletGovernanceRole,
  type GovernanceSession,
  type OfflineGovernanceChallenge,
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

type SessionProps = {
  session: GovernanceSession | null;
  onSession: (session: GovernanceSession | null) => void;
};

export function GovernanceSignIn({ session, onSession }: SessionProps) {
  const t = useTranslations('governanceSignIn');
  const {
    isAuthenticated,
    isAuthenticating,
    accountInfo,
    activeProvider,
    walletApi,
    requestSignIn,
  } = useAuth();
  const stakeAddress = isAuthenticated
    ? accountInfo?.stakeKeyBech32
    : undefined;
  const drepId = stakeAddress ? accountInfo?.dRepInfo?.dRepIdBech32 : undefined;

  return (
    <div className="base_container py-space-6 grid gap-4">
      <h1 className="type-title-xl">{t('title')}</h1>
      {session && <SignalAudience session={session} />}
      {!stakeAddress && !session ? (
        <div className="flex flex-col items-start gap-4">
          <p>{t('accountIntro')}</p>
          <Button disabled={isAuthenticating} onClick={() => requestSignIn()}>
            {t('signIn')}
          </Button>
        </div>
      ) : (
        <RoleProof
          key={`${activeProvider}:${stakeAddress}:${drepId}`}
          stakeAddress={stakeAddress}
          drepId={drepId}
          wallet={walletApi}
          offline={activeProvider === AuthMethod.CARDANO_SIGNER}
          session={session}
          onSession={onSession}
        />
      )}
    </div>
  );
}

function RoleProof({
  stakeAddress,
  drepId,
  wallet,
  offline,
  session,
  onSession,
}: SessionProps & {
  stakeAddress?: string;
  drepId?: string | null;
  wallet?: CardanoApiWallet;
  offline: boolean;
}) {
  const t = useTranslations('governanceSignIn');
  const [challenge, setChallenge] = useState<OfflineGovernanceChallenge>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const attempt = useRef<AbortController | null>(null);
  const activeChallenge = useRef<string | null>(null);
  useEffect(
    () => () => {
      activeChallenge.current = null;
      attempt.current?.abort();
    },
    [],
  );

  const run = async (perform: (signal: AbortSignal) => Promise<void>) => {
    if (attempt.current) return;
    const current = new AbortController();
    attempt.current = current;
    setPending(true);
    setError(undefined);
    try {
      await perform(current.signal);
    } catch (failure) {
      if (!current.signal.aborted) setError(errorCode(failure) ?? 'failed');
    } finally {
      attempt.current = null;
      if (!current.signal.aborted) setPending(false);
    }
  };

  const signIn = (role: WalletGovernanceRole) =>
    run(async (signal) => {
      if (!stakeAddress) return;
      if (offline) {
        const credential = role === 'drep' ? drepId : stakeAddress;
        if (!credential) throw new Error('wallet_credential_missing');
        const next = await requestOfflineGovernanceChallenge(role, credential);
        signal.throwIfAborted();
        activeChallenge.current = next.challengeId;
        setChallenge(next);
      } else if (wallet) {
        const next = await signInForGovernance(wallet, role, {
          stakeAddress,
          signal,
        });
        signal.throwIfAborted();
        onSession(next);
      }
    });

  const canSign = Boolean(
    stakeAddress && (offline || (wallet && walletSupportsGovernance(wallet))),
  );
  const roles: WalletGovernanceRole[] = [];
  if (canSign && drepId) roles.push('drep');
  if (canSign && !session) roles.push('delegator');

  return (
    <div className="grid max-w-xl gap-4">
      {session && <p role="status">{t('delegatorSession')}</p>}
      {roles.length > 0 && !challenge && (
        <>
          <p>{t('intro')}</p>
          <div className="flex flex-wrap gap-2">
            {roles.map((role) => (
              <Button
                key={role}
                disabled={pending}
                onClick={() => void signIn(role)}
              >
                {t(role)}
              </Button>
            ))}
          </div>
        </>
      )}
      {challenge && (
        <>
          <OfflineSigning
            challenge={{ ...challenge, stakeAddress: challenge.signingAddress }}
            keyFile={challenge.role === 'drep' ? 'drep.skey' : 'stake.skey'}
            busy={pending}
            intro={t('offlineIntro')}
            onProof={(proof) => {
              if (activeChallenge.current !== challenge.challengeId) return;
              void run(async (signal) => {
                const next = await verifyGovernanceProof(challenge, proof);
                if (signal.aborted) {
                  await endGovernanceSession();
                  return;
                }
                activeChallenge.current = null;
                setChallenge(undefined);
                onSession(next);
              });
            }}
          />
          <div>
            <Button
              variant="text"
              disabled={pending}
              onClick={() => {
                activeChallenge.current = null;
                setChallenge(undefined);
                setError(undefined);
              }}
            >
              {t('backToRoles')}
            </Button>
          </div>
        </>
      )}
      {session && !challenge && (
        <div>
          <Button
            variant="text"
            disabled={pending}
            onClick={() =>
              void run(async (signal) => {
                await endGovernanceSession();
                if (!signal.aborted) onSession(null);
              })
            }
          >
            {t('disconnect')}
          </Button>
        </div>
      )}
      {pending && <p role="status">{t('waiting')}</p>}
      {stakeAddress && !canSign && !session && (
        <p role="alert">{t('cip95_required')}</p>
      )}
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
