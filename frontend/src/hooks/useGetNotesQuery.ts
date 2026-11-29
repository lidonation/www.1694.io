'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { getNotes } from '@/services/requests/getNotes';
import { useQuery } from '@tanstack/react-query';
import { StakeKeys } from '../../types/commonTypes';
import { useWallet } from '@/context/globalContext';

type GetNotesProps = {
  currentNote?: number;
  request?: string;
};
export const useGetNotesQuery = ({
  currentNote,
  request,
}: GetNotesProps = {}) => {
  const {
    wallet: { stakeKey, stakeKeyBech32 },
  } = useWallet();
  const stakeKeys: StakeKeys = { stakeKey, stakeKeyBech32 };
  const {
    data,
    isLoading,
    refetch,
    isFetching,
    isPlaceholderData: isPreviousData,
  } = useQuery({
    // Wallet keys stay in the cache key only, so readers never share a page.
    queryKey: [QUERY_KEYS.getNotesKey, stakeKeys, currentNote, request],
    queryFn: async () => await getNotes(currentNote, request),
    refetchOnWindowFocus: false,
    placeholderData: (previousData) => previousData,
  });
  return {
    Notes: data,
    isNotesLoading: isLoading,
    refetch,
    isNotesFetching: isFetching,
    isPreviousData,
  };
};
