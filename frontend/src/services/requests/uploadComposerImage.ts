import { z } from 'zod';
import { endSession, sessionGeneration } from '@/auth/sessionState';
import { urls } from '@/constants/urls';
import { uploadReceiptSchema } from './uploadReceiptSchema';
import type { UploadComposerImage } from './composerImageUpload.contract';
import {
  isUploadId,
  uploadPath,
} from '../../../../backend/src/attachment/upload-contract';

const sizeRefusal = z.object({
  sizeBytes: z.int().nonnegative(),
  sizeIsLowerBound: z.boolean().optional(),
});
const uploadIssues = z.object({
  issues: z.array(
    z.object({ location: z.string(), path: z.string(), code: z.string() }),
  ),
});

type Result = Awaited<ReturnType<UploadComposerImage>>;

export async function uploadComposerImage(
  path: string,
  file: File,
  signal: AbortSignal,
  endExpiredSession = true,
): Promise<Result> {
  const generation = sessionGeneration();
  if (generation === null) return { kind: 'failed' };
  const body = new FormData();
  body.append('attachment', file);
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}${path}`,
    {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      body,
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    },
  );
  if (response.status === 401 && endExpiredSession) endSession(generation);
  if (response.status === 429) return { kind: 'quota' };
  const payload: unknown = await response.json().catch(() => null);
  if (response.status === 413) {
    const parsed = sizeRefusal.safeParse(payload);
    return {
      kind: 'size',
      sizeBytes:
        parsed.success && !parsed.data.sizeIsLowerBound
          ? parsed.data.sizeBytes
          : file.size,
    };
  }
  if (response.status === 400 || response.status === 415) {
    const parsed = uploadIssues.safeParse(payload);
    if (
      response.status === 415 ||
      parsed.data?.issues.some(
        ({ location, path, code }) =>
          location === 'body' && path === 'attachment' && code === 'custom',
      )
    )
      return { kind: 'type' };
  }
  if (!response.ok) return { kind: 'failed' };
  const receipt = uploadReceiptSchema.safeParse(payload).data;
  if (
    !receipt ||
    receipt.mediaType === 'application/pdf' ||
    !isUploadId(receipt.publicId) ||
    receipt.url !== uploadPath(receipt.publicId)
  )
    return { kind: 'failed' };
  return { kind: 'uploaded', receipt };
}
