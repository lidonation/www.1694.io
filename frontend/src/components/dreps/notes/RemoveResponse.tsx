'use client';
import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
  DialogClose,
} from '@ui-sdk/react/dialog';
import { Button } from '@/components/ui/Button';
import { userMarkdownPlainText } from '@/lib/userMarkdown';
import { removeNoteResponse } from '@/services/requests/noteInteractions';
import type { NoteResponse } from '@/services/requests/noteInteractions.contract';
export function RemoveResponse({
  response,
  onRemoved,
  fallbackFocus,
}: {
  response: NoteResponse;
  onRemoved: () => void;
  fallbackFocus: () => HTMLElement | null;
}) {
  const t = useTranslations('noteResponses');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const remove = async () => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setFailed(false);
    try {
      await removeNoteResponse(response);
      setOpen(false);
      onRemoved();
      requestAnimationFrame(() => fallbackFocus()?.focus());
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setPending(false);
    }
  };
  return (
    <Dialog
      open={open}
      dismissible={!pending}
      onOpenChange={(next) => {
        if (!pending) {
          setOpen(next);
          setFailed(false);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button ref={trigger} variant="text">
            {t('remove')}
          </Button>
        }
      />
      <DialogBackdrop className="bg-overlay-scrim fixed inset-0" />
      <DialogContent
        initialFocus={() => cancel.current}
        finalFocus={() =>
          trigger.current?.isConnected ? trigger.current : fallbackFocus()
        }
        className="rounded-large border-border-subtle bg-surface-raised text-text-primary wide:max-w-130 space-y-space-4 p-space-5 fixed inset-0 m-auto h-fit max-h-[calc(100dvh-24px)] w-[calc(100%-24px)] max-w-120 overflow-y-auto overscroll-contain border"
      >
        <DialogTitle className="type-title-sm">{t('removeTitle')}</DialogTitle>
        <blockquote
          className="type-body-small border-border-subtle ps-space-3 max-h-40 overflow-auto border-s-2 wrap-anywhere"
          translate="no"
        >
          {userMarkdownPlainText(response.content, response.uploads)}
        </blockquote>
        <DialogDescription className="type-body-small">
          {t('removeWarning')}
        </DialogDescription>
        <p aria-live="polite" className="type-body-small text-status-danger">
          {failed ? t('removeFailed') : null}
        </p>
        <div className="gap-space-3 flex flex-wrap">
          <DialogClose
            render={
              <Button ref={cancel} variant="secondary" disabled={pending}>
                {t('cancel')}
              </Button>
            }
          />
          <Button
            onClick={remove}
            pending={pending}
            pendingLabel={t('removing')}
            data-agent-confirm={t('removeWarning')}
          >
            {t('removeConfirm')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
