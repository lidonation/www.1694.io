'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field as UiField, FieldLabel } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { AuthMethod, type CardanoSignerChallenge } from '../../../types/auth';
import {
  parseSignerJSON,
  signerCommand,
  signerErrorCode,
} from '@/auth/cardanoSigner';
import { cardanoSignerChallenge } from '@/services/requests/cardanoSignerChallenge';
import { useWallet } from '@/context/globalContext';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Link } from '../ui/Link';
import { NetworkLabel } from '../ui/NetworkLabel';
import { inputBase } from '../ui/classes';

const errorKeys: Record<string, string> = {
  invalid_json: 'invalidJSON',
  invalid_signature: 'invalidSignature',
  challenge_expired: 'expired',
  wrong_network: 'wrongNetwork',
  invalid_address: 'invalidAddress',
};
export function CardanoSignerSignIn({
  onSignedIn,
  onCancel,
  rememberMe = false,
}: {
  onSignedIn?: (address: string) => void;
  onCancel?: () => void;
  rememberMe?: boolean;
}) {
  const t = useTranslations('cardanoSigner');
  const { connectWallet } = useWallet();
  const [address, setAddress] = useState('');
  const [challenge, setChallenge] = useState<CardanoSignerChallenge>();
  const [command, setCommand] = useState('');
  const [json, setJSON] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const attempt = useRef<AbortController | null>(null);
  const lastFeedback = useRef('');
  const heading = useRef<HTMLHeadingElement>(null);
  const focusNextStep = useRef(false);
  useEffect(() => () => attempt.current?.abort(), []);
  useEffect(() => {
    if (focusNextStep.current) {
      heading.current?.focus();
      focusNextStep.current = false;
    }
  }, [challenge]);
  const restart = () => {
    attempt.current?.abort();
    focusNextStep.current = true;
    setChallenge(undefined);
    setCommand('');
    setJSON('');
    setError('');
    setFeedback('');
    setBusy(false);
  };
  const cancel = () => {
    restart();
    onCancel?.();
  };
  async function getData() {
    if (!address.trim() || busy) return;
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await cardanoSignerChallenge(
        address.trim(),
        controller.signal,
      );
      if (!controller.signal.aborted) {
        if (result.networkId !== CONFIGURED_NETWORK_ID) {
          setError('wrong_network');
          return;
        }
        let nextCommand: string;
        try {
          nextCommand = signerCommand(result);
        } catch {
          setError('invalid_address');
          return;
        }
        focusNextStep.current = true;
        setCommand(nextCommand);
        setChallenge(result);
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(signerErrorCode(e));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  async function copy(value: string, key: string) {
    let message: string;
    try {
      await navigator.clipboard.writeText(value);
      message = t(key);
    } catch {
      message = t('copyFailed');
    }
    if (message === lastFeedback.current) message += '\u00a0';
    lastFeedback.current = message;
    setFeedback(message);
  }
  async function signIn() {
    if (!challenge || busy || !json.trim()) return;
    try {
      parseSignerJSON(json);
    } catch {
      setError('invalid_json');
      return;
    }
    const controller = new AbortController();
    attempt.current = controller;
    setBusy(true);
    setError('');
    try {
      const result = await connectWallet(AuthMethod.CARDANO_SIGNER, {
        challenge,
        signatureJSON: json,
        rememberMe,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (result.success)
        onSignedIn?.(
          result.accountInfo?.stakeKeyBech32 || challenge.stakeAddress,
        );
      else setError(result.errorCode || 'service_unavailable');
    } catch (e) {
      if (!controller.signal.aborted) setError(signerErrorCode(e));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const textareaClass = `${inputBase} h-auto min-h-24 rounded-medium p-3 font-mono text-sm`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge kind="info">{t('badge')}</Badge>
        <NetworkLabel
          network={CONFIGURED_NETWORK_ID === 1 ? 'mainnet' : 'preview'}
        />
      </div>
      <h3 ref={heading} tabIndex={-1} className="type-body-strong outline-none">
        {t(challenge ? 'stepTwo' : 'stepOne')}
      </h3>
      <p role="status" aria-live="polite" className="sr-only">
        {t(challenge ? 'stepTwo' : 'stepOne')}
      </p>
      <p>{t('description')}</p>
      {!challenge ? (
        <>
          <Field
            label={t('address')}
            value={address}
            onValueChange={setAddress}
            disabled={busy}
            maxLength={128}
            autoComplete="off"
            spellCheck={false}
          />
          <Button disabled={!address.trim()} pending={busy} onClick={getData}>
            {t('getData')}
          </Button>
        </>
      ) : (
        <>
          <p className="font-mono text-sm wrap-anywhere">
            {challenge.stakeAddress}
          </p>
          <p className="type-body-small text-text-secondary">{t('expires')}</p>
          <Alert kind="info" title={t('localTitle')}>
            {t('localDescription')}
          </Alert>
          <Link
            href="https://github.com/gitmachtl/cardano-signer#readme"
            external
          >
            {t('documentation')}
          </Link>
          <UiField>
            <FieldLabel>{t('command')}</FieldLabel>
            <Textarea
              className={textareaClass}
              readOnly
              rows={4}
              value={command}
            />
          </UiField>
          <Button
            variant="secondary"
            onClick={() => copy(command, 'commandCopied')}
          >
            {t('copyCommand')}
          </Button>
          <UiField>
            <FieldLabel>{t('dataHex')}</FieldLabel>
            <Textarea
              className={textareaClass}
              readOnly
              rows={2}
              value={challenge.dataHex}
            />
          </UiField>
          <Button
            variant="secondary"
            onClick={() => copy(challenge.dataHex, 'dataCopied')}
          >
            {t('copyData')}
          </Button>
          <p role="status" aria-live="polite" className="type-body-small">
            {feedback}
          </p>
          <UiField>
            <FieldLabel>{t('response')}</FieldLabel>
            <Textarea
              className={textareaClass}
              value={json}
              onValueChange={(value) => {
                setJSON(value);
                setError('');
              }}
              disabled={busy}
              rows={5}
              maxLength={65536}
              autoComplete="off"
              spellCheck={false}
            />
          </UiField>
          <Button disabled={!json.trim()} pending={busy} onClick={signIn}>
            {t('signIn')}
          </Button>
          <Button variant="secondary" onClick={restart}>
            {t('restart')}
          </Button>
        </>
      )}
      {error && (
        <Alert kind="danger" title={t('errorTitle')}>
          {t(errorKeys[error] || 'unavailable')}
        </Alert>
      )}
      <Button variant="text" onClick={cancel}>
        {t('cancel')}
      </Button>
    </div>
  );
}
