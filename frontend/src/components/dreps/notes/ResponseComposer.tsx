'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { FileInputDropzone } from '@ui-sdk/react/file-input';
import { sessionGeneration } from '@/auth/sessionState';
import { useAuth } from '@/context/authContext';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { parseDisplayHandle } from '@/components/ui/ADAHandleChip';
import { ComposerImageUpload } from '@/components/molecules/ComposerImageUpload';
import { uploadNoteResponseImage } from '@/services/requests/uploadNoteResponseImage';
import { Button } from '@/components/ui/Button';
import { cx, inputBase } from '@/components/ui/classes';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { useAccountDraftKey } from '@/hooks/useAccountDraftKey';
import {
  addNoteResponse,
  InteractionError,
} from '@/services/requests/noteInteractions';
import type { UploadReceipt } from '../../../../../backend/src/attachment/upload-contract';

type Props = {
  noteId: number;
  replyTo?: number;
  onSent: () => void;
  onCancel?: () => void;
};

export function ResponseComposer(props: Props) {
  const scope = `note-response:${props.noteId}:${props.replyTo ?? 'root'}`;
  const draftKey = useAccountDraftKey()(scope);
  return (
    <ResponseDraft
      key={`${sessionGeneration()}:${draftKey ?? scope}`}
      {...props}
      draftKey={draftKey}
    />
  );
}

function ResponseDraft({
  noteId,
  replyTo,
  onSent,
  onCancel,
  draftKey,
}: Props & { draftKey: string | null }) {
  const t = useTranslations('noteResponses');
  const { isAuthenticated, accountInfo } = useAuth();
  const signedIn = isAuthenticated && sessionGeneration() !== null;
  const { ref: handleRef, result: ownHandle } = useVisibleAdaHandle(
    signedIn ? accountInfo?.stakeKeyBech32 : null,
  );
  const handle = signedIn ? parseDisplayHandle(ownHandle?.handle) : null;
  const [text, setText] = useState(() => {
    try {
      return draftKey && typeof window !== 'undefined'
        ? (sessionStorage.getItem(draftKey) ?? '')
        : '';
    } catch {
      return '';
    }
  });
  const [preview, setPreview] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<'sendFailed' | 'tooLong' | null>(null);
  const [uploads, setUploads] = useState<UploadReceipt[]>([]);
  const busy = useRef(false);
  const alive = useRef(true);
  const box = useRef<HTMLTextAreaElement>(null);
  const imageCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    const field = box.current;
    if (!field || imageCaret.current === null) return;
    field.setSelectionRange(imageCaret.current, imageCaret.current);
    imageCaret.current = null;
    const active = field.ownerDocument.activeElement;
    if (
      !preview &&
      (active === field.ownerDocument.body ||
        (active?.closest('form') === field.form &&
          active?.matches('[data-slot="file-input-trigger"]')))
    )
      field.focus();
  }, [text, preview]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const change = (value: string) => {
    setText(value);
    try {
      if (draftKey) sessionStorage.setItem(draftKey, value);
    } catch {
      /* Keep the live draft when storage is unavailable. */
    }
  };
  const insertImage = (receipt: UploadReceipt) => {
    const field = box.current;
    if (!field) return;
    const { value, selectionStart } = field;
    imageCaret.current = selectionStart + 2;
    change(
      `${value.slice(0, selectionStart)}![](${receipt.url})${value.slice(selectionStart)}`,
    );
    setUploads((previous) => [...previous, receipt]);
  };
  const send = async (clearImageFeedback: () => void) => {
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
        if (draftKey) sessionStorage.removeItem(draftKey);
      } catch {
        /* Successful sends must not depend on device storage. */
      }
      if (alive.current) {
        setText('');
        setPreview(false);
        setUploads([]);
        clearImageFeedback();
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
    <ComposerImageUpload
      context="response"
      upload={(file, signal) => uploadNoteResponseImage(noteId, file, signal)}
      onUploaded={insertImage}
      disabled={pending}
    >
      {({ descriptionId, picker, feedback, uploading, clearFeedback }) => (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!uploading) void send(clearFeedback);
          }}
        >
          <Field disabled={pending} className="space-y-2">
            {preview ? (
              <section
                aria-label={t('previewTitle')}
                className="border-border-control bg-surface-raised rounded-medium border p-4"
                translate="no"
              >
                <UserMarkdown source={text} uploads={uploads} />
              </section>
            ) : (
              <FieldLabel className="type-label">
                {t(replyTo ? 'replyWrite' : 'write')}
              </FieldLabel>
            )}
            <div>
              <FileInputDropzone hidden={preview}>
                <Textarea
                  ref={box}
                  render={(props) => (
                    <textarea
                      {...props}
                      aria-describedby={[
                        descriptionId,
                        props['aria-describedby'],
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    />
                  )}
                  value={text}
                  onValueChange={change}
                  rows={5}
                  disabled={pending}
                  className={cx(
                    inputBase,
                    'rounded-medium h-auto min-h-32 p-3',
                  )}
                />
              </FileInputDropzone>
              {feedback}
            </div>
            {!preview && (
              <FieldDescription className="type-body-small text-text-secondary">
                <span ref={handleRef} className="grid">
                  <span
                    aria-hidden="true"
                    className="invisible col-start-1 row-start-1 min-w-0 wrap-anywhere"
                  >
                    {t('hint', { addImage: t('addImage') })} {t('privacy')}{' '}
                    {t('privacyHandle', { handle: `$${'W'.repeat(28)}` })}
                  </span>
                  <span className="col-start-1 row-start-1 min-w-0 wrap-anywhere">
                    {t('hint', { addImage: t('addImage') })} {t('privacy')}
                    {handle && (
                      <> {t('privacyHandle', { handle: handle.full })}</>
                    )}
                  </span>
                </span>
              </FieldDescription>
            )}
          </Field>
          <div
            aria-live="polite"
            className="type-body-small text-status-danger"
          >
            {error ? t(error) : null}
          </div>
          <div className="gap-space-3 flex min-w-0 flex-wrap items-center">
            <Button
              type="submit"
              disabled={!text.trim() || uploading}
              pending={pending}
              pendingLabel={t('sending')}
              data-agent-confirm={t('send')}
            >
              {t(error ? 'retry' : 'send')}
            </Button>
            <div
              className={cx(
                'gap-x-space-1 flex min-w-0 flex-wrap items-center',
                replyTo ? 'basis-full' : 'tablet:basis-auto basis-full',
              )}
            >
              {!!text.trim() && (
                <Button
                  variant="text"
                  disabled={pending}
                  onClick={() => {
                    setPreview((value) => !value);
                    if (preview)
                      requestAnimationFrame(() => box.current?.focus());
                  }}
                >
                  {t(preview ? 'edit' : 'preview')}
                </Button>
              )}
              {(!preview || uploading) && picker}
              {onCancel && (
                <Button variant="text" disabled={pending} onClick={onCancel}>
                  {t('cancelReply')}
                </Button>
              )}
            </div>
          </div>
        </form>
      )}
    </ComposerImageUpload>
  );
}
