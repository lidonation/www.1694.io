'use client';
import { convertDrepPhraseToCIP105Legacy, isCip105 } from '@/lib';
import { verifyOwnership } from '@/services/requests/verifyOwnership';
import { useQuery } from '@tanstack/react-query';

interface UseGetOwnershipProps {
  drepId: string;
  voterId: string;
}

export const useGetOwnership = ({ drepId, voterId }: UseGetOwnershipProps) => {
  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['ownership', drepId, voterId],
    queryFn: async () => {
      const convertedDrepId = convertDrepPhraseToCIP105Legacy(drepId);
      const convertedVoterId = convertDrepPhraseToCIP105Legacy(voterId);
      if (
        !convertedDrepId ||
        !convertedVoterId ||
        !isCip105(convertedDrepId) ||
        !isCip105(convertedVoterId)
      ) {
        return null;
      }
      return verifyOwnership({
        drepId: convertedDrepId,
        voterId: convertedVoterId,
      });
    },
    enabled: !!drepId && !!voterId,
    refetchOnWindowFocus: false,
    // A settled answer for this DRep/voter pair is reused by every observer
    // (each owner card mounts one); retry() still re-checks explicitly, and a
    // wallet switch uses a new key. Refetching on mount would flip the state
    // to `checking` and tear down ownership-gated views.
    staleTime: Infinity,
  });

  return {
    isOwnershipLoading: isLoading,
    isOwnershipFetching: isFetching,
    isError,
    ownership: data,
    refetch,
  };
};
