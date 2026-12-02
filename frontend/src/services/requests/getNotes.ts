import { z } from 'zod';
import axiosInstance from '../axiosInstance';

import { globalNotesResponse, positivePage } from './globalNotes.contract';
export type { GlobalNotesResponse } from './globalNotes.contract';
import type { GlobalNotesResponse } from './globalNotes.contract';
const reactionType = z.enum(['like', 'thumbsup', 'thumbsdown', 'rocket']);

/** Restore pages 1..min(n,totalPages); each response remains at most ten summaries. */
export async function getGlobalNotes(
  page = 1,
  signal?: AbortSignal,
): Promise<GlobalNotesResponse> {
  const response = await axiosInstance.get('/notes/all', {
    params: { page: positivePage.parse(page) },
    signal,
  });
  return globalNotesResponse.parse(response.data);
}

/** Transitional cursor adapter for the legacy list; no full content or thread expansion. */
export const getNotes = async (currentNote?: number, request?: string) => {
  const response = await axiosInstance.get('/notes/all', {
    params: { currentNoteCursor: currentNote, request },
  });
  return globalNotesResponse.parse(response.data).notes.map((note) => ({
    note_id: note.id,
    note_title: note.title,
    note_content: note.excerpt,
    note_note_tag: note.tags.join(','),
    note_createdAt: note.publishedAt,
    note_editedAt: note.editedAt,
    responseCount: note.responseCount,
    reactions: reactionType.options.map((type) => ({
      type,
      count: note.reactions[type],
      mine: note.viewerReactions.includes(type),
    })),
  }));
};
