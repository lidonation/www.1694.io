'use client';

import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  readBallot,
  removeBallotVote,
  writeBallot,
  type BallotChoice,
} from '@/services/requests/votingCenterBallot';

export const ballotKey = (credential: string) =>
  ['voting-center', 'ballot', 'drep', credential] as const;

export function useBallot(credential: string) {
  const client = useQueryClient();
  const key = ballotKey(credential);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => readBallot(credential, signal),
    staleTime: 10_000,
    retry: false,
  });
  const mutation = useMutation({
    mutationKey: key,
    scope: { id: key.join(':') },
    mutationFn: ({ action, value }: { action: string; value: BallotChoice }) =>
      writeBallot(credential, action, {
        choice: value.choice,
        rationale: value.rationale,
        includeSurvey: value.includeSurvey,
        inBallot: value.inBallot,
      }),
    onSuccess: (data) => client.setQueryData(key, data),
  });
  const removal = useMutation({
    mutationKey: key,
    scope: { id: key.join(':') },
    mutationFn: ({ action, value }: { action: string; value: BallotChoice }) =>
      removeBallotVote(credential, action, value),
    onSuccess: (data) => client.setQueryData(key, data),
  });
  const saving = useIsMutating({ mutationKey: key }) > 0;
  return {
    ...query,
    entries: query.data?.entries ?? [],
    saving,
    savingHere: mutation.isPending || removal.isPending,
    save: mutation.mutate,
    remove: removal.mutate,
    saveError: mutation.isError || removal.isError,
    retrySave: () => {
      if (removal.isError && removal.variables)
        removal.mutate(removal.variables);
      else if (mutation.variables) mutation.mutate(mutation.variables);
    },
  };
}
