'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import { usePollGovtoolSignIn } from '@/hooks/usePollGovtoolSignIn';
import {
  getPollEligibility,
  pollEligibilityKey,
  usePollEligibility,
} from '@/hooks/usePollEligibility';
import { getGovtoolStatus } from '@/services/requests/govtoolSession';
import { postProposalComment } from '@/services/requests/postProposalComment';
import { uploadProposalCommentImage } from '@/services/requests/uploadProposalCommentImage';
import axiosInstance from '@/services/axiosInstance';
import { proposalSourceId, type ProposalDetail } from '@/lib/proposalDetail';
import {
  proposalCommentSchema,
  proposalCommentsSchema,
  COMMENT_SOURCE_CEILING,
  ProposalCommentError,
  type ProposalCommentPage,
} from '@/lib/proposalComments';
import { ProposalCommentList } from './ProposalCommentList';

export default function ProposalComments({
  id,
  detail,
}: {
  id: string;
  detail: ProposalDetail;
}) {
  const sourceId = proposalSourceId(detail, id);
  if (!sourceId) return null;
  return (
    <CurrentProposalComments
      key={`${sourceId}:${detail.record?.cycle.slug}`}
      id={sourceId}
      closed={detail.record?.cycle.state === 'closed'}
    />
  );
}
function CurrentProposalComments({
  id,
  closed,
}: {
  id: string;
  closed: boolean;
}) {
  const { requestSignIn } = useAuth();
  const generation = sessionGeneration();
  const client = useQueryClient();
  const govtoolSignIn = usePollGovtoolSignIn();
  const eligibility = usePollEligibility(closed ? undefined : id);
  const statusKey = ['proposalCommentIdentity', generation] as const;
  const status = useQuery({
    queryKey: statusKey,
    queryFn: getGovtoolStatus,
    enabled: generation !== null && !closed,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const commentsKey = ['proposalComments', id] as const;
  const comments = useQuery({
    queryKey: commentsKey,
    queryFn: async ({ signal }) =>
      proposalCommentsSchema.parse(
        (
          await axiosInstance.get(`/actions-proposals/${id}/comments`, {
            signal,
          })
        ).data,
      ),
    enabled: !closed,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const current = () => {
    if (generation !== sessionGeneration())
      throw new ProposalCommentError('ended');
  };
  const refresh = async () => {
    const [next, identity] = await Promise.all([
      getPollEligibility(id),
      getGovtoolStatus(),
    ]);
    current();
    client.setQueryData(pollEligibilityKey(id, generation), next);
    client.setQueryData(statusKey, identity);
    return { next, identity };
  };
  const username = status.data?.authenticated
    ? status.data.user.govtool_username
    : null;
  const viewer = {
    username,
    network: eligibility.data?.network ?? null,
    canComment:
      eligibility.data?.canComment === true &&
      status.data?.authenticated === true,
    isDrep: !!eligibility.data?.drepId,
  };
  const publish = async (source: string, parentId?: string) => {
    current();
    if (source.length > COMMENT_SOURCE_CEILING)
      throw new ProposalCommentError('tooLong');
    if (closed) throw new ProposalCommentError('closed');
    const { next, identity } = await refresh().catch((error: unknown) => {
      if (error instanceof ProposalCommentError) throw error;
      // Only an expired session ends the sign-in; a failed read is retryable.
      throw new ProposalCommentError(
        isAxiosError(error) && error.response?.status === 401
          ? 'ended'
          : 'failed',
      );
    });
    if (next.reason === 'poll_closed') throw new ProposalCommentError('closed');
    if (next.reason === 'signed_out') {
      requestSignIn();
      throw new ProposalCommentError('ended');
    }
    if (next.reason === 'govtool_sign_in_needed' || !identity.authenticated)
      throw new ProposalCommentError('ended');
    if (
      !next.canComment ||
      !username ||
      identity.user.govtool_username !== username ||
      !viewer.network ||
      next.network !== viewer.network
    )
      throw new ProposalCommentError('changed');
    let receipt: unknown;
    try {
      receipt = await postProposalComment(id, {
        comment_text: source,
        ...(parentId ? { comment_parent_id: parentId } : {}),
      });
    } catch (error) {
      current();
      if (isAxiosError(error)) {
        if (error.response?.status === 401) {
          void eligibility.refetch();
          throw new ProposalCommentError('ended');
        }
        if (error.response?.status === 413)
          throw new ProposalCommentError('tooLong');
        if (error.response?.status === 403) {
          void eligibility.refetch();
          throw new ProposalCommentError('changed');
        }
      }
      throw new ProposalCommentError('failed');
    }
    current();
    const parsed = proposalCommentSchema.safeParse(
      (receipt as { data?: unknown })?.data,
    );
    if (
      !parsed.success ||
      parsed.data.attributes.comment_text !== source ||
      (parsed.data.attributes.comment_parent_id ?? undefined) !== parentId
    )
      throw new ProposalCommentError('failed');
    const published = parsed.data;
    await client.cancelQueries({ queryKey: commentsKey });
    current();
    client.setQueryData<ProposalCommentPage>(commentsKey, (previous) => ({
      data: [
        published,
        ...(previous?.data ?? []).filter((row) => row.id !== published.id),
      ],
      meta: {
        pagination: {
          total:
            (previous?.meta?.pagination.total ?? previous?.data.length ?? 0) +
            (previous?.data.some((row) => row.id === published.id) ? 0 : 1),
        },
      },
    }));
    return published;
  };
  const signIn = async (signal: AbortSignal) => {
    current();
    if (!eligibility.data) throw new ProposalCommentError('ended');
    await govtoolSignIn(eligibility.data, () => {}, signal);
    current();
    if (signal.aborted) throw new ProposalCommentError('ended');
    await refresh();
  };
  const signedOut = eligibility.data?.reason === 'signed_out';
  const canEnter =
    !closed &&
    !!eligibility.data &&
    !['signed_out', 'poll_closed', 'unavailable'].includes(
      eligibility.data.reason ?? '',
    );
  return (
    <ProposalCommentList
      key={`${id}:${generation}`}
      comments={comments.data?.data ?? []}
      total={comments.data?.meta?.pagination.total}
      loaded={!closed && comments.isSuccess}
      loading={!closed && comments.isPending}
      unavailable={comments.isError}
      permissionUnavailable={
        eligibility.isError || eligibility.data?.reason === 'unavailable'
      }
      onRetry={() => comments.refetch()}
      closed={closed || eligibility.data?.reason === 'poll_closed'}
      onSessionSignIn={signedOut ? () => requestSignIn() : undefined}
      {...(canEnter
        ? {
            viewer,
            upload: (file, signal) =>
              uploadProposalCommentImage(id, file, signal),
            onPublish: publish,
            onSignIn: signIn,
            draftScope: `proposal-comment:${id}`,
          }
        : {})}
    />
  );
}
