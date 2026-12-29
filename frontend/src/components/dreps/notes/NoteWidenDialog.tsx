'use client';
import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
} from '@ui-sdk/react/dialog';
import { Button } from '@/components/ui/Button';

export function NoteWidenDialog({
  open,
  busy,
  title,
  count,
  onKeep,
  onConfirm,
  finalFocus,
}: {
  open: boolean;
  busy: boolean;
  title: string;
  count: number;
  onKeep: () => void;
  onConfirm: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const t = useTranslations('noteComposer');
  const keep = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={open}
      dismissible={!busy}
      onOpenChange={(next) => {
        if (!next && !busy) onKeep();
      }}
    >
      <DialogBackdrop className="bg-overlay-scrim fixed inset-0" />
      <DialogContent
        initialFocus={() => keep.current}
        finalFocus={finalFocus}
        className="rounded-large border-border-subtle bg-surface-raised text-text-primary wide:max-w-130 space-y-space-4 p-space-5 fixed inset-0 m-auto h-fit max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-140 overflow-y-auto overscroll-contain border"
      >
        <DialogTitle className="type-title-md">{t('widenTitle')}</DialogTitle>
        <p className="type-body-strong wrap-anywhere" translate="no">
          {title}
        </p>
        <p className="type-body-small">{t('widenWarning', { count })}</p>
        <p className="type-body-small">{t('widenPeople')}</p>
        <div className="gap-space-3 flex flex-wrap">
          <Button
            ref={keep}
            variant="secondary"
            disabled={busy}
            onClick={onKeep}
          >
            {t('keepDelegators')}
          </Button>
          <Button
            pending={busy}
            pendingLabel={t('saving')}
            disabled={busy}
            onClick={onConfirm}
            data-agent-confirm={t('widenTitle')}
          >
            {t('shareEveryone')}
          </Button>
        </div>
        <p role="status">{busy ? t('savingLine') : null}</p>
      </DialogContent>
    </Dialog>
  );
}
