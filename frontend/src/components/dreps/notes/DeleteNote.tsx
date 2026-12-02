'use client';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/react/dialog';
import { Button } from '@ui-sdk/react/button';
import { Icon } from '@/components/ui/Icon';
import { ScopedMessagesProvider } from '@/components/providers/ScopedMessagesProvider';
import { useRouter } from '@/navigation';
import { profileTabPath } from '@/lib/profileTabs';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useMarkWorkSaved } from '@/hooks/useUnsavedChanges';
import { sessionGeneration } from '@/auth/sessionState';
import { deleteNote } from '@/services/requests/deleteNote';
import type { DeleteNoteTarget } from '@/services/requests/deleteNote.contract';
import {
  captureEditDraftClear,
  keepNoteDeleteReceipt,
} from '@/lib/noteDeletion';
import { cx, focusRing, outlinedControl } from '@/components/ui/classes';
import messages from '../../../../messages/note-delete.en.json';

const scopedMessages = { noteDelete: messages };
/** Adds the English-only `noteDelete` namespace (#354 translates it). */
export function NoteDeleteMessages({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ScopedMessagesProvider messages={scopedMessages}>
      {children}
    </ScopedMessagesProvider>
  );
}
type DeleteNoteProps = DeleteNoteTarget & {
  compact?: boolean;
  disabled?: boolean;
  onDeleted?: () => void;
  fallbackFocus?: () => HTMLElement | null;
  clearDraft?: () => Promise<unknown>;
};
export function DeleteNote(props: DeleteNoteProps) {
  const ownership = useProfileOwnership(props.drepId);
  const generation = sessionGeneration();
  if (ownership.state !== 'owner-claimed' || generation === null) return null;
  return (
    <NoteDeleteMessages>
      <DeleteConfirmation
        key={`${props.id}:${generation}`}
        {...props}
        generation={generation}
      />
    </NoteDeleteMessages>
  );
}
function DeleteConfirmation({
  id,
  title,
  responseCount,
  drepId,
  compact,
  disabled,
  onDeleted,
  fallbackFocus,
  generation,
  clearDraft,
}: DeleteNoteProps & { generation: number }) {
  const t = useTranslations('noteDelete');
  const router = useRouter();
  const markSaved = useMarkWorkSaved();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  // Captured once, so a later wallet change cannot redirect the cleanup.
  const [clearStoredDraft] = useState(() => captureEditDraftClear(drepId, id));
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const remove = async () => {
    if (busy.current || generation !== sessionGeneration()) return;
    busy.current = true;
    setPending(true);
    setFailed(false);
    try {
      await deleteNote(id, generation);
    } catch {
      if (alive.current) {
        setFailed(true);
        setPending(false);
        busy.current = false;
      }
      return;
    }
    if (!alive.current || generation !== sessionGeneration()) return;
    let draftClearFailed = false;
    try {
      draftClearFailed =
        (await (clearDraft ? clearDraft() : clearStoredDraft())) === false;
    } catch {
      draftClearFailed = true;
    }
    if (!alive.current || generation !== sessionGeneration()) return;
    keepNoteDeleteReceipt(drepId, {
      id,
      title,
      ...(draftClearFailed ? { draftClearFailed } : {}),
    });
    setOpen(false);
    markSaved?.();
    if (onDeleted) onDeleted();
    else {
      router.replace(profileTabPath(drepId, 'notes'));
      router.refresh();
    }
  };
  let actionLabel = 'deleteNote';
  if (failed) actionLabel = 'retry';
  if (pending) actionLabel = 'deleting';
  const actionClass = cx(
    'type-action rounded-pill inline-flex min-h-11 items-center justify-center px-5',
    focusRing,
  );
  return (
    <Dialog
      container={typeof document === 'undefined' ? null : document.body}
      open={open}
      dismissible={!pending}
      onOpenChange={(next) => {
        if (!busy.current) {
          setOpen(next);
          setFailed(false);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button
            ref={trigger}
            disabled={disabled}
            aria-label={t('deleteNamed', {
              label: t(compact ? 'delete' : 'deleteNote'),
              title,
            })}
            className={cx(
              'type-action text-status-danger inline-flex min-h-11 items-center underline',
              focusRing,
            )}
          >
            {t(compact ? 'delete' : 'deleteNote')}
          </Button>
        }
      />
      <DialogBackdrop className="bg-overlay-scrim fixed inset-0" />
      <DialogContent
        initialFocus={() => cancel.current}
        finalFocus={() =>
          trigger.current?.isConnected
            ? trigger.current
            : (fallbackFocus?.() ?? null)
        }
        className="rounded-large border-border-subtle bg-surface-raised text-text-primary wide:max-w-130 fixed inset-0 m-auto grid h-fit max-h-[calc(100dvh-24px)] w-[calc(100%-32px)] max-w-120 grid-rows-[auto_minmax(0,1fr)_auto] gap-4 border p-6"
        lang="en"
      >
        <header className="flex items-start justify-between gap-4">
          <DialogTitle className="type-title-sm">
            {t(failed ? 'failedTitle' : 'title')}
          </DialogTitle>
          <DialogClose
            render={
              <Button
                aria-label={t('close')}
                disabled={pending}
                className={cx(
                  'rounded-pill inline-flex size-10 shrink-0 items-center justify-center',
                  focusRing,
                )}
              >
                <Icon name="x" size={20} />
              </Button>
            }
          />
        </header>
        <div className="min-w-0 space-y-4 overflow-y-auto overscroll-contain">
          <p className="type-label wrap-anywhere" translate="no">
            {title}
          </p>
          <DialogDescription className="type-body-small">
            {t('warning', { count: responseCount })}
          </DialogDescription>
          <p className="type-body-small text-text-secondary">
            {t('rationale')}
          </p>
          <p role="alert" className="type-body-small text-status-danger">
            {failed ? t('failed') : null}
          </p>
          <output className="sr-only" aria-live="polite">
            {pending ? t('deleting') : null}
          </output>
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:justify-end">
          <Button
            onClick={remove}
            disabled={pending}
            focusableWhenDisabled={pending}
            aria-busy={pending || undefined}
            data-agent-confirm={t('warning', { count: responseCount })}
            className={cx(
              actionClass,
              'border-status-danger bg-status-danger-bg text-status-danger border data-disabled:cursor-progress',
            )}
          >
            {t(actionLabel)}
          </Button>
          <DialogClose
            render={
              <Button
                ref={cancel}
                disabled={pending}
                className={cx(actionClass, outlinedControl)}
              >
                {t('cancel')}
              </Button>
            }
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
