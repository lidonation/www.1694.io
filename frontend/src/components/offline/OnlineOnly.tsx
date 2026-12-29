'use client';

import { useId, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button, type ButtonProps } from '@/components/ui/Button';
import { useActionsBlocked, useSavedView } from '@/lib/offline/savedView';

function Reason({ id }: { id?: string }) {
  const t = useTranslations('appNotices');
  return (
    <span id={id} className="type-caption text-text-secondary">
      {t('needsConnection')}
    </span>
  );
}

/**
 * A button that votes, signs or sends. Without a connection, and on a saved
 * view until it has been read again, it is disabled and says why (#897).
 */
export function OnlineButton(props: ButtonProps) {
  const blocked = useActionsBlocked();
  const reason = useId();
  if (!blocked) return <Button {...props} />;
  return (
    <span className="gap-space-1 inline-flex max-w-full flex-col items-start">
      <Button {...props} disabled aria-describedby={reason} />
      <Reason id={reason} />
    </span>
  );
}

/** For a group of controls with one reason, such as the ways to sign in. */
export function OnlineReason() {
  return useActionsBlocked() ? <Reason /> : null;
}

/** A part that is never saved. A saved view says so instead of showing it empty. */
export function OnlinePart({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  if (!useSavedView()) return children;
  return (
    <section data-needs-connection="">
      <h2 className="type-title-md">{title}</h2>
      <Reason />
    </section>
  );
}
