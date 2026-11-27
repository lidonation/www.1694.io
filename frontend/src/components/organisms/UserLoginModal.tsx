'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Checkbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import { useWallet } from '@/context/globalContext';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import {
  AuthMethod,
  type WalletAuthOutcome,
  type WalletAuthProgress,
} from '../../../types/auth';
import { Modal } from '../ui/Modal';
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
import { LoginFileFlowModal } from './LoginFileFlowModal';

export interface UserLoginModalProps {
  hideCloseButton?: boolean;
  onClose?: () => void;
  onSignedIn?: (address: string) => void;
}

type SignInState =
  | 'choose'
  | WalletAuthProgress['step']
  | 'declined'
  | 'failed'
  | 'wrong_network';

export function UserLoginModal({
  hideCloseButton,
  onClose,
  onSignedIn,
}: UserLoginModalProps) {
  const t = useTranslations('walletSignIn');
  const { connectWallet } = useWallet();
  const [state, setState] = useState<SignInState>('choose');
  const [wallets, setWallets] = useState<GovernanceWallet[]>([]);
  const [selected, setSelected] = useState<GovernanceWallet>();
  const [outcome, setOutcome] = useState<WalletAuthOutcome>();
  const [address, setAddress] = useState('');
  const [tab, setTab] = useState('browser');
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [file, setFile] = useState<File>();
  const [fileBusy, setFileBusy] = useState(false);
  const [fileError, setFileError] = useState(false);
  const [createFile, setCreateFile] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const attempt = useRef<AbortController | null>(null);
  const busy = ['connecting', 'signing', 'verifying'].includes(state);
  const network = CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'preview';
  const networkName = t(CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'testnet');
  const walletName = selected?.name ?? '';

  useEffect(() => {
    const discover = () => setWallets(findGovernanceWallets());
    discover();
    window.addEventListener('focus', discover);
    return () => {
      window.removeEventListener('focus', discover);
      attempt.current?.abort();
    };
  }, []);

  const close = () => {
    attempt.current?.abort();
    onClose?.();
  };
  const start = async (wallet: GovernanceWallet) => {
    if (attempt.current && !attempt.current.signal.aborted && busy) return;
    const controller = new AbortController();
    attempt.current = controller;
    setSelected(wallet);
    setOutcome(undefined);
    setState('connecting');
    setAddress('');
    try {
      const result = await connectWallet(AuthMethod.HOT_WALLET, {
        walletName: wallet.id,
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
        onClose?.();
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
    } catch {
      if (!controller.signal.aborted) {
        setOutcome({ kind: 'failed' });
        setState('failed');
      }
    }
  };
  const loginFile = async () => {
    if (!file || fileBusy) return;
    const controller = new AbortController();
    attempt.current = controller;
    setFileBusy(true);
    setFileError(false);
    try {
      const result = await connectWallet(AuthMethod.LOGIN_FILE, {
        file,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (result.success) {
        onSignedIn?.(result.accountInfo?.stakeKeyBech32 ?? '');
        onClose?.();
      } else setFileError(true);
    } catch {
      if (!controller.signal.aborted) setFileError(true);
    } finally {
      if (!controller.signal.aborted) setFileBusy(false);
    }
  };

  const titles: Record<SignInState, string> = {
    choose: t('title'),
    connecting: t('connectTitle', { wallet: walletName }),
    signing: t('signTitle'),
    verifying: t('verifyingTitle'),
    declined: t('declinedTitle'),
    wrong_network: t('wrongNetworkTitle'),
    failed: t('failedTitle'),
  };
  const title = titles[state];
  const declinedConnection =
    outcome?.kind === 'declined' && outcome.step === 'connecting';
  let walletNetworkName = '';
  if (outcome?.kind === 'wrong_network')
    walletNetworkName = t(outcome.walletNetwork === 1 ? 'mainnet' : 'testnet');
  const retry = (
    <Button onClick={() => selected && start(selected)}>{t('retry')}</Button>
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
  function renderBody() {
    if (state === 'choose')
      return (
        <Tabs
          label={t('methodLabel')}
          value={tab}
          onValueChange={setTab}
          tabs={[
            {
              value: 'browser',
              label: t('browserTab'),
              content: wallets.length ? (
                <div className="flex flex-col gap-4">
                  <p>{t('chooseDescription')}</p>
                  <div className="flex flex-col gap-2">
                    {wallets.map((wallet) => (
                      <WalletRow
                        key={wallet.id}
                        wallet={wallet}
                        onSelect={start}
                      />
                    ))}
                  </div>
                  <div>
                    <p className="type-caption text-text-secondary mb-1">
                      {t('thisSiteShows')}
                    </p>
                    <NetworkLabel network={network} />
                  </div>
                  <label className="type-body-small flex cursor-pointer items-start gap-3">
                    <Checkbox
                      checked={keepSignedIn}
                      onCheckedChange={(next) => setKeepSignedIn(next === true)}
                      className={`border-border-control data-checked:bg-action-primary data-checked:text-action-on-primary mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border ${focusRing}`}
                    >
                      <CheckboxIndicator>
                        <Icon name="check" size={16} />
                      </CheckboxIndicator>
                    </Checkbox>
                    <span>{t('keepSignedIn')}</span>
                  </label>
                  <p className="type-caption text-text-secondary">
                    {t('cip95Caption')}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  <h3 className="type-body-strong">{t('noWalletTitle')}</h3>
                  <p>{t('noWalletDescription')}</p>
                  <div className="flex flex-col gap-3 md:flex-row">
                    <Button onClick={() => window.location.reload()}>
                      {t('reload')}
                    </Button>
                    <Button variant="secondary" onClick={() => setTab('file')}>
                      {t('useFile')}
                    </Button>
                  </div>
                </div>
              ),
            },
            {
              value: 'file',
              label: t('fileTab'),
              disabled: fileBusy,
              content: (
                <div className="flex flex-col gap-4">
                  <p>{t('fileDescription')}</p>
                  <input
                    ref={fileInput}
                    type="file"
                    accept=".signed"
                    hidden
                    onChange={(event) => {
                      setFile(event.target.files?.[0]);
                      setFileError(false);
                    }}
                  />
                  <Button
                    variant="secondary"
                    disabled={fileBusy}
                    onClick={() => fileInput.current?.click()}
                  >
                    {t('chooseFile')}
                  </Button>
                  {file && <p className="wrap-anywhere">{file.name}</p>}
                  <Button
                    disabled={!file}
                    pending={fileBusy}
                    onClick={loginFile}
                  >
                    {t('signInWithFile')}
                  </Button>
                  {fileError && (
                    <Alert kind="danger" title={t('failedTitle')}>
                      {t('fileFailed')}
                    </Alert>
                  )}
                  <p>{t('generateDescription')}</p>
                  <Button
                    variant="secondary"
                    disabled={fileBusy}
                    onClick={() => setCreateFile(true)}
                  >
                    {t('generateFile')}
                  </Button>
                </div>
              ),
            },
          ]}
        />
      );
    if (busy)
      return (
        <>
          <div className="flex flex-wrap items-center gap-2">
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
            {t('switchNetwork', { network: networkName })}
          </Alert>
          <div className="flex gap-6">
            <div>
              <p className="type-caption text-text-secondary mb-1">
                {t('thisSite')}
              </p>
              <NetworkLabel network={network} />
            </div>
            <div>
              <p className="type-caption text-text-secondary mb-1">
                {t('yourWallet')}
              </p>
              <span className="type-caption-strong border-status-warning bg-status-warning-bg text-status-warning inline-flex rounded-full border px-2 py-0.5">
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
        open={!createFile}
        size="wallet"
        focusTitle
        hideCloseButton={hideCloseButton}
        title={title}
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
          className="flex flex-col gap-4"
          data-testid="login-modal"
          data-state={state}
        >
          {renderBody()}
        </div>
      </Modal>
      {createFile && (
        <LoginFileFlowModal onClose={() => setCreateFile(false)} />
      )}
    </>
  );
}
