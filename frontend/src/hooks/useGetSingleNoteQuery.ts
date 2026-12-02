'use client';
import { getSingleNote } from '@/services/requests/getSingleNote';
import { useQuery } from '@tanstack/react-query';

/** Keyed by note only, so a loaded thread survives later refetch requests. */
export const useGetSingleNoteQuery = (noteId?: number, enabled = true) => {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['note', noteId],
    queryFn: async () => getSingleNote(noteId as number),
    enabled: Boolean(noteId) && enabled,
    refetchOnWindowFocus: false,
  });

  return { Note: data, isNoteLoading: isLoading, refetch };
};
