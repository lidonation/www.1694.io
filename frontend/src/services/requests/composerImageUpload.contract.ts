import type { UploadReceipt } from '../../../../backend/src/attachment/upload-contract';

export type ComposerImageRefusal =
  { kind: 'size'; sizeBytes: number } | { kind: 'type' | 'quota' | 'failed' };

export type UploadComposerImage = (
  file: File,
  signal: AbortSignal,
) => Promise<
  { kind: 'uploaded'; receipt: UploadReceipt } | ComposerImageRefusal
>;
