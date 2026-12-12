import { z } from 'zod';
import axiosInstance from '../axiosInstance';
import { uploadReceiptSchema } from './uploadReceiptSchema';
import { isNoteId } from './getNoteDetail';

export const editableNoteSchema = z.object({
  id: z.int().positive(),
  author: z.object({
    drepId: z.int().positive(),
    voterId: z.string().nullable(),
  }),
  title: z.string(),
  content: z.string(),
  tag: z
    .array(z.string())
    .nullable()
    .transform((value) => value ?? []),
  visibility: z.enum(['everyone', 'delegators', 'myself']),
  version: z.int().positive(),
  createdAt: z.iso.datetime(),
  publishedAt: z.iso.datetime().nullable(),
  editedAt: z.iso.datetime().nullable(),
  links: z.array(z.object({ text: z.string(), url: z.string() })),
  uploads: z.array(uploadReceiptSchema),
  comments: z.array(z.unknown()),
});
export type EditableNote = z.infer<typeof editableNoteSchema>;

export async function getEditableNote(id: string, signal: AbortSignal) {
  if (!isNoteId(id)) throw new Error('Invalid note id');
  const { data } = await axiosInstance.get(`/notes/${id}/single`, {
    params: { ownerOnly: 'true' },
    signal,
  });
  const note = editableNoteSchema.parse(data);
  if (note.id !== Number(id)) throw new Error('Mismatched note id');
  return note;
}
