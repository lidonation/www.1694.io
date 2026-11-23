'use client';
import { getSingleNote } from '@/services/requests/getSingleNote';
import { useQuery } from 'react-query';
import { isAxiosError } from 'axios';
import { useNoteReaderKey } from './useNoteReaderKey';

export const useGetSingleNoteQuery = (noteId?: any, reload?: boolean) => {
  const readerKey = useNoteReaderKey();
  const { data, isLoading, refetch, error } = useQuery({
    queryKey: ['note', readerKey, noteId, reload],
    queryFn: async () => getSingleNote(noteId),
    enabled:
      typeof window !== 'undefined' &&
      (reload !== undefined ? Boolean(noteId && reload) : Boolean(noteId)),
    refetchOnWindowFocus: false,
    cacheTime: 0,
    retry: (count, error) =>
      !(isAxiosError(error) && error.response?.status === 404) && count < 3,
  });

  return {
    Note: data,
    isNoteLoading: isLoading,
    refetch,
    isNoteNotFound: isAxiosError(error) && error.response?.status === 404,
  };
};
