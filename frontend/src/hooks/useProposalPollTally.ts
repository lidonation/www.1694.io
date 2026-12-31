'use client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import { isAxiosError } from 'axios';
import { z } from 'zod';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { ekklesiaTallySchema, type EkklesiaTally } from '@/lib/ekklesiaResults';
const amount = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .nullable();
const share = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .refine((value) => Number(value) <= 100)
  .nullable();
const side = z.object({
  count: z.number().int().nonnegative(),
  powerAda: amount,
  sharePercent: share,
  unknownPowerCount: z.number().int().nonnegative(),
});
export const proposalPollTallySchema = z.object({
  proposalId: z.string(),
  pollId: z.string(),
  state: z.enum(['live', 'final', 'pending']),
  snapshot: z.string().nullable(),
  snapshotReference: z
    .object({
      id: z.string(),
      epoch: z.number().int().nonnegative(),
      capturedAt: z.iso.datetime(),
      source: z.string(),
    })
    .optional(),
  shareBasis: z.literal('known_power'),
  totalPowerAda: amount,
  yes: side,
  no: side,
  responders: z.array(
    z.object({
      withdrawn: z.boolean().optional(),
      id: z.string(),
      drepId: z.string(),
      vote: z.boolean(),
      createdAt: z.string().nullable(),
      powerAda: amount,
      sharePercent: share,
    }),
  ),
});
export type ProposalPollTally = z.infer<typeof proposalPollTallySchema>;
export const isNoPollError = (error: unknown) =>
  isAxiosError(error) && error.response?.status === 404;
export const proposalPollTallyQuery = (
  proposalId: string | undefined,
  source?: 'ekklesia',
) => ({
  queryKey: [
    QUERY_KEYS.proposalPollTally,
    proposalId,
    ...(source ? [source] : []),
  ],
  queryFn: async ({ signal }: { signal: AbortSignal }) => {
    const result = (
      source === 'ekklesia' ? ekklesiaTallySchema : proposalPollTallySchema
    ).parse(
      (
        await axiosInstance.get(
          `/actions-proposals/${encodeURIComponent(proposalId)}/poll/tally`,
          { signal },
        )
      ).data,
    );
    if (result.state === 'final' && !result.snapshot)
      throw new Error('Final poll result has no snapshot');
    if (result.proposalId !== proposalId)
      throw new Error('Poll proposal identity mismatch');
    return result;
  },
});

export function useProposalPollTally(
  proposalId: string | undefined,
): UseQueryResult<ProposalPollTally>;
export function useProposalPollTally(
  proposalId: string | undefined,
  source: 'ekklesia',
): UseQueryResult<EkklesiaTally>;
export function useProposalPollTally(
  proposalId: string | undefined,
  source?: 'ekklesia',
) {
  return useQuery({
    ...proposalPollTallyQuery(proposalId, source),
    enabled: !!proposalId,
    staleTime: 0,
    // A 404 means the proposal has no poll; retrying only delays that answer.
    retry: (failures, error) => failures < 1 && !isNoPollError(error),
  });
}
