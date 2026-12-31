'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import {
  endGovernanceSession,
  readGovernanceIdentity,
  requestOfflineGovernanceChallenge,
  requestRoleChallenge,
  signInForGovernance,
  verifyGovernanceProof,
  type GovernanceRole,
  type GovernanceSession,
  type OfflineGovernanceChallenge,
} from '@/auth/governanceSession';
import { parseRawSignerJSON } from '@/auth/cardanoSigner';
import { authService } from '@/auth/authService';
import { SignerCommand } from '@/components/signing/SignerCommand';
import { SignerJSONInput } from '@/components/signing/SignerJSONInput';
import { OfflineSigning } from '@/components/signing/OfflineSigning';
import {
  accountDestinations as routes,
  headerDestinations,
} from '@/components/layout/header.types';
import { useSetGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import { Alert } from '@/components/ui/Alert';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { focusRing } from '@/components/ui/classes';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { useAuth } from '@/context/authContext';
import { usePathname, useRouter } from '@/navigation';
import { AuthMethod } from '../../../types/auth';
import {
  endRoleSignIn,
  isSurveyRole,
  isWalletRole,
  openWalletMenu,
  startRoleSignIn,
  takeAfterSignIn,
  useRoleMenu,
  type BrowserRoleProof,
} from './roleMenu';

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
  if (typeof error === 'object' && error && 'response' in error)
    return (error.response as { data?: { code?: string } })?.data?.code;
  if (error instanceof Error) return error.message;
}

/** A site sign-in lasting past a day was made with "Keep me signed in". */
const DAY_MS = 24 * 60 * 60 * 1000;
function remembered(expiresAt?: string) {
  return Boolean(expiresAt && Date.parse(expiresAt) - Date.now() > DAY_MS);
}

/**
 * The one place roles are signed in: rendered once beside the wallet sign-in
 * popup, opened from the wallet menu's role picker.
 */
export function RoleSignInHost() {
  const { signingIn, browserProof, claimOptions } = useRoleMenu();
  const { isAuthenticated, activeProvider, accountInfo } = useAuth();
  // A sign-in started from the wallet menu continues to the role picker, or
  // straight to the role that asked for it.
  useEffect(() => {
    if (!isAuthenticated) return;
    const next = takeAfterSignIn();
    if (next === 'roles') openWalletMenu('roles');
    else if (next && next !== 'main') startRoleSignIn(next);
  }, [isAuthenticated]);
  if (!signingIn) return null;
  const accountKey = isAuthenticated
    ? `${activeProvider}:${accountInfo?.stakeKeyBech32}:${accountInfo?.dRepInfo?.dRepIdBech32}`
    : 'signed-out';
  return (
    <RoleSignInModal
      key={`${signingIn}:${accountKey}:${browserProof?.credential ?? ''}`}
      role={signingIn}
      browserProof={browserProof}
      claimOptions={claimOptions}
    />
  );
}

