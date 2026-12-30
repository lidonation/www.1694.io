'use client';

import { Button as UiButton } from '@ui-sdk/react/button';
import { useTranslations } from 'next-intl';
import { Link as LocaleLink } from '@/navigation';
import { cx, focusRing } from './classes';
import type { ButtonProps, ButtonVariant } from './controls.types';
import { ExternalMark } from './ExternalMark';
import { Icon } from './Icon';

export type { ButtonProps, ButtonVariant } from './controls.types';

const variants: Record<ButtonVariant, string> = {
  primary: cx(
    'bg-action-primary text-action-on-primary',
    'ui-hover:bg-action-primary-hover',
    'aria-busy:bg-action-primary/15 aria-busy:text-action-primary',
  ),
  destructive: cx(
    'bg-status-danger text-status-danger-bg',
    'ui-hover:underline',
    'aria-busy:bg-status-danger-bg aria-busy:text-status-danger',
  ),
  secondary: cx(
    'border border-border-control bg-surface-raised text-action-primary',
    'ui-hover:bg-surface-sunken',
    'not-aria-busy:data-disabled:border-transparent',
  ),
  text: 'bg-transparent text-action-primary ui-hover:bg-surface-sunken',
};

function linkTo(href: string, external?: boolean) {
  if (external)
    return <a href={href} target="_blank" rel="noopener noreferrer" />;
  return <LocaleLink href={href} />;
}

export function Button({
  variant = 'primary',
  pending,
  pendingLabel,
  href,
  external,
  fullWidth,
  disabled,
  children,
  pendingAnnouncement,
  focusableWhenDisabled,
  ...props
}: ButtonProps) {
  const t = useTranslations('common');
  const busy = Boolean(pending);
  const tracksPending = pending !== undefined || pendingLabel !== undefined;

  const render = href ? linkTo(href, external) : undefined;

  return (
    <>
      <UiButton
        {...props}
        render={render}
        disabled={disabled || busy}
        focusableWhenDisabled={busy || focusableWhenDisabled}
        aria-busy={busy || undefined}
        pendingAnnouncement={pendingAnnouncement ?? t('loading')}
        className={cx(
          'type-label rounded-pill px-space-5 py-space-1 inline-flex h-fit min-h-10 max-w-full shrink-0 cursor-pointer items-center justify-center no-underline',
          'not-aria-busy:data-disabled:bg-border-subtle not-aria-busy:data-disabled:text-text-secondary not-aria-busy:data-disabled:cursor-not-allowed',
          'aria-busy:cursor-progress',
          variants[variant],
          fullWidth && 'w-full',
          focusRing,
        )}
      >
        {(state) => {
          const showPending = busy || state.pending;
          return (
            // Asks for one full line, so rows and tables still reserve the whole
            // label, and wraps only when the container has no room for it.
            <span className="gap-space-2 inline-flex w-max max-w-full min-w-0 items-center justify-center text-center">
              {tracksPending ? (
                <span className="grid">
                  <span
                    aria-hidden={showPending || undefined}
                    className={cx(
                      'gap-space-2 col-start-1 row-start-1 inline-flex items-center justify-center',
                      showPending && 'invisible',
                    )}
                  >
                    {children}
                  </span>
                  <span
                    aria-hidden={!showPending || undefined}
                    className={cx(
                      'gap-space-2 col-start-1 row-start-1 inline-flex items-center justify-center',
                      !showPending && 'invisible',
                    )}
                  >
                    <span className="animate-spin motion-reduce:animate-none">
                      <Icon name="loader-circle" size={16} />
                    </span>
                    <span>{pendingLabel ?? children}</span>
                  </span>
                </span>
              ) : (
                children
              )}
              {href && external ? <ExternalMark /> : null}
            </span>
          );
        }}
      </UiButton>
      {/* The UI SDK only announces pending it tracks from a Promise. */}
      {tracksPending ? (
        <span role="status" className="sr-only">
          {busy ? (pendingAnnouncement ?? pendingLabel ?? t('loading')) : null}
        </span>
      ) : null}
    </>
  );
}
