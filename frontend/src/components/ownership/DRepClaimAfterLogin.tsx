'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { isAxiosError } from 'axios';
import { sessionGeneration, type SignInIntent } from '@/auth/sessionState';
import { walletMessageSigner } from '@/auth/walletMessageSigner';
import { useAuth } from '@/context/authContext';
import { useModals } from '@/context/globalContext';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { profileLookupId } from '@/lib/profileRoute';
import { getDRepRegStatus } from '@/services/requests/getDRepRegStatus';
import { getSessionClaimedProfiles } from '@/services/requests/getSessionClaimedProfiles';
import {
  getClaimChallenge,
  type ClaimChallenge,
} from '@/services/requests/claimProof';
import { postNewDRep } from '@/services/requests/postAddDRep';
import { OfflineSigning } from '@/components/signing/OfflineSigning';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { AuthMethod } from '../../../types/auth';

export function DRepClaimAfterLogin() {
  const {
    claimLogin,
    isAuthenticated,
    isAuthenticating,
    signInRequested,
    pendingIntent,
  } = useAuth();
  const { loginModal } = useModals();
  const generation = sessionGeneration();
  if (!isAuthenticated) return null;
  return (
    <ClaimSession
      key={generation}
      generation={generation}
      autoClaim={claimLogin === generation}
      intent={pendingIntent}
      ready={!isAuthenticating && !signInRequested && !loginModal.isOpen}
    />
  );
}

type Target = { drepId: string; walletMatches: boolean };

type Step =
  | {
      kind:
        'checking' | 'done' | 'loading' | 'conflict' | 'saving' | 'ineligible';
    }
  | { kind: 'confirm' | 'error'; target: Target }
  | {
      kind: 'wallet' | 'offline';
      challenge: ClaimChallenge;
      id: number;
      target: Target;
    };

