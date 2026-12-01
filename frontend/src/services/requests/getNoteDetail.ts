import { z } from 'zod';
import { endSession, sessionGeneration } from '@/auth/sessionState';
import { urls } from '@/constants/urls';
import { isUploadAddress } from '../../../../backend/src/attachment/upload-contract';

const author = z.object({
  drepId: z.int().positive(),
  voterId: z.string().nullable(),
});
const upload = z.object({
  id: z.int().positive(),
  publicId: z.string().uuid(),
  name: z.string(),
  url: z.string(),
  mediaType: z.enum([
    'image/png',
    'image/jpeg',
    'image/gif',
    'image/webp',
    'application/pdf',
  ]),
  sizeBytes: z.int().nonnegative(),
  caption: z.string().optional(),
  legacyUrl: z.string().optional(),
});
const note = z.object({
  id: z.int().positive(),
  author,
  title: z.string(),
  content: z.string(),
  visibility: z.enum(['everyone', 'delegators', 'myself']),
  createdAt: z.iso.datetime(),
  editedAt: z.iso.datetime().nullable().default(null),
  language: z
    .string()
    .regex(/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/)
    .optional(),
  tag: z
    .array(z.string())
    .nullable()
    .transform((value) => value ?? []),
  links: z.array(z.object({ text: z.string(), url: z.string() })).default([]),
  uploads: z.array(upload).default([]),
});
export type ReadableNote = z.infer<typeof note>;
export type NoteUpload = ReadableNote['uploads'][number];
export type NoteDetail =
  | { status: 'readable'; note: ReadableNote }
  | { status: 'for_delegators'; author: z.infer<typeof author> }
  | { status: 'unavailable' | 'failed' };

/** Notes and DRep profiles use PostgreSQL integer keys. */
export function isRecordId(value: unknown): value is number {
  return (
    Number.isSafeInteger(value) &&
    Number(value) > 0 &&
    Number(value) <= 2147483647
  );
}
export function isNoteId(value: string): boolean {
  return /^[1-9]\d{0,9}$/.test(value) && isRecordId(Number(value));
}

export function noteFileUrl(value: string): string | null {
  const base = urls.baseServerUrl;
  if (!base || !isUploadAddress(value, base)) return null;
  return new URL(value, base).href;
}
export function noteLink(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url
      : null;
  } catch {
    return null;
  }
}

/** Session credentials are browser-managed. No caller-supplied authorization claims. */
export async function getNoteDetail(
  noteId: string,
  profileId: number,
  credentials: 'omit' | 'include',
  signal: AbortSignal,
): Promise<NoteDetail> {
  if (!isNoteId(noteId) || !isRecordId(profileId))
    return { status: 'unavailable' };
  const generation = sessionGeneration();
  try {
    const response = await fetch(
      `${urls.baseServerUrl.replace(/\/$/, '')}/notes/${noteId}/single`,
      {
        credentials,
        signal,
        cache: 'no-store',
        redirect: 'error',
        headers: { Accept: 'application/json' },
      },
    );
    if (response.status === 401 && credentials === 'include')
      endSession(generation);
    if ([403, 404].includes(response.status)) return { status: 'unavailable' };
    if (!response.ok) return { status: 'failed' };
    const value = await response.json();
    if (value?.status === 'for_delegators') {
      const target = author.parse(value.author);
      return target.drepId === profileId
        ? { status: 'for_delegators', author: target }
        : { status: 'unavailable' };
    }
    const parsed = note.parse(value);
    if (parsed.author.drepId !== profileId || parsed.id !== Number(noteId))
      return { status: 'unavailable' };
    if (credentials === 'omit' && parsed.visibility !== 'everyone')
      return { status: 'failed' };
    return { status: 'readable', note: parsed };
  } catch {
    return { status: 'failed' };
  }
}
