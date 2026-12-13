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
  type BallotRole,
} from '@/services/requests/votingCenterBallot';

export const ballotKey = (credential: string, role: BallotRole = 'drep') =>
  ['voting-center', 'ballot', role, credential] as const;

type Edit = { action: string; value: BallotChoice };

export function useBallot(credential: string, role: BallotRole = 'drep') {
  const client = useQueryClient();
  const key = ballotKey(credential, role);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => readBallot(credential, signal, role),
    staleTime: 10_000,
    retry: false,
  });
  const mutation = useMutation({
    mutationKey: key,
    scope: { id: key.join(':') },
    mutationFn: ({ action, value, remove }: Edit & { remove: boolean }) =>
      remove
        ? removeBallotVote(credential, action, value, role)
        : writeBallot(
            credential,
            action,
            {
              choice: value.choice,
              rationale: value.rationale,
              includeSurvey: value.includeSurvey,
              inBallot: value.inBallot,
            },
            role,
          ),
    onSuccess: async (data) => {
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, data);
    },
  });
  const saving = useIsMutating({ mutationKey: key }) > 0;
  return {
    ...query,
    entries: query.data?.entries ?? [],
    saving,
    savingHere: mutation.isPending,
    save: (edit: Edit) => mutation.mutate({ ...edit, remove: false }),
    remove: (edit: Edit) => mutation.mutate({ ...edit, remove: true }),
    saveError: mutation.isError,
    retrySave: () => {
      if (mutation.isError && mutation.variables)
        mutation.mutate(mutation.variables);
    },
  };
}