function ClaimSession({
  generation,
  ready,
  autoClaim,
  intent,
}: {
  generation: number;
  ready: boolean;
  autoClaim: boolean;
  intent: SignInIntent | null;
}) {
  const { accountInfo, activeProvider, walletApi, takeIntent } = useAuth();
  const t = useTranslations('claimEntry');
  const signingText = useTranslations('entityWalletSigning');
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();
  const client = useQueryClient();
  const [step, setStep] = useState<Step>({ kind: 'checking' });
  const attempt = useRef(0);
  const started = useRef(false);
  const saving = useRef(false);
  const drep = profileLookupId(accountInfo?.dRepInfo?.dRepIdBech32 || '');
  const signingKey = accountInfo?.dRepInfo?.dRepId;
  const current = (id: number) =>
    generation === sessionGeneration() && attempt.current === id;
  const fail = (error: unknown, id: number, target: Target) => {
    if (!current(id)) return;
    setStep(
      isAxiosError(error) && error.response?.status === 409
        ? { kind: 'conflict' }
        : { kind: 'error', target },
    );
  };

  async function save(
    challenge: ClaimChallenge,
    key: string,
    signature: string,
    id: number,
    target: Target,
  ) {
    if (!current(id) || saving.current) return;
    saving.current = true;
    setStep({ kind: 'saving' });
    try {
      await postNewDRep({
        drep_bech32: challenge.drepId,
        claimProof: {
          challengeId: challenge.challengeId,
          kind: 'message',
          key,
          signature,
        },
      });
      if (!current(id)) return;
      void client.invalidateQueries({
        queryKey: [QUERY_KEYS.getVoterClaimedProfilesKey],
      });
      setStep({ kind: 'done' });
      addSuccessAlert(t('claimed'), true, 6000);
    } catch (error) {
      fail(error, id, target);
    } finally {
      saving.current = false;
    }
  }

  async function run(target: Target) {
    const id = ++attempt.current;
    setStep({ kind: 'loading' });
    try {
      const claims = await getSessionClaimedProfiles();
      if (!current(id)) return;
      if (
        claims.some(
          (profile) =>
            profileLookupId(profile.claimedDRepBech32) === target.drepId,
        )
      ) {
        setStep({ kind: 'done' });
        return;
      }
      if (!target.walletMatches) {
        const registration = await getDRepRegStatus(target.drepId);
        if (!current(id)) return;
        if (typeof registration?.registered !== 'boolean')
          throw new Error('DRep status unavailable');
        if (!registration.registered || registration.retired === true) {
          setStep({ kind: 'ineligible' });
          return;
        }
      }
      const challenge = await getClaimChallenge(target.drepId);
      if (!current(id)) return;
      if (challenge.drepId !== target.drepId)
        throw new Error('Wrong DRep challenge');
      const sign = walletMessageSigner(walletApi, 'require-cip95');
      if (
        target.walletMatches &&
        activeProvider === AuthMethod.HOT_WALLET &&
        signingKey &&
        sign
      ) {
        setStep({ kind: 'wallet', challenge, id, target });
        try {
          const signed = await sign(
            signingKey,
            Buffer.from(challenge.message).toString('hex'),
          );
          if (signed?.key && signed?.signature) {
            await save(challenge, signed.key, signed.signature, id, target);
            return;
          }
        } catch {
          // Wallets may not support DRep signing even if they expose CIP-95.
        }
      }
      if (current(id)) setStep({ kind: 'offline', challenge, id, target });
    } catch (error) {
      fail(error, id, target);
    }
  }

  const begin = useEffectEvent(() => {
    if (saving.current) return;
    const claimIntent = takeIntent('claim');
    if (!claimIntent && (!autoClaim || started.current)) return;
    started.current = true;
    const selected = claimIntent?.kind === 'claim' ? claimIntent.drepId : '';
    const targetId = selected ? profileLookupId(selected) : drep;
    const walletMatches = Boolean(
      accountInfo?.dRepInfo?.isDRep && drep === targetId,
    );
    if (
      !targetId?.startsWith('drep1') ||
      (!walletMatches && (!selected || !accountInfo?.stakeKeyBech32))
    ) {
      if (claimIntent) addErrorAlert(t('matchingWallet'), true, 6000);
      return;
    }
    const target = { drepId: targetId, walletMatches };
    if (walletMatches) void run(target);
    else {
      attempt.current++;
      setStep({ kind: 'confirm', target });
    }
  });
  useEffect(() => {
    if (!ready) return;
    // Let the login dialog close before the signing dialog takes focus.
    const frame = requestAnimationFrame(() => begin());
    return () => cancelAnimationFrame(frame);
  }, [autoClaim, intent, ready]);
  useEffect(
    () => () => {
      attempt.current++;
    },
    [],
  );

  if (step.kind === 'checking' || step.kind === 'done') return null;
  return (
    <Modal
      open
      focusTitle
      size="wallet"
      title={t('verifyTitle')}
      dismissible={step.kind !== 'saving'}
      hideCloseButton={step.kind === 'saving'}
      onOpenChange={(open) => {
        if (!open && !saving.current) {
          attempt.current++;
          setStep({ kind: 'done' });
        }
      }}
      actions={
        step.kind === 'error' || step.kind === 'confirm' ? (
          <Button onClick={() => void run(step.target)}>
            {t(step.kind === 'confirm' ? 'signOffline' : 'retry')}
          </Button>
        ) : undefined
      }
    >
      {step.kind === 'confirm' ? (
        <p className="wrap-anywhere">
          {t('confirmOffline', { drep: step.target.drepId })}
        </p>
      ) : step.kind === 'offline' ? (
        <OfflineSigning
          key={step.challenge.challengeId}
          intro={t('offlineIntro')}
          expiry={signingText('expiry', { minutes: 5 })}
          keyFile="drep.skey"
          challenge={{
            challengeId: step.challenge.challengeId,
            stakeAddress: step.challenge.drepId,
            networkId: CONFIGURED_NETWORK_ID,
            dataHex: Buffer.from(step.challenge.message).toString('hex'),
          }}
          onProof={(proof) =>
            void save(
              step.challenge,
              proof.signatureKey,
              proof.signature,
              step.id,
              step.target,
            )
          }
        />
      ) : step.kind === 'conflict' ? (
        <p role="alert">{t('alreadyClaimed')}</p>
      ) : step.kind === 'ineligible' ? (
        <p role="alert">{t('notRegisteredBody')}</p>
      ) : step.kind === 'error' ? (
        <p role="alert">{t('verifyFailed')}</p>
      ) : (
        <p role="status">
          {t(step.kind === 'wallet' ? 'verifyWallet' : 'verifyProgress')}
        </p>
      )}
    </Modal>
  );
}
