'use client';
import { CreateNoteInput } from '@/models/note';
import { postNewDRepNote } from '@/services/requests/postAddDRepNote';
import { useMutation } from '@tanstack/react-query';

export const usePostNewNoteMutation = () => {
  return useMutation({
    mutationFn: ({ note }: { note: CreateNoteInput }) => postNewDRepNote(note),
  });
};
