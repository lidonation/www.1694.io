'use client';

import { useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { SigningBadges } from './SignedMessage';
import { challengeFile, offlineCommand, offlineProof } from './walletSignature';
import type { SignedProof, SigningChallenge } from './signing.types';

const MAX_FILE_BYTES = 65536;

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 gap-y-2">
      <span aria-hidden className="type-label text-text-secondary">
        {number}
      </span>
      <h3 className="type-body-strong">{title}</h3>
      <div className="col-start-2 min-w-0">{children}</div>
    </li>
  );
}

/** Sign the same challenge outside the browser and upload the result: no transaction. */
export function OfflineSigning({
  challenge,
  onProof,
  footnote,
  busy = false,
  keyFile,
  intro,
  expiry,
}: {
  challenge: Pick<
    SigningChallenge,
    'challengeId' | 'networkId' | 'dataHex' | 'stakeAddress'
  >;
  onProof: (proof: SignedProof) => void;
  footnote?: React.ReactNode;
  busy?: boolean;
  keyFile?: 'stake.skey' | 'drep.skey' | 'payment.skey';
  intro?: string;
  expiry?: string;
}) {
  const t = useTranslations('signedMessage');
  const input = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  const download = () => {
    const url = URL.createObjectURL(challengeFile(challenge));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'challenge.txt';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };
  const read = async (file: File | undefined) => {
    if (!file) return;
    setInvalid(false);
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('invalid_json');
      onProof(offlineProof(await file.text(), challenge));
    } catch {
      setInvalid(true);
    } finally {
      if (input.current) input.current.value = '';
    }
  };
  return (
    <div className="grid min-w-0 gap-4">
      <SigningBadges networkId={challenge.networkId} />
      <p>{intro ?? t('offlineIntro')}</p>
      <ol className="grid gap-5">
        <Step number={1} title={t('offlineDownloadStep')}>
          <Button variant="secondary" onClick={download}>
            {t('offlineDownload')}
          </Button>
        </Step>
        <Step
          number={2}
          title={t(
            keyFile === 'payment.skey'
              ? 'offlinePaymentSignStep'
              : keyFile === 'drep.skey'
                ? 'offlineDrepSignStep'
                : 'offlineSignStep',
          )}
        >
          <pre
            translate="no"
            tabIndex={0}
            role="region"
            aria-label={t('offlineCommand')}
            className={cx(
              'rounded-medium border-border-subtle bg-surface-sunken type-mono-small min-w-0 overflow-x-auto border p-3',
              focusRing,
            )}
          >
            {offlineCommand(challenge, keyFile)}
          </pre>
        </Step>
        <Step number={3} title={t('offlineUploadStep')}>
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => void read(event.target.files?.[0])}
          />
          <Button
            variant="secondary"
            disabled={busy}
            aria-describedby={invalid ? errorId : undefined}
            onClick={() => input.current?.click()}
          >
            {t('offlineUpload')}
          </Button>
          {invalid ? (
            <p
              id={errorId}
              role="alert"
              className="type-body-small text-status-danger mt-2"
            >
              {t('offlineInvalidFile')}
            </p>
          ) : null}
        </Step>
      </ol>
      <p className="type-caption text-text-secondary">
        {expiry ?? t('expiry')}
      </p>
      {footnote}
    </div>
  );
}
