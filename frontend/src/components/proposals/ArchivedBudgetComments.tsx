'use client';

import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { proposalCommentsSchema } from '@/lib/proposalComments';
import { canonicalProposalId } from '@/lib/proposalDetail';
import axiosInstance from '@/services/axiosInstance';
import { ProposalCommentList } from './ProposalCommentList';

const archivedCommentsSchema = proposalCommentsSchema.extend({
  archive: z.object({
    network: z.literal('mainnet'),
    readOnly: z.literal(true),
  }),
});

export function ArchivedBudgetComments({ id }: { id: string }) {
  const comments = useQuery({
    queryKey: ['archivedBudgetComments', id],
    queryFn: async ({ signal }) =>
      archivedCommentsSchema.parse(
        (
          await axiosInstance.get(
            `/actions-proposals/${encodeURIComponent(canonicalProposalId(id))}/comments`,
            { signal },
          )
        ).data,
      ),
    retry: false,
    staleTime: 60_000,
  });
  return (
    <ProposalCommentList
      comments={(comments.data?.data ?? []).map((comment) => ({
        ...comment,
        attributes: { ...comment.attributes, drep_id: null },
      }))}
      loaded={comments.isSuccess}
      loading={comments.isPending}
      unavailable={comments.isError}
      onRetry={() => comments.refetch()}
    />
  );
}
