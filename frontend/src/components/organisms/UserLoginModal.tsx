'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import type { GovernanceRole } from '@/auth/governanceSession';
import { useWallet } from '@/context/globalContext';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import {
  probeWalletRoles,
  type BrowserRoleProbe,
} from '@/auth/probeWalletRoles';
import { PICKER_ROLES, startRoleSignIn } from '@/components/roles/roleMenu';
import {
  AuthMethod,
  type WalletAuthOutcome,
  type WalletAuthProgress,
} from '../../../types/auth';
import { Modal } from '../ui/Modal';
import { OnlineButton, OnlineReason } from '../offline/OnlineOnly';
import { Button } from '../ui/Button';
import { Tabs } from '../ui/Tabs';
import { Badge } from '../ui/Badge';
import { Alert } from '../ui/Alert';
import { NetworkLabel } from '../ui/NetworkLabel';
import { Icon } from '../ui/Icon';
import { focusRing } from '../ui/classes';
import {
  findGovernanceWallets,
  WalletRow,
  type GovernanceWallet,
} from '../molecules/WalletRow';
import { CardanoSignerSignIn } from './CardanoSignerSignIn';

export interface UserLoginModalProps {
  finalFocus?: () => HTMLElement | null;
  initialNetworkChange?: {
    walletNetwork: number;
    expectedNetwork: number;
    walletId?: string;
  };
  hideCloseButton?: boolean;
  roleFirst?: boolean | GovernanceRole;
  claimEntry?: boolean;
  linkStake?: boolean;
  onClose?: (signedIn?: boolean) => void;
  onSignedIn?: (address: string) => void;
}

type SignInState =
  | 'choose'
  | 'roles'
  | WalletAuthProgress['step']
  | 'declined'
  | 'failed'
  | 'wrong_network';

