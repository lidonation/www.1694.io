'use client';

import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/react/dialog';
import { useEffect, useRef } from 'react';
import { cx } from './classes';
import { useTranslations } from 'next-intl';
import { IconButton } from './IconButton';
import type { ModalProps } from './navigation.types';

export type { ModalProps } from './navigation.types';

const modalWidths = {
  ballot:
    'inset-x-0 bottom-0 m-0 w-full max-w-none rounded-t-large lg:inset-y-0 lg:start-auto lg:end-0 lg:h-dvh lg:max-h-none lg:w-120 lg:rounded-none',
  default: 'w-[calc(100%-24px)] max-w-88',
  rationale: 'w-[calc(100%-16px)] max-w-140',
  wallet: 'w-[calc(100%-32px)] max-w-none md:max-w-120',
  preferences: 'w-[calc(100vw-32px)] max-w-none md:max-w-140',
  // A workspace over the page: the whole viewport less a margin that keeps the page in view.
  full: 'w-[calc(100vw-16px)] max-w-none md:w-[calc(100vw-48px)]',
} satisfies Record<NonNullable<ModalProps['size']>, string>;

export function Modal({
  dismissible = true,
  finalFocus,
  size = 'default',
  noteDialog = false,
  focusTitle = false,
  hideCloseButton = false,
  largeTargets = false,
  open,
  defaultOpen,
  onOpenChange,
  title,
  titleAccessory,
  trigger,
  children,
  actions,
}: ModalProps) {
  const t = useTranslations('common');
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusTitle || open === false) return;
    const heading = titleRef.current;
    const dialog = heading?.closest<HTMLElement>('[role="dialog"]');
    if (size === 'rationale' || size === 'ballot' || size === 'full') {
      if (bodyRef.current) bodyRef.current.scrollTop = 0;
      // Short viewports scroll the dialog rather than its body.
      if (dialog) dialog.scrollTop = 0;
    }
    if (
      heading &&
      dialog &&
      (size === 'rationale' ||
        !dialog.contains(heading.ownerDocument.activeElement))
    ) {
      heading.focus({ preventScroll: true });
    }
  }, [focusTitle, open, title, size]);
  return (
    <Dialog
      dismissible={dismissible}
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={(next) => onOpenChange?.(next)}
    >
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogBackdrop className="bg-overlay-scrim fixed inset-0" />
      <DialogContent
        finalFocus={finalFocus}
        initialFocus={focusTitle ? () => titleRef.current : undefined}
        className={cx(
          'border-border-subtle bg-surface-raised text-text-primary fixed grid grid-rows-[auto_minmax(0,1fr)_auto] border',
          // On short viewports, the header and actions must not squeeze the body scrollport.
          '[@media(max-height:30rem)]:block [@media(max-height:30rem)]:scroll-py-2 [@media(max-height:30rem)]:overflow-y-auto [@media(max-height:30rem)]:overscroll-contain',
          size === 'ballot'
            ? 'h-fit max-h-[85dvh]'
            : size === 'full'
              ? 'rounded-large inset-0 m-auto h-[calc(100dvh-16px)] md:h-[calc(100dvh-48px)]'
              : 'rounded-large inset-0 m-auto h-fit max-h-[calc(100dvh-24px)]',
          modalWidths[size],
          largeTargets &&
            '[&_button:not([role=checkbox])]:min-h-11 [&_button:not([role=checkbox])]:min-w-11',
          noteDialog && 'wide:max-w-130',
          size === 'rationale' && '[&_button]:min-h-11 [&_button]:min-w-11',
        )}
      >
        <div className="flex items-start justify-between gap-4 ps-6 pe-3 pt-3">
          {titleAccessory ? (
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle
                ref={titleRef}
                tabIndex={focusTitle ? -1 : undefined}
                className={cx(
                  size === 'rationale' || size === 'full'
                    ? 'type-title-lg outline-none'
                    : 'type-title-sm',
                  'pt-3',
                )}
              >
                {title}
              </DialogTitle>
              <div className="pt-3">{titleAccessory}</div>
            </div>
          ) : (
            <DialogTitle
              ref={titleRef}
              tabIndex={focusTitle ? -1 : undefined}
              className={cx(
                size === 'rationale' || size === 'full'
                  ? 'type-title-lg outline-none'
                  : 'type-title-sm',
                'pt-3',
              )}
            >
              {title}
            </DialogTitle>
          )}
          {!hideCloseButton && (
            <DialogClose render={<IconButton icon="x" label={t('close')} />} />
          )}
        </div>
        <div
          ref={bodyRef}
          tabIndex={size === 'rationale' || size === 'full' ? 0 : undefined}
          className={cx(
            'min-w-0 overflow-y-auto overscroll-contain px-6 pt-3 [@media(max-height:30rem)]:overflow-visible',
            size === 'full' ? 'md:px-8' : 'type-body-small',
            (size === 'rationale' || size === 'full') &&
              'ui-focus:outline-2 ui-focus:outline-offset-[-2px] ui-focus:outline-focus-ring',
          )}
        >
          {children}
        </div>
        {actions ? (
          <div
            className={cx(
              'flex gap-3 px-6 pt-8 pb-5',
              size === 'wallet' ||
                size === 'preferences' ||
                size === 'rationale'
                ? 'flex-col items-stretch md:flex-row md:items-center [&>:not(.sr-only)]:w-full md:[&>:not(.sr-only)]:w-auto'
                : 'flex-wrap items-center',
            )}
          >
            {actions}
          </div>
        ) : (
          <div className="pb-6" />
        )}
      </DialogContent>
    </Dialog>
  );
}
