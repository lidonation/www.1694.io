import {
  UPLOAD_MAX_BYTES,
  UPLOAD_MIMES,
} from '../../../backend/src/attachment/upload-contract';
import type { NoteComposerValues, NoteLink } from './noteComposer.types';
import type { noteInput, CreateNoteInput } from '@/models/note';
import { z } from 'zod';
import { emptyNote } from './noteComposer.types';

const draftSchema = z.object({
  postTitle: z.string().default(''),
  postText: z.string().default(''),
  postTag: z.array(z.string()).default([]),
  postVisibility: z
    .enum(['everyone', 'delegators', 'myself'])
    .catch('everyone'),
  links: z
    .array(
      z.object({ text: z.string(), url: z.string() }).refine(validNoteLink),
    )
    .default([]),
  uploads: z
    .array(
      z.object({
        id: z.number().int().positive(),
        publicId: z.string(),
        name: z.string(),
        url: z.string(),
        mediaType: z.enum(UPLOAD_MIMES),
        sizeBytes: z.number().nonnegative(),
      }),
    )
    .default([]),
});
const requestSchema = z.object({
  note: z.object({ idempotencyKey: z.string().min(8).max(128) }),
  values: draftSchema,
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
      link.text.trim().length <= 255 &&
      link.url.length <= 2048 &&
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
  return parsed.success
    ? {
        ...parsed.data,
        postVisibility: parsed.data.postVisibility ?? 'everyone',
      }
    : { ...emptyNote };
}
export function restoredNoteRequest(
  value: unknown,
): { note: CreateNoteInput; values: NoteComposerValues } | null {
  const parsed = requestSchema.safeParse(value);
  if (!parsed.success) return null;
  const values = restoredNoteValues(parsed.data.values);
  return {
    note: {
      ...notePayload(values),
      idempotencyKey: parsed.data.note.idempotencyKey,
    },
    values,
  };
}
