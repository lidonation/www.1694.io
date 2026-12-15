'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { SignerCommand } from './SignerCommand';
import { SignerJSONInput } from './SignerJSONInput';
import { SigningBadges } from './SignedMessage';
import { challengeFile, offlineCommand, offlineProof } from './walletSignature';
import type { SignedProof, SigningChallenge } from './signing.types';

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
  return (
    <div className="grid min-w-0 gap-4">
      <SigningBadges networkId={challenge.networkId} />
      <p>{intro ?? t('offlineIntro')}</p>
      <ol className="grid gap-5">
        <Step
          number={1}
          title={t(
            keyFile === 'payment.skey'
              ? 'offlinePaymentSignStep'
              : keyFile === 'drep.skey'
                ? 'offlineDrepSignStep'
                : 'offlineSignStep',
          )}
        >
          <SignerCommand command={offlineCommand(challenge, keyFile)} />
        </Step>
        <Step number={2} title={t('offlineProofStep')}>
          <SignerJSONInput
            busy={busy}
            onSubmit={(json) => onProof(offlineProof(json, challenge))}
          />
        </Step>
      </ol>
      <div className="grid justify-items-start gap-2">
        <p className="type-caption text-text-secondary">
          {t('offlineTransfer')}
        </p>
        <Button variant="secondary" onClick={download}>
          {t('offlineDownload')}
        </Button>
      </div>
      <p className="type-caption text-text-secondary">
        {expiry ?? t('expiry')}
      </p>
      {footnote}
    </div>
  );
}