export function UserLoginModal({
  finalFocus,
  initialNetworkChange,
  hideCloseButton,
  roleFirst = false,
  claimEntry = false,
  linkStake = false,
  onClose,
  onSignedIn,
}: UserLoginModalProps) {
  const t = useTranslations('walletSignIn');
  const claimText = useTranslations('claimEntry');
  const roleTitles = useTranslations('roleSignIn.title');
  const [accountOnlyFile, setAccountOnlyFile] = useState(false);
  const selectedRole = typeof roleFirst === 'string' ? roleFirst : null;
  const roleText = useTranslations('votingCenter.roleAccess');
  const { connectWallet } = useWallet();
  const [state, setState] = useState<SignInState>(
    initialNetworkChange ? 'wrong_network' : 'choose',
  );
  const [wallets, setWallets] = useState<GovernanceWallet[]>([]);
  const [probe, setProbe] = useState<BrowserRoleProbe>();
  const [selected, setSelected] = useState<GovernanceWallet>();
  const [outcome, setOutcome] = useState<WalletAuthOutcome>(
    initialNetworkChange
      ? { kind: 'wrong_network', ...initialNetworkChange }
      : undefined,
  );
  const [address, setAddress] = useState('');
  const [tab, setTab] = useState('browser');
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const attempt = useRef<AbortController | null>(null);
  const retryAccountOnly = useRef(false);
  const busy = ['connecting', 'signing', 'verifying'].includes(state);
  const network = CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'preview';
  const networkName = t(CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'testnet');
  const walletName = selected?.name ?? t('yourWallet');
  // A network-change event can fire even when CIP-30 reports the same id (Preview and Preprod are both 0).
  const networkUnchanged =
    initialNetworkChange?.walletNetwork ===
    initialNetworkChange?.expectedNetwork;

  useEffect(() => {
    const discover = () => {
      const found = findGovernanceWallets();
      setWallets(found);
      const signedInWallet = initialNetworkChange?.walletId;
      if (signedInWallet)
        // Keep the person's own choice when the window regains focus.
        setSelected(
          (current) =>
            current ?? found.find((wallet) => wallet.id === signedInWallet),
        );
    };
    discover();
    window.addEventListener('focus', discover);
    return () => {
      window.removeEventListener('focus', discover);
      attempt.current?.abort();
    };
  }, [initialNetworkChange?.walletId]);

  const close = () => {
    attempt.current?.abort();
    onClose?.();
  };
  function continueWithRole(
    role: GovernanceRole,
    roles: BrowserRoleProbe,
    credential: string,
  ) {
    onClose?.();
    startRoleSignIn(
      role,
      {
        api: roles.api,
        credential,
        stakeAddress: roles.stakeAddress,
        rememberMe: keepSignedIn,
      },
      claimEntry ? { claimEntry, rememberMe: keepSignedIn } : undefined,
    );
  }
  const start = async (wallet: GovernanceWallet, accountOnly = false) => {
    if (attempt.current) return;
    const controller = new AbortController();
    attempt.current = controller;
    retryAccountOnly.current = accountOnly;
    setProbe(undefined);
    setSelected(wallet);
    setOutcome(undefined);
    setState('connecting');
    setAddress('');
    try {
      if (roleFirst && !accountOnly) {
        const result = await probeWalletRoles(wallet.id, controller.signal);
        if (controller.signal.aborted) return;
        if (!result.roles) {
          setOutcome({
            kind: 'wrong_network',
            walletNetwork: result.network,
            expectedNetwork: CONFIGURED_NETWORK_ID,
          });
          setState('wrong_network');
        } else {
          const roles = result.roles;
          const credential =
            selectedRole &&
            selectedRole !== 'spo' &&
            selectedRole !== 'committee'
              ? roles[selectedRole]
              : undefined;
          if (selectedRole && credential) {
            continueWithRole(selectedRole, roles, credential);
          } else {
            setProbe(roles);
            setState('roles');
          }
        }
        return;
      }
      const result = await connectWallet(AuthMethod.HOT_WALLET, {
        walletName: wallet.id,
        rememberMe: keepSignedIn,
        signal: controller.signal,
        onProgress: (progress: WalletAuthProgress) => {
          if (controller.signal.aborted) return;
          setState(progress.step);
          if (progress.stakeAddress) setAddress(progress.stakeAddress);
        },
      });
      if (controller.signal.aborted) return;
      if (result.success) {
        onSignedIn?.(result.accountInfo?.stakeKeyBech32 ?? '');
        onClose?.(true);
      } else {
        setOutcome(result.outcome);
        const recovery: Partial<
          Record<WalletAuthOutcome['kind'], SignInState>
        > = {
          declined: 'declined',
          wrong_network: 'wrong_network',
        };
        setState(recovery[result.outcome?.kind ?? 'failed'] ?? 'failed');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const declined =
          roleFirst &&
          !accountOnly &&
          (error as { code?: number } | null)?.code === -3;
        setOutcome(
          declined
            ? { kind: 'declined', step: 'connecting' }
            : { kind: 'failed' },
        );
        setState(declined ? 'declined' : 'failed');
      }
    } finally {
      if (attempt.current === controller) attempt.current = null;
    }
  };
  const titles: Record<SignInState, string> = {
    choose: t('title'),
    roles: roleText('choose'),
    connecting: t('connectTitle', { wallet: walletName }),
    signing: t('signTitle'),
    verifying: t('verifyingTitle'),
    declined: t('declinedTitle'),
    wrong_network: t(
      initialNetworkChange && networkUnchanged
        ? 'networkChangedTitle'
        : 'wrongNetworkTitle',
    ),
    failed: t('failedTitle'),
  };
  const title = titles[state];
  const declinedConnection =
    outcome?.kind === 'declined' && outcome.step === 'connecting';
  let walletNetworkName = '';
  if (outcome?.kind === 'wrong_network')
    walletNetworkName = t(outcome.walletNetwork === 1 ? 'mainnet' : 'testnet');
  const retry = (
    <OnlineButton
      onClick={() =>
        selected
          ? start(selected, retryAccountOnly.current)
          : setState('choose')
      }
    >
      {t('retry')}
    </OnlineButton>
  );
  const cancel = (
    <Button variant="text" onClick={close}>
      {t('cancel')}
    </Button>
  );
  function renderActions() {
    if (busy)
      return (
        <>
          <Button pending>
            {t(state === 'verifying' ? 'verifying' : 'waiting')}
          </Button>
          {cancel}
        </>
      );
    if (state === 'declined')
      return (
        <>
          {retry}
          <Button
            variant="text"
            onClick={() => {
              setState('choose');
              setOutcome(undefined);
            }}
          >
            {t('chooseAnother')}
          </Button>
        </>
      );
    if (state === 'choose') return undefined;
    if (state === 'roles')
      return (
        <Button
          variant="text"
          onClick={() => {
            setProbe(undefined);
            setState('choose');
          }}
        >
          {t('chooseAnother')}
        </Button>
      );
    return (
      <>
        {retry}
        {cancel}
      </>
    );
  }

  function renderStepDescription() {
    if (state === 'connecting')
      return t('connectingDescription', { wallet: walletName });
    if (state === 'signing')
      return t('signDescription', { wallet: walletName });
    return t('verifyingDescription');
  }
  const rememberMeControl = (
    <label className="type-body-small gap-space-3 flex cursor-pointer items-start">
      <Checkbox
        checked={keepSignedIn}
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
  function renderBody() {
    if (state === 'roles' && claimEntry)
      return (
        <Alert kind="warning" title={claimText('matchingWallet')}>
          {t('offlineRolesHint')}
          {probe?.failed && retry}
        </Alert>
      );
    if (state === 'roles' && probe && selected)
      return (
        <>
          <p>{t('roleChoiceDescription')}</p>
          {probe.failed && (
            <Alert kind="warning" title={t('roleCheckFailed')}>
              <Button variant="text" onClick={() => void start(selected)}>
                {t('retry')}
              </Button>
            </Alert>
          )}
          {PICKER_ROLES.map((role) => {
            const credential =
              role === 'spo' || role === 'committee' ? undefined : probe[role];
            return (
              <Button
                key={role}
                variant="secondary"
                disabled={!credential}
                onClick={() => {
                  if (!credential) return;
                  continueWithRole(role, probe, credential);
                }}
              >
                {roleText(role)}
              </Button>
            );
          })}
          <p className="type-caption text-text-secondary">
            {t('offlineRolesHint')}
          </p>
          <Button
            variant="text"
            disabled={!probe.stakeAddress}
            onClick={() => void start(selected, true)}
          >
            {t('accountOnly')}
          </Button>
        </>
      );
    if (state === 'choose')
      return (
        <Tabs
          label={t('methodLabel')}
          value={tab}
          onValueChange={(next) => {
            setAccountOnlyFile(false);
            setTab(next);
          }}
          tabs={[
            {
              value: 'browser',
              label: t('browserTab'),
              content: wallets.length ? (
                <div className="gap-space-4 flex flex-col">
                  <p>{t('chooseDescription')}</p>
                  <OnlineReason />
                  <div className="gap-space-2 flex flex-col">
                    {wallets.map((wallet) => (
                      <WalletRow
                        key={wallet.id}
                        wallet={wallet}
                        onSelect={start}
                      />
                    ))}
                  </div>
                  {rememberMeControl}
                  <p className="type-caption text-text-secondary">
                    {t('cip95Caption')}
                  </p>
                </div>
              ) : (
                <div className="gap-space-4 flex flex-col">
                  <h3 className="type-body-strong">{t('noWalletTitle')}</h3>
                  <p>{t('noWalletDescription')}</p>
                  <div className="gap-space-3 flex flex-col md:flex-row">
                    <Button onClick={() => window.location.reload()}>
                      {t('reload')}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => setTab('cardano-signer')}
                    >
                      {t('useFile')}
                    </Button>
                  </div>
                </div>
              ),
            },
            {
              value: 'cardano-signer',
              label: t('fileTab'),
              content:
                tab === 'cardano-signer' && selectedRole && !accountOnlyFile ? (
                  <div className="gap-space-4 flex flex-col">
                    <Button
                      onClick={() => {
                        close();
                        startRoleSignIn(
                          selectedRole,
                          undefined,
                          claimEntry
                            ? { claimEntry, rememberMe: keepSignedIn }
                            : undefined,
                        );
                      }}
                    >
                      {roleTitles(selectedRole)}
                    </Button>
                    {!claimEntry && (
                      <Button
                        variant="secondary"
                        onClick={() => setAccountOnlyFile(true)}
                      >
                        {t('accountOnly')}
                      </Button>
                    )}
                    {claimEntry && rememberMeControl}
                  </div>
                ) : tab === 'cardano-signer' ? (
                  <div className="gap-space-4 flex flex-col">
                    <CardanoSignerSignIn
                      rememberMe={keepSignedIn}
                      onSignedIn={(stakeAddress) => {
                        onSignedIn?.(stakeAddress);
                        onClose?.(true);
                      }}
                      onCancel={close}
                    />
                    {rememberMeControl}
                  </div>
                ) : null,
            },
          ]}
        />
      );
    if (busy)
      return (
        <>
          <div className="gap-space-2 flex flex-wrap items-center">
            <Badge kind={state === 'connecting' ? 'neutral' : 'info'}>
              {t(state === 'connecting' ? 'connection' : 'signature')}
            </Badge>
            <NetworkLabel network={network} />
          </div>
          <p>{renderStepDescription()}</p>
          {address && (
            <div>
              <p className="type-caption text-text-secondary">
                {t('signingAs')}
              </p>
              <p className="font-mono wrap-anywhere">{address}</p>
            </div>
          )}
        </>
      );
    if (state === 'declined')
      return (
        <>
          <Alert
            kind="warning"
            title={t(
              declinedConnection ? 'declinedConnection' : 'declinedSignature',
            )}
          >
            {t('nothingChanged')}
          </Alert>
          <p>{t('browsingDescription')}</p>
        </>
      );
    if (state === 'wrong_network')
      return (
        <>
          <Alert
            kind="warning"
            title={t('walletNetwork', {
              wallet: walletName,
              network: walletNetworkName,
            })}
          >
            {t(
              initialNetworkChange && networkUnchanged
                ? 'checkNetwork'
                : 'switchNetwork',
              {
                network: t(CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'preview'),
              },
            )}
          </Alert>
          <div className="gap-space-5 flex">
            <div>
              <p className="type-caption text-text-secondary mb-space-1">
                {t('thisSite')}
              </p>
              <NetworkLabel network={network} />
            </div>
            <div>
              <p className="type-caption text-text-secondary mb-space-1">
                {t('yourWallet')}
              </p>
              <span className="type-caption-strong border-status-warning bg-status-warning-bg text-status-warning px-space-2 py-space-1 rounded-pill inline-flex border">
                {walletNetworkName}
              </span>
            </div>
          </div>
        </>
      );
    return (
      <Alert
        kind="danger"
        title={t(
          outcome?.kind === 'verification_failed'
            ? 'failedSignature'
            : 'connectionFailed',
        )}
      >
        {t(
          outcome?.kind === 'verification_failed'
            ? 'failedDescription'
            : 'connectionFailedDescription',
        )}
      </Alert>
    );
  }

  return (
    <>
      <Modal
        finalFocus={() =>
          finalFocus?.() ??
          document.querySelector<HTMLElement>('[data-wallet-trigger]')
        }
        open
        size="wallet"
        focusTitle
        hideCloseButton={hideCloseButton}
        title={title}
        titleAccessory={
          state === 'choose' ? <NetworkLabel network={network} /> : undefined
        }
        onOpenChange={(open) => {
          if (!open) close();
        }}
        actions={renderActions()}
      >
        <span
          role="status"
          className="sr-only"
          aria-live="polite"
          aria-atomic="true"
        >
          {title}
        </span>
        <div
          className="gap-space-4 flex flex-col"
          data-testid="login-modal"
          data-state={state}
        >
          {linkStake && <p className="mb-space-4">{claimText('linkStake')}</p>}
          {renderBody()}
        </div>
      </Modal>
    </>
  );
}
