'use client';
import { noteInput } from '@/models/note';
import { postUpdateDRepNote } from '@/services/requests/postUpdateDRepNote';
import { useMutation } from '@tanstack/react-query';

export const usePostUpdateNoteMutation = () => {
  return useMutation({
    mutationFn: ({ noteId, note }: { noteId: number; note: noteInput }) =>
      postUpdateDRepNote(noteId, note),
  });
};
