'use client';

import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/react/dialog';
import { useTranslations } from 'next-intl';
import { IconButton } from './IconButton';
import type { ModalProps } from './navigation.types';

export type { ModalProps } from './navigation.types';

export function Modal({
  open,
  defaultOpen,
  onOpenChange,
  title,
  trigger,
  children,
  actions,
}: ModalProps) {
  const t = useTranslations('common');
  return (
    <Dialog
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={(next) => onOpenChange?.(next)}
    >
      {trigger ? <DialogTrigger render={trigger} /> : null}
      <DialogBackdrop className="bg-overlay-scrim fixed inset-0" />
      <DialogContent className="rounded-large border-border-subtle bg-surface-raised text-text-primary fixed inset-0 m-auto grid h-fit max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-88 grid-rows-[auto_minmax(0,1fr)_auto] border">
        <div className="flex items-start justify-between gap-4 ps-6 pe-3 pt-3">
          <DialogTitle className="type-title-sm pt-3">{title}</DialogTitle>
          <DialogClose render={<IconButton icon="x" label={t('close')} />} />
        </div>
        <div className="type-body-small overflow-y-auto px-6 pt-3">
          {children}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-3 px-6 pt-8 pb-5">
            {actions}
          </div>
        ) : (
          <div className="pb-6" />
        )}
      </DialogContent>
    </Dialog>
  );
}
