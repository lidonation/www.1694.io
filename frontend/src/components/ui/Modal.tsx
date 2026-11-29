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
  default: 'w-[calc(100%-24px)] max-w-88',
  wallet: 'w-[calc(100%-32px)] max-w-none md:max-w-120',
  preferences: 'w-[calc(100vw-32px)] max-w-none md:max-w-140',
} satisfies Record<NonNullable<ModalProps['size']>, string>;

export function Modal({
  dismissible = true,
  finalFocus,
  size = 'default',
  focusTitle = false,
  hideCloseButton = false,
  open,
  defaultOpen,
  onOpenChange,
  title,
  trigger,
  children,
  actions,
}: ModalProps) {
  const t = useTranslations('common');
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusTitle || open === false) return;
    const heading = titleRef.current;
    const dialog = heading?.closest('[role="dialog"]');
    if (
      heading &&
      dialog &&
      !dialog.contains(heading.ownerDocument.activeElement)
    ) {
      heading.focus({ preventScroll: true });
    }
  }, [focusTitle, open, title]);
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
          'rounded-large border-border-subtle bg-surface-raised text-text-primary fixed inset-0 m-auto grid h-fit max-h-[calc(100dvh-24px)] grid-rows-[auto_minmax(0,1fr)_auto] border',
          modalWidths[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 ps-6 pe-3 pt-3">
          <DialogTitle
            ref={titleRef}
            tabIndex={focusTitle ? -1 : undefined}
            className="type-title-sm pt-3"
          >
            {title}
          </DialogTitle>
          {!hideCloseButton && (
            <DialogClose render={<IconButton icon="x" label={t('close')} />} />
          )}
        </div>
        <div className="type-body-small overflow-y-auto px-6 pt-3">
          {children}
        </div>
        {actions ? (
          <div
            className={cx(
              'flex gap-3 px-6 pt-8 pb-5',
              size === 'wallet' || size === 'preferences'
                ? 'flex-col items-stretch md:flex-row md:items-center [&>*]:w-full md:[&>*]:w-auto'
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
