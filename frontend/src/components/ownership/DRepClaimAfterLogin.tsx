'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { isAxiosError } from 'axios';
import { sessionGeneration } from '@/auth/sessionState';
import { useAuth } from '@/context/authContext';
import { useModals } from '@/context/globalContext';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { profileLookupId } from '@/lib/profileRoute';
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
  const { claimLogin, isAuthenticated, isAuthenticating, signInRequested } =
    useAuth();
  const { loginModal } = useModals();
  if (!claimLogin || claimLogin !== sessionGeneration() || !isAuthenticated)
    return null;
  return (
    <ClaimSession
      key={claimLogin}
      generation={claimLogin}
      ready={!isAuthenticating && !signInRequested && !loginModal.isOpen}
    />
  );
}

type Step =
  | { kind: 'checking' | 'done' | 'loading' | 'error' | 'conflict' | 'saving' }
  | { kind: 'wallet' | 'offline'; challenge: ClaimChallenge; id: number };

function ClaimSession({
  generation,
  ready,
}: {
  generation: number;
  ready: boolean;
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
  const fail = (error: unknown, id: number) => {
    if (!current(id)) return;
    setStep({
      kind:
        isAxiosError(error) && error.response?.status === 409
          ? 'conflict'
          : 'error',
    });
  };

  async function save(
    challenge: ClaimChallenge,
    key: string,
    signature: string,
    id: number,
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
      fail(error, id);
    } finally {
      saving.current = false;
    }
  }

  async function run() {
    const id = ++attempt.current;
    try {
      const claims = await getSessionClaimedProfiles();
      if (!current(id)) return;
      if (
        claims.some(
          (profile) => profileLookupId(profile.claimedDRepBech32) === drep,
        )
      ) {
        setStep({ kind: 'done' });
        return;
      }
      setStep({ kind: 'loading' });
      const challenge = await getClaimChallenge(drep!);
      if (!current(id)) return;
      if (challenge.drepId !== drep) throw new Error('Wrong DRep challenge');
      const cip95 = walletApi?.cip95;
      if (
        activeProvider === AuthMethod.HOT_WALLET &&
        signingKey &&
        cip95?.signData
      ) {
        setStep({ kind: 'wallet', challenge, id });
        try {
          const signed = await cip95.signData(
            signingKey,
            Buffer.from(challenge.message).toString('hex'),
          );
          if (signed?.key && signed?.signature) {
            await save(challenge, signed.key, signed.signature, id);
            return;
          }
        } catch {
          // Wallets may not support DRep signing even if they expose CIP-95.
        }
      }
      if (current(id)) setStep({ kind: 'offline', challenge, id });
    } catch (error) {
      fail(error, id);
    }
  }

  const begin = useEffectEvent(() => {
    if (started.current) return;
    started.current = true;
    const intent = takeIntent('claim');
    const eligible = accountInfo?.dRepInfo?.isDRep && drep?.startsWith('drep1');
    if (
      !eligible ||
      (intent?.kind === 'claim' &&
        intent.drepId &&
        profileLookupId(intent.drepId) !== drep)
    ) {
      if (intent?.kind === 'claim')
        addErrorAlert(t('matchingWallet'), true, 6000);
      return;
    }
    void run();
  });
  useEffect(() => {
    if (!ready) return;
    // Let the login dialog close before the signing dialog takes focus.
    const frame = requestAnimationFrame(() => begin());
    return () => cancelAnimationFrame(frame);
  }, [ready]);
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
        step.kind === 'error' ? (
          <Button
            onClick={() => {
              setStep({ kind: 'loading' });
              void run();
            }}
          >
            {t('retry')}
          </Button>
        ) : undefined
      }
    >
      {step.kind === 'offline' ? (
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
            )
          }
        />
      ) : step.kind === 'error' || step.kind === 'conflict' ? (
        <p role="alert">
          {t(step.kind === 'conflict' ? 'alreadyClaimed' : 'verifyFailed')}
        </p>
      ) : (
        <p role="status">
          {t(step.kind === 'wallet' ? 'verifyWallet' : 'verifyProgress')}
        </p>
      )}
    </Modal>
  );
}
