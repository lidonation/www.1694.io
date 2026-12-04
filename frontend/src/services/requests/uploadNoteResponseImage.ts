import { uploadComposerImage } from './uploadComposerImage';
export const uploadNoteResponseImage = (
  noteId: number,
  file: File,
  signal: AbortSignal,
) => uploadComposerImage(`/attachments/responses/${noteId}`, file, signal);