function RoleSignInModal({
  role,
  browserProof,
  claimOptions,
}: {
  role: GovernanceRole;
  browserProof?: BrowserRoleProof;
  claimOptions?: { claimEntry: true; rememberMe: boolean };
}) {
  const t = useTranslations('roleSignIn');
  const errorText = useTranslations('governanceSignIn');
  const signing = useTranslations('votingCenter.roleSigning');
  const offlineText = useTranslations('signedMessage');
  const router = useRouter();
  const pathname = usePathname();
  const setSession = useSetGovernanceSession();
  const {
    isAuthenticated,
    accountInfo,
    activeProvider,
    walletApi,
    serverSession,
    restoreLinkedSession,
  } = useAuth();
  const stakeAddress = isAuthenticated
    ? accountInfo?.stakeKeyBech32
    : undefined;
  const drepId = isAuthenticated
    ? accountInfo?.dRepInfo?.dRepIdBech32
    : undefined;
  const offline =
    !browserProof &&
    (claimOptions?.claimEntry ||
      !isAuthenticated ||
      activeProvider === AuthMethod.CARDANO_SIGNER ||
      (role === 'drep' && (!drepId || !walletApi?.cip95?.getPubDRepKey)));
  const canSignWalletRole =
    offline ||
    Boolean(
      browserProof ||
      (role === 'drep' || role === 'keyholder' ? walletApi : stakeAddress),
    );
  const knownCredential =
    claimOptions?.claimEntry || role === 'keyholder'
      ? undefined
      : role === 'drep'
        ? drepId
        : stakeAddress;
  const enterCredential = offline && !knownCredential;
  const walletRole = isWalletRole(role) ? role : null;

  const [keepSignedIn, setKeepSignedIn] = useState(
    () =>
      claimOptions?.rememberMe ??
      browserProof?.rememberMe ??
      remembered(serverSession?.expiresAt),
  );
  const [credential, setCredential] = useState('');
  const [roleChallenge, setRoleChallenge] =
    useState<Awaited<ReturnType<typeof requestRoleChallenge>>>();
  const [walletChallenge, setWalletChallenge] =
    useState<OfflineGovernanceChallenge>();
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

  const close = () => {
    activeChallenge.current = null;
    attempt.current?.abort();
    endRoleSignIn();
  };
  const done = (session: GovernanceSession) => {
    setSession(session);
    endRoleSignIn();
    if (session.linkedAccount) void restoreLinkedSession();
    if (claimOptions?.claimEntry && session.role === 'drep') {
      router.push(routes.profile(session.credential));
      return;
    }
    if (
      !isSurveyRole(session.role) &&
      (session.role !== 'stakeholder' || session.delegatedTo) &&
      !pathname.startsWith(routes.votingCenter) &&
      !pathname.startsWith(`${headerDestinations.surveys}/`)
    )
      router.push(routes.votingCenter);
  };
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

  const signWithWallet = () =>
    run(async (signal) => {
      if (!walletRole || !canSignWalletRole) throw new Error('account_changed');
      if (offline) {
        const accountCredential = knownCredential || credential.trim();
        if (!accountCredential) throw new Error('wallet_credential_missing');
        const next = await requestOfflineGovernanceChallenge(
          walletRole,
          accountCredential,
        );
        signal.throwIfAborted();
        activeChallenge.current = next.challengeId;
        setWalletChallenge(next);
        return;
      }
      const api = browserProof?.api ?? walletApi;
      if (!api) throw new Error('account_changed');
      const session = await signInForGovernance(
        api,
        walletRole,
        {
          stakeAddress: stakeAddress ?? browserProof?.stakeAddress,
          signal,
          expectedCredential: browserProof?.credential,
        },
        keepSignedIn,
      );
      signal.throwIfAborted();
      if (browserProof) {
        authService.watchBrowserRole(
          api,
          browserProof.stakeAddress ?? session.credential,
          async () => {
            if (
              browserProof.stakeAddress &&
              (await readGovernanceIdentity(api, 'stakeholder')).credential !==
                browserProof.stakeAddress
            )
              return false;
            return (
              (await readGovernanceIdentity(api, walletRole)).credential ===
              session.credential
            );
          },
          () => setSession(null),
        );
      }
      done(session);
    });

  const keepControl = (
    <label className="type-body-small gap-space-3 flex cursor-pointer items-start">
      <Checkbox
        checked={keepSignedIn}
        disabled={pending}
        onCheckedChange={(next) => setKeepSignedIn(next === true)}
        className={`border-border-control data-checked:bg-action-primary data-checked:text-action-on-primary rounded-small mt-0.5 flex size-5 shrink-0 items-center justify-center border ${focusRing}`}
      >
        <CheckboxIndicator>
          <Icon name="check" size={16} />
        </CheckboxIndicator>
      </Checkbox>
      <span>{t('keepSignedIn')}</span>
    </label>
  );

  function body() {
    if (walletRole && !canSignWalletRole)
      return <p role="alert">{errorText('accountIntro')}</p>;
    if (walletRole && walletChallenge)
      return (
        <OfflineSigning
          challenge={{
            ...walletChallenge,
            stakeAddress: walletChallenge.signingAddress,
          }}
          keyFile={
            walletRole === 'drep'
              ? 'drep.skey'
              : walletRole === 'keyholder'
                ? 'payment.skey'
                : 'stake.skey'
          }
          busy={pending}
          intro={errorText('offlineIntro')}
          onProof={(proof) => {
            if (activeChallenge.current !== walletChallenge.challengeId) return;
            void run(async (signal) => {
              const session = await verifyGovernanceProof(
                walletChallenge,
                proof,
                keepSignedIn,
              );
              if (signal.aborted) {
                await endGovernanceSession();
                return;
              }
              activeChallenge.current = null;
              done(session);
            });
          }}
        />
      );
    if (walletRole && !enterCredential)
      return (
        <>
          <p>{t(`intro.${walletRole}`)}</p>
          {keepControl}
        </>
      );
    if (!roleChallenge)
      return (
        <form
          id="role-credential-form"
          className="gap-space-4 flex flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (walletRole) {
              void signWithWallet();
              return;
            }
            void run(async (signal) => {
              const next = await requestRoleChallenge(
                role as 'spo' | 'committee',
                credential.trim(),
              );
              signal.throwIfAborted();
              setRoleChallenge(next);
            });
          }}
        >
          <p>{t(`intro.${role}`)}</p>
          <Field
            label={t(`credential.${role}`)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            maxLength={128}
            value={credential}
            disabled={pending}
            onChange={(event) => setCredential(event.target.value)}
          />
          {keepControl}
        </form>
      );
    return (
      <div className="gap-space-4 grid min-w-0">
        <p>{t('command')}</p>
        <SignerCommand
          command={`cardano-signer sign --json --data-hex ${roleChallenge.dataHex} --secret-key ${role === 'spo' ? 'cold.skey' : 'cc-hot.skey'}`}
        />
        <SignerJSONInput
          busy={pending}
          submitLabel={signing('verify')}
          onSubmit={(json) => {
            const proof = parseRawSignerJSON(json);
            void run(async (signal) => {
              const session = await verifyGovernanceProof(
                roleChallenge,
                { signature: proof.signature, signatureKey: proof.publicKey },
                keepSignedIn,
              );
              if (signal.aborted) {
                await endGovernanceSession();
                return;
              }
              done(session);
            });
          }}
        />
        <p className="type-caption text-text-secondary">
          {offlineText('offlineSaveJSON')}
        </p>
      </div>
    );
  }

  function actions() {
    const back = (onBack: () => void) => (
      <Button variant="secondary" disabled={pending} onClick={onBack}>
        {t('back')}
      </Button>
    );
    if (walletRole && !canSignWalletRole)
      return (
        <Button variant="secondary" onClick={close}>
          {t('cancel')}
        </Button>
      );
    if (walletRole && walletChallenge)
      return back(() => {
        activeChallenge.current = null;
        setWalletChallenge(undefined);
        setError(undefined);
      });
    if (walletRole && !enterCredential)
      return (
        <>
          <Button variant="secondary" disabled={pending} onClick={close}>
            {t('cancel')}
          </Button>
          <Button disabled={pending} onClick={() => void signWithWallet()}>
            {t(offline ? 'signOffline' : 'sign')}
          </Button>
        </>
      );
    if (!roleChallenge)
      return (
        <>
          <Button variant="secondary" disabled={pending} onClick={close}>
            {t('cancel')}
          </Button>
          <OnlineButton
            type="submit"
            form="role-credential-form"
            disabled={pending}
          >
            {t('challenge')}
          </OnlineButton>
        </>
      );
    return (
      <>
        {back(() => {
          setRoleChallenge(undefined);
          setError(undefined);
        })}
      </>
    );
  }

  const known = errors.find((code) => code === error);
  return (
    <Modal
      open
      size="wallet"
      focusTitle
      title={t(`title.${role}`)}
      titleAccessory={<NetworkLabel network={CONFIGURED_NETWORK} />}
      finalFocus={() =>
        document.querySelector<HTMLElement>('[data-wallet-trigger]')
      }
      onOpenChange={(open) => {
        if (!open) close();
      }}
      actions={actions()}
    >
      <div
        className="gap-space-4 flex flex-col"
        data-testid="role-sign-in"
        data-role={role}
      >
        {body()}
        {pending && <p role="status">{errorText('waiting')}</p>}
        {error && (
          <Alert
            kind="danger"
            title={
              role === 'stakeholder' && known === 'not_delegated'
                ? errorText('stakeholder_not_delegated')
                : known
                  ? errorText(known)
                  : signing('refused')
            }
          >
            {known ? null : signing('signatureRefused')}
          </Alert>
        )}
        {role !== 'stakeholder' &&
          error &&
          delegationErrors.includes(error) && (
            <Link href="/dreps" onClick={close}>
              {errorText('findDrep')}
            </Link>
          )}
      </div>
    </Modal>
  );
}
