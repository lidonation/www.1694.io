'use client';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { FileInputDropzone } from '@ui-sdk/react/file-input';
import { ComposerImageUpload } from '@/components/molecules/ComposerImageUpload';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/classes';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';
import type { MarkdownEditorHandle } from '@/components/editor/MarkdownEditor.types';
import { useTextDraft } from '@/hooks/useTextDraft';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import {
  COMMENT_SOURCE_CEILING,
  ProposalCommentError,
  type CommentFailure,
  type ProposalComment,
} from '@/lib/proposalComments';
import type { UploadComposerImage } from '@/services/requests/composerImageUpload.contract';
import type { UploadReceipt } from '../../../../backend/src/attachment/upload-contract';
import { useCommentTranslations } from './useCommentTranslations';

export interface CommentViewer {
  username: string | null;
  network: 'mainnet' | 'preview' | 'preprod' | null;
  canComment: boolean;
  isDrep: boolean;
}
export interface CommentActions {
  viewer: CommentViewer;
  upload: UploadComposerImage;
  onPublish: (source: string, parentId?: string) => Promise<ProposalComment>;
  onSignIn: (signal: AbortSignal) => Promise<void>;
  /** Names the draft kept in this tab; nothing is kept without it. */
  draftScope?: string;
}
/** The preview checks each receipt before it shows a picture. */
function readReceipts(kept: string): UploadReceipt[] {
  try {
    const receipts: unknown = JSON.parse(kept || '[]');
    return Array.isArray(receipts) ? receipts : [];
  } catch {
    return [];
  }
}
const networkLabel = {
  mainnet: 'mainnet',
  preview: 'previewNetwork',
  preprod: 'preprod',
} as const;
export function ProposalCommentComposer({
  viewer,
  upload,
  onPublish,
  onSignIn,
  draftScope,
  parentId,
  onCancel,
  onPublished,
}: CommentActions & {
  parentId?: string;
  onCancel?: () => void;
  onPublished?: (comment: ProposalComment) => void;
}) {
  const t = useCommentTranslations();
  const shared = useTranslations('noteResponses');
  const thread = draftScope && `${draftScope}:${parentId ?? 'root'}`;
  const [text, setText] = useTextDraft(thread);
  // Kept with the draft, so its pictures still show in the preview.
  const [receipts, setReceipts] = useTextDraft(thread && `${thread}:pictures`);
  const uploads = useMemo(() => readReceipts(receipts), [receipts]);
  const [preview, setPreview] = useState(false);
  const [pending, setPending] = useState(false);
  const [signing, setSigning] = useState(false);
  const [error, setError] = useState<
    CommentFailure | 'blank' | 'signingFailed' | null
  >(null);
  const [published, setPublished] = useState(false);
  const busy = useRef(false);
  const box = useRef<MarkdownEditorHandle>(null);
  const mounted = useRef(true);
  const signingAttempt = useRef<AbortController | null>(null);
  const hintId = useId();
  const errorId = useId();
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      signingAttempt.current?.abort();
    };
  }, []);
  const insert = (receipt: UploadReceipt) => {
    box.current?.insertImage(receipt.url);
    setReceipts(JSON.stringify([...uploads, receipt]));
  };
  const canPublish =
    viewer.canComment &&
    !!viewer.username &&
    !!viewer.network &&
    error !== 'ended' &&
    error !== 'closed';
  const signIn = async () => {
    if (busy.current) return;
    busy.current = true;
    const controller = new AbortController();
    signingAttempt.current = controller;
    setSigning(true);
    try {
      await onSignIn(controller.signal);
      if (mounted.current && !controller.signal.aborted) setError(null);
    } catch {
      if (mounted.current) setError('signingFailed');
    } finally {
      busy.current = false;
      if (mounted.current) setSigning(false);
    }
  };
  const send = async (clearFeedback: () => void) => {
    if (busy.current || !canPublish) return;
    setPublished(false);
    if (!text.trim() || text.length > COMMENT_SOURCE_CEILING) {
      setError(text.trim() ? 'tooLong' : 'blank');
      setPreview(false);
      requestAnimationFrame(() => box.current?.focus());
      return;
    }
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const comment = await onPublish(text, parentId);
      if (mounted.current) {
        setText('');
        setReceipts('');
        setPreview(false);
        clearFeedback();
        setPublished(true);
        onPublished?.(comment);
      }
    } catch (failure) {
      if (mounted.current) {
        setError(
          failure instanceof ProposalCommentError ? failure.outcome : 'failed',
        );
        setPreview(false);
      }
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  };
  return (
    <ComposerImageUpload
      context="comment"
      upload={upload}
      onUploaded={insert}
      disabled={pending || signing || !canPublish}
    >
      {({ descriptionId, picker, feedback, uploading, clearFeedback }) => (
        <form
          aria-label={t(parentId ? 'writeReply' : 'write')}
          className="space-y-space-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!uploading) void send(clearFeedback);
          }}
        >
          <Field
            invalid={
              error === 'tooLong' || error === 'blank' ? true : undefined
            }
            className="space-y-space-2"
          >
            <FieldLabel className="type-label">
              {t(parentId ? 'writeReply' : 'write')}
            </FieldLabel>
            <FileInputDropzone hidden={preview}>
              <MarkdownEditor
                ref={box}
                label={t(parentId ? 'writeReply' : 'write')}
                reader="site"
                compact
                name="comment_text"
                value={text}
                onValueChange={(value) => {
                  setText(value);
                  if (error === 'tooLong' || error === 'blank') setError(null);
                  setPublished(false);
                }}
                rows={5}
                readOnly={pending || signing}
                fieldDescription={hintId}
                aria-describedby={cx(errorId, descriptionId)}
                aria-invalid={
                  error === 'tooLong' || error === 'blank' || undefined
                }
              />
            </FileInputDropzone>
            {preview && (
              <section
                aria-label={t('previewTitle')}
                translate="no"
                className="rounded-medium border-border-control bg-surface-raised p-space-4 border"
              >
                <UserMarkdown source={text} uploads={uploads} />
              </section>
            )}
            {feedback}
            <FieldDescription className="type-body-small text-text-secondary">
              <span id={hintId}>
                {shared('hint', { addImage: shared('addImage') })}
              </span>
            </FieldDescription>
          </Field>
          <div
            id={errorId}
            aria-live="polite"
            className="type-body-small text-status-danger"
          >
            {error ? t(error) : null}
          </div>
          <p aria-live="polite" className="type-body-small text-status-success">
            {published ? t('published') : null}
          </p>
          <p className="type-body-small text-text-secondary">
            {viewer.username && viewer.network
              ? t.rich('disclosure', {
                  username: viewer.username,
                  network: t(networkLabel[viewer.network]),
                  strong: (children) => (
                    <strong className="text-text-primary">{children}</strong>
                  ),
                })
              : t('destination')}
            {viewer.isDrep && (
              <span className="type-caption ms-space-2 rounded-pill bg-surface-sunken px-space-2">
                {t('drep')}
              </span>
            )}
          </p>
          <div className="gap-space-2 flex flex-wrap items-center">
            {canPublish && (
              <OnlineButton
                type="submit"
                disabled={uploading}
                pending={pending}
                pendingLabel={t('publishing')}
                data-agent-confirm={t('publish')}
              >
                {t(error ? 'retry' : 'publish')}
              </OnlineButton>
            )}
            {!canPublish && error !== 'closed' && (
              <OnlineButton
                pending={signing}
                pendingLabel={t('signing')}
                onClick={() => void signIn()}
              >
                {t('govtoolSignIn')}
              </OnlineButton>
            )}
            {!!text.trim() && (
              <Button
                variant="text"
                disabled={pending || signing}
                onClick={() => {
                  setPreview((value) => !value);
                  if (preview)
                    requestAnimationFrame(() => box.current?.focus());
                }}
              >
                {t(preview ? 'edit' : 'preview')}
              </Button>
            )}
            {picker}
            {onCancel && (
              <Button variant="text" disabled={pending} onClick={onCancel}>
                {t('cancel')}
              </Button>
            )}
          </div>
        </form>
      )}
    </ComposerImageUpload>
  );
}
