'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { Button } from '@/components/ui/Button';
import { cx, inputBase } from '@/components/ui/classes';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { useAccountDraftKey } from '@/hooks/useAccountDraftKey';
import {
  addNoteResponse,
  InteractionError,
} from '@/services/requests/noteInteractions';
import type { UploadReceipt } from '../../../../../backend/src/attachment/upload-contract';

export function ResponseComposer({
  noteId,
  replyTo,
  onSent,
  onCancel,
  pendingUploads = [],
  imageAction,
}: {
  noteId: number;
  replyTo?: number;
  onSent: () => void;
  onCancel?: () => void;
  pendingUploads?: readonly UploadReceipt[];
  imageAction?: ReactNode;
}) {
  const t = useTranslations('noteResponses');
  const key = useAccountDraftKey()(
    `note-response:${noteId}:${replyTo ?? 'root'}`,
  );
  const [text, setText] = useState(() => {
    try {
      return key && typeof window !== 'undefined'
        ? (sessionStorage.getItem(key) ?? '')
        : '';
    } catch {
      return '';
    }
  });
  const [preview, setPreview] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<'sendFailed' | 'tooLong' | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, [key]);
  const change = (value: string) => {
    setText(value);
    try {
      if (key) sessionStorage.setItem(key, value);
    } catch {
      /* Keep the live draft when storage is unavailable. */
    }
  };
  const send = async () => {
    if (busy.current || !text.trim()) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await addNoteResponse(
        replyTo ?? noteId,
        replyTo ? 'comment' : 'note',
        text,
      );
      try {
        if (key) sessionStorage.removeItem(key);
      } catch {
        /* Successful sends must not depend on device storage. */
      }
      if (alive.current) {
        setText('');
        setPreview(false);
        onSent();
      }
    } catch (error) {
      if (alive.current) {
        setPreview(false);
        setError(
          error instanceof InteractionError && error.status === 413
            ? 'tooLong'
            : 'sendFailed',
        );
      }
    } finally {
      busy.current = false;
      if (alive.current) setPending(false);
    }
  };
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      {preview ? (
        <section
          aria-label={t('previewTitle')}
          className="border-border-control bg-surface-raised rounded-medium border p-4"
          translate="no"
        >
          <UserMarkdown source={text} uploads={pendingUploads} />
        </section>
      ) : (
        <Field disabled={pending} className="space-y-2">
          <FieldLabel className="type-label">
            {t(replyTo ? 'replyWrite' : 'write')}
          </FieldLabel>
          <Textarea
            ref={box}
            value={text}
            onValueChange={change}
            rows={5}
            disabled={pending}
            className={cx(inputBase, 'rounded-medium h-auto min-h-32 p-3')}
          />
          <FieldDescription className="type-body-small text-text-secondary">
            {t('hint')} {t('privacy')}
          </FieldDescription>
        </Field>
      )}
      <div aria-live="polite" className="type-body-small text-status-danger">
        {error ? t(error) : null}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <Button
          type="submit"
          disabled={!text.trim()}
          pending={pending}
          pendingLabel={t('sending')}
          data-agent-confirm={t('send')}
        >
          {t(error ? 'retry' : 'send')}
        </Button>
        {!!text.trim() && (
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => {
              setPreview((value) => !value);
              if (preview) requestAnimationFrame(() => box.current?.focus());
            }}
          >
            {t(preview ? 'edit' : 'preview')}
          </Button>
        )}
        {imageAction}
        {onCancel && (
          <Button variant="text" disabled={pending} onClick={onCancel}>
            {t('cancelReply')}
          </Button>
        )}
      </div>
    </form>
  );
}
