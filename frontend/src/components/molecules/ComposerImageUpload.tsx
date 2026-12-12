'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { FileInput, FileInputTrigger } from '@ui-sdk/react/file-input';
import { sessionGeneration } from '@/auth/sessionState';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { cx, focusRing } from '@/components/ui/classes';
import { fileProblem } from '@/lib/noteComposer';
import type {
  ComposerImageRefusal,
  UploadComposerImage,
} from '@/services/requests/composerImageUpload.contract';
import {
  UPLOAD_MAX_BYTES,
  UPLOAD_MIMES,
  type UploadReceipt,
} from '../../../../backend/src/attachment/upload-contract';

type Refusal = ComposerImageRefusal & { retryFile?: File };
type ImageControls = {
  descriptionId?: string;
  picker: ReactNode;
  feedback: ReactNode;
  uploading: boolean;
  clearFeedback: () => void;
};
const imageTypes = UPLOAD_MIMES.filter((mime) => mime !== 'application/pdf');

export function ComposerImageUpload({
  context,
  upload,
  onUploaded,
  disabled,
  children,
}: {
  context: 'response' | 'comment';
  upload: UploadComposerImage;
  onUploaded: (receipt: UploadReceipt) => void;
  disabled: boolean;
  children: (controls: ImageControls) => ReactNode;
}) {
  const t = useTranslations('noteResponses');
  const format = useFormatter();
  const descriptionId = useId();
  const [uploading, setUploading] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const attempt = async (file: File) => {
    if (disabled || active.current) return;
    const controller = new AbortController();
    const generation = sessionGeneration();
    active.current = controller;
    setRefusal(null);
    setUploading(true);

    let result: Awaited<ReturnType<UploadComposerImage>>;
    try {
      result = await upload(file, controller.signal);
    } catch {
      result = { kind: 'failed' };
    }
    if (controller.signal.aborted) return;
    active.current = null;
    setUploading(false);
    if (generation !== sessionGeneration()) return;
    if (result.kind === 'uploaded') onUploaded(result.receipt);
    else
      setRefusal(
        result.kind === 'failed' ? { ...result, retryFile: file } : result,
      );
  };

  const message = () => {
    switch (refusal?.kind) {
      case 'size':
        return t('imageSize', {
          // Round up so a file just over the limit never reads as the limit.
          size: format.number(Math.ceil(refusal.sizeBytes / 100_000) / 10, {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }),
          limit: UPLOAD_MAX_BYTES / 1_000_000,
        });
      case 'type':
        return t(
          context === 'response' ? 'responseImageType' : 'commentImageType',
        );
      case 'quota':
        return t('imageQuota');
      case 'failed':
        return t('imageFailed');
      default:
        return null;
    }
  };

  const retryFile = refusal?.retryFile;
  return (
    <FileInput
      className="contents"
      value={[]}
      accept={imageTypes}
      minSize={1}
      validate={fileProblem}
      disabled={disabled || uploading}
      announcement={() => null}
      onValueChange={([file]) => {
        if (file) void attempt(file);
      }}
      onReject={([rejected]) => {
        if (!rejected || disabled || active.current) return;
        const { file, reasons } = rejected;
        setRefusal(
          reasons.includes('size')
            ? { kind: 'size', sizeBytes: file.size }
            : { kind: 'type' },
        );
      }}
    >
      <span aria-live="polite" className="sr-only">
        {uploading ? t('uploadingImage') : null}
      </span>
      {children({
        descriptionId: refusal ? descriptionId : undefined,
        picker: (
          <FileInputTrigger
            aria-busy={uploading || undefined}
            className={cx(
              'type-label rounded-pill text-action-primary ui-hover:bg-surface-sunken gap-space-2 px-space-4 inline-flex h-10 items-center whitespace-nowrap',
              'not-aria-busy:data-disabled:text-text-secondary aria-busy:cursor-progress',
              focusRing,
            )}
          >
            <span
              className={
                uploading
                  ? 'animate-spin motion-reduce:animate-none'
                  : undefined
              }
            >
              <Icon name={uploading ? 'loader-circle' : 'image'} size={16} />
            </span>
            {t(uploading ? 'uploadingImage' : 'addImage')}
          </FileInputTrigger>
        ),
        feedback: (
          <div
            className={cx(
              'gap-x-space-3 flex flex-wrap items-baseline',
              refusal && 'mt-space-2',
            )}
          >
            <p
              id={descriptionId}
              aria-live="polite"
              className="type-body-small text-status-danger"
            >
              {message()}
            </p>
            {retryFile && (
              <Button
                variant="text"
                disabled={disabled}
                onClick={() => void attempt(retryFile)}
              >
                {t('retry')}
              </Button>
            )}
          </div>
        ),
        uploading,
        clearFeedback: () => setRefusal(null),
      })}
    </FileInput>
  );
}
