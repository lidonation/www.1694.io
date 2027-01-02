'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { ExternalMark } from '@/components/ui/ExternalMark';
import { Link } from '@/navigation';

/** Everything on the card opens beside the vote, never in place of it. */
export function CastLink({
  href,
  external,
  children,
}: {
  href: string;
  /** Another site, so the address takes no language. */
  external?: boolean;
  children: ReactNode;
}) {
  const To = external ? 'a' : Link;
  return (
    <To
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="cast-link"
    >
      {children}
      <ExternalMark />
    </To>
  );
}

export function CastFact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="cast-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function CastReading() {
  const t = useTranslations('votingCenter.who');
  return (
    <p role="status" className="cast-quiet">
      {t('reading')}
    </p>
  );
}

/** A read that failed: what is missing, and a way to read it again. */
export function CastUnread({
  children,
  query,
}: {
  children: ReactNode;
  query: { isFetching: boolean; refetch: () => unknown };
}) {
  const t = useTranslations('votingCenter.failed');
  return (
    <div className="cast-unread">
      <p role="status">{children}</p>
      <Button
        variant="secondary"
        disabled={query.isFetching}
        focusableWhenDisabled
        onClick={() => void query.refetch()}
      >
        {t('retry')}
      </Button>
    </div>
  );
}
