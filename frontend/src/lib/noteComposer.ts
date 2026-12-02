import {
  UPLOAD_MAX_BYTES,
  UPLOAD_MIMES,
} from '../../../backend/src/attachment/upload-contract';
import type { NoteComposerValues, NoteLink } from './noteComposer.types';
import type { noteInput, CreateNoteInput } from '@/models/note';
import { z } from 'zod';
import { emptyNote, NOTE_LIMITS, NOTE_SHARING } from './noteComposer.types';

const linkSchema = z
  .object({ text: z.string(), url: z.string() })
  .refine(validNoteLink);
const uploadSchema = z.object({
  id: z.number().int().positive(),
  publicId: z.string(),
  name: z.string(),
  url: z.string(),
  mediaType: z.enum(UPLOAD_MIMES),
  sizeBytes: z.number().nonnegative(),
});
/** Keeps the valid entries of a stored list instead of discarding the whole draft. */
const validEntries = <T extends z.ZodType>(entry: T) =>
  z
    .array(z.unknown())
    .catch([])
    .default([])
    .transform((items) =>
      items.flatMap((item) => {
        const parsed = entry.safeParse(item);
        return parsed.success ? [parsed.data as z.output<T>] : [];
      }),
    );
// A device draft restores field by field: one stale link or upload (for example
// after the upload policy narrows) must not wipe the title and text.
const draftSchema = z.object({
  postTitle: z.string().catch('').default(''),
  postText: z.string().catch('').default(''),
  postTag: z.array(z.string()).catch([]).default([]),
  postVisibility: z.enum(NOTE_SHARING).catch('everyone'),
  links: validEntries(linkSchema),
  uploads: validEntries(uploadSchema),
});
// A pending write must be replayed byte-for-byte with its key, so it is strict.
const requestSchema = z.object({
  note: z.object({ idempotencyKey: z.string().min(8).max(128) }),
  values: z.object({
    postTitle: z.string(),
    postText: z.string(),
    postTag: z.array(z.string()),
    postVisibility: z.enum(NOTE_SHARING),
    links: z.array(linkSchema),
    uploads: z.array(uploadSchema),
  }),
});

export const noteUploadKinds = new Intl.ListFormat('en', {
  type: 'disjunction',
}).format(
  UPLOAD_MIMES.map((mime) =>
    mime === 'image/webp'
      ? 'WebP'
      : mime.split('/')[1].replace('jpeg', 'jpg').toUpperCase(),
  ),
);

export const normaliseTag = (value: string) =>
  value.trim().replace(/\s+/gu, ' ');
export function validNoteLink(link: NoteLink): boolean {
  try {
    const url = new URL(link.url);
    return (
      !!link.text.trim() &&
      link.text.trim().length <= NOTE_LIMITS.linkTextMax &&
      link.url.length <= NOTE_LIMITS.linkUrlMax &&
      link.url.startsWith('https://') &&
      url.protocol === 'https:' &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}
export function fileProblem(
  file: Pick<File, 'type' | 'size'>,
): 'type' | 'size' | null {
  if (!(UPLOAD_MIMES as readonly string[]).includes(file.type)) return 'type';
  return file.size > UPLOAD_MAX_BYTES ? 'size' : null;
}
export function notePayload(values: NoteComposerValues): noteInput {
  return {
    title: values.postTitle.trim(),
    content: values.postText,
    tag: values.postTag,
    visibility: values.postVisibility,
    links: values.links,
    attachments: values.uploads.map((upload) => upload.id),
  };
}
export function withPublishDeadline<T>(
  promise: Promise<T>,
  milliseconds: number,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('uncertain')),
      milliseconds,
    );
    promise.then(
      (result) => {
        clearTimeout(timer);
        resolve(result);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function restoredNoteValues(value: unknown): NoteComposerValues {
  const parsed = draftSchema.safeParse(value);
  return parsed.success ? { ...emptyNote, ...parsed.data } : { ...emptyNote };
}
export function restoredNoteRequest(
  value: unknown,
): { note: CreateNoteInput; values: NoteComposerValues } | null {
  const parsed = requestSchema.safeParse(value);
  if (!parsed.success) return null;
  const { values } = parsed.data;
  return {
    note: {
      ...notePayload(values),
      idempotencyKey: parsed.data.note.idempotencyKey,
    },
    values,
  };
}
