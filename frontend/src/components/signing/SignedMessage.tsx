'use client';

import { useId, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { cx, focusRing } from '@/components/ui/classes';
import type { SigningChallenge } from './signing.types';

export function SigningBadges({ networkId }: { networkId: number }) {
  const t = useTranslations('signedMessage');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge kind="info">{t('badge')}</Badge>
      <NetworkLabel network={networkId === 1 ? 'mainnet' : 'preview'} />
    </div>
  );
}

export function PreviewPanel({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-2">
      <h3 className="type-caption text-text-secondary">{label}</h3>
      <div className="rounded-medium border-border-subtle bg-surface-sunken min-w-0 border p-4">
        {children}
      </div>
    </section>
  );
}

/** The challenge exactly as the server issued it; never translated or reflowed. */
export function ChallengeMessage({ message }: { message: string }) {
  const t = useTranslations('signedMessage');
  const label = useId();
  return (
    <section className="grid gap-2">
      <h3 id={label} className="type-caption text-text-secondary">
        {t('messageLabel')}
      </h3>
      {/* Focusable so a long message can be scrolled from the keyboard. */}
      <pre
        data-challenge-message
        translate="no"
        tabIndex={0}
        role="region"
        aria-labelledby={label}
        className={cx(
          'rounded-medium border-border-subtle bg-surface-sunken type-mono-small max-h-64 min-w-0 overflow-auto border p-3 break-all whitespace-pre-wrap select-text',
          focusRing,
        )}
      >
        {message}
      </pre>
    </section>
  );
}

export function SignedMessage({
  challenge,
  intro,
  preview,
}: {
  challenge: SigningChallenge;
  intro: ReactNode;
  preview?: ReactNode;
}) {
  const t = useTranslations('signedMessage');
  return (
    <div className="grid min-w-0 gap-4">
      <SigningBadges networkId={challenge.networkId} />
      <p>{intro}</p>
      {preview ? (
        <PreviewPanel label={t('previewLabel')}>{preview}</PreviewPanel>
      ) : null}
      <ChallengeMessage message={challenge.message} />
      <p className="type-caption text-text-secondary">{t('expiry')}</p>
    </div>
  );
}
